import "server-only";
import { redirect } from "next/navigation";
import { createAdminSessionClient } from "../supabase/admin-session";
import { canUseAdminDemo } from "./demo-mode";
import { readDemoRole } from "./demo/session";

export type AppRole = "owner" | "staff";
export type AdminIdentity = { mode: "live"; user: { id: string; email?: string }; role: AppRole } | { mode: "demo"; user: { id: "demo"; email: "demo@invalid" }; role: AppRole };
type IdentityResult = { identity: AdminIdentity | null; authenticated: boolean };
async function resolveIdentity(): Promise<IdentityResult> {
  if (canUseAdminDemo(process.env)) {
    const role = await readDemoRole();
    return { identity: role ? { mode: "demo", user: { id: "demo", email: "demo@invalid" }, role } : null, authenticated: Boolean(role) };
  }
  try {
    const db = await createAdminSessionClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return { identity: null, authenticated: false };
    const [{ data: role, error: roleError }, { data: profile, error: profileError }] = await Promise.all([
      db.rpc("current_app_role"), db.from("profiles").select("role,is_active").eq("id", user.id).maybeSingle(),
    ]);
    if (roleError || profileError || !profile?.is_active || !["owner", "staff"].includes(role) || profile.role !== role) return { identity: null, authenticated: true };
    return { identity: { mode: "live", user: { id: user.id, email: user.email }, role: role as AppRole }, authenticated: true };
  } catch { return { identity: null, authenticated: false }; }
}
export async function getAdminIdentity() { return (await resolveIdentity()).identity; }
export async function getAdminAccessStatus() { return resolveIdentity(); }
export async function requireStaff(): Promise<AdminIdentity> {
  const result = await resolveIdentity();
  if (!result.identity) redirect(result.authenticated ? "/admin/no-access" : "/admin/login");
  return result.identity;
}
export async function requireOwner(): Promise<AdminIdentity> {
  const current = await requireStaff();
  if (current.role !== "owner") redirect("/admin/no-access");
  return current;
}
