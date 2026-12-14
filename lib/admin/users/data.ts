import "server-only";
import { getAdminSource, liveQuery } from "@/lib/admin/source";
import { demoUsers } from "@/lib/admin/demo/settings";
import { getUserEmails } from "@/lib/admin/users/invite.server";
import type { UserRole } from "@/lib/admin/users/model";

export type UserRow = { id: string; display_name: string | null; email: string | null; role: UserRole; is_active: boolean; created_at: string; self: boolean };

type ProfileRow = { id: string; role: UserRole; display_name: string | null; is_active: boolean; created_at: string };

/** Profiles come from the owner's session (RLS); e-mails are looked up server-side per profile id. */
export async function loadUsers(): Promise<{ users: UserRow[]; demo: boolean }> {
  const source = await getAdminSource();
  if (source.mode === "demo") return { users: [...demoUsers], demo: true };
  const { data, error } = await liveQuery(source, "profiles").select("id,role,display_name,is_active,created_at").order("created_at", { ascending: true });
  if (error) throw error;
  const profiles = (data ?? []) as ProfileRow[];
  const emails = await getUserEmails(profiles.map((profile) => profile.id));
  return { users: profiles.map((profile) => ({ ...profile, email: emails[profile.id] ?? null, self: profile.id === source.user.id })), demo: false };
}
