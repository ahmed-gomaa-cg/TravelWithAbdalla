import "server-only";
/**
 * THE ONLY module in the app that talks to Supabase Auth Admin with the elevated server key.
 * It exists for two things the signed-in owner session cannot do: invite a person by e-mail and
 * read the e-mail address of an auth user (profiles do not store e-mails).
 *
 * Rules: every exported function calls `requireOwner()` before any elevated client is created;
 * nothing here deals with sign-in secrets (the invited person sets them through the e-mail link);
 * every other admin read and write uses the cookie session.
 */
import { requireOwner } from "../auth";
import { callbackRedirectUrl } from "../auth-flow/urls";
import { createAdminSessionClient } from "../../supabase/admin-session";
import { createServiceRoleClient } from "../../supabase/server";
import { classifyAuthError, inviteSchema, type InviteInput } from "./model";

async function assertLiveOwner() {
  const identity = await requireOwner();
  if (identity.mode !== "live" || identity.role !== "owner") throw { code: "forbidden" };
  return identity;
}

/** Default Supabase e-mail links land on the callback before opening the set-up page. */
function redirectUrl() {
  return callbackRedirectUrl(process.env);
}

/** A user created seconds ago by our own call; anything older must never be deleted by clean-up. */
const freshMs = 60_000;

export async function inviteStaffUser(input: InviteInput): Promise<{ id: string; email: string }> {
  await assertLiveOwner();
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) throw { code: "invalid_request" };
  const { email, displayName, role } = parsed.data;

  let admin;
  try {
    admin = createServiceRoleClient();
  } catch (error) {
    throw classifyAuthError(error);
  }
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: redirectUrl(), data: { display_name: displayName } });
  if (error || !data?.user) throw classifyAuthError(error);

  // The profile is what grants access, and it is written with the owner's own session (RLS).
  const session = await createAdminSessionClient();
  const { error: profileError } = await session.from("profiles").insert({ id: data.user.id, role, display_name: displayName, is_active: true });
  if (profileError) {
    const createdAt = Date.parse(String(data.user.created_at ?? ""));
    if (Number.isFinite(createdAt) && Date.now() - createdAt < freshMs) {
      await admin.auth.admin.deleteUser(data.user.id).catch(() => undefined);
    }
    throw profileError;
  }
  return { id: data.user.id, email };
}

/** E-mail addresses of the given profile ids; ids whose lookup fails are simply absent. */
export async function getUserEmails(ids: readonly string[]): Promise<Record<string, string>> {
  await assertLiveOwner();
  if (ids.length === 0) return {};
  let admin;
  try {
    admin = createServiceRoleClient();
  } catch {
    return {};
  }
  const entries = await Promise.all(
    ids.slice(0, 200).map(async (id) => {
      try {
        const { data } = await admin.auth.admin.getUserById(id);
        return [id, data?.user?.email ?? ""] as const;
      } catch {
        return [id, ""] as const;
      }
    }),
  );
  return Object.fromEntries(entries.filter(([, email]) => email));
}
