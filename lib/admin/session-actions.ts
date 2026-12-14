"use server";
import { redirect } from "next/navigation";
import { createAdminSessionClient } from "../supabase/admin-session";
import { canUseAdminDemo } from "./demo-mode";
import { clearDemoCookie, writeDemoCookie } from "./demo/session";
import common from "../../messages/admin/common.json";

export type LoginState = { error: string } | null;
export async function loginAction(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: common.loginRequired };
  let client;
  try { client = await createAdminSessionClient(); } catch { return { error: common.loginUnavailable }; }
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) return { error: common.loginFailed };
  redirect("/admin");
}
export async function demoLoginAction(formData: FormData) {
  if (!canUseAdminDemo(process.env)) redirect("/admin/login?error=disabled");
  const role = formData.get("role") === "staff" ? "staff" : "owner";
  await writeDemoCookie(role);
  redirect("/admin");
}
export async function logoutAction() {
  await clearDemoCookie();
  try { const client = await createAdminSessionClient(); await client.auth.signOut(); } catch { /* Demo or missing configuration. */ }
  redirect("/admin/login");
}
