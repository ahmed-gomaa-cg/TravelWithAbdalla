import copy from "../../../messages/admin/shell.json";
import { mapUpdatePasswordError, validateNewPassword } from "./password";

export type SetPasswordState = { error: string } | null;

export type AccessStatus = { authenticated: boolean; identity: { mode: "live" | "demo" } | null };

export type SetPasswordDeps = {
  getAccess: () => Promise<AccessStatus>;
  createClient: () => Promise<{ auth: { updateUser(attributes: { password: string }): Promise<{ error: unknown }> } }>;
  /** Next.js `redirect`: throws, never returns. */
  redirect: (path: string) => never;
};

/**
 * Sets the password of the CURRENT cookie session (invite or recovery link already verified).
 * Unauthenticated callers go to the login page. The password only travels from the form to
 * `updateUser`: it is never logged, stored, or put in a returned state.
 */
export async function performSetPassword(formData: FormData, deps: SetPasswordDeps): Promise<SetPasswordState> {
  const access = await deps.getAccess();
  if (!access.authenticated) return deps.redirect("/admin/login");
  if (access.identity?.mode === "demo") return { error: copy.auth.demo };

  const invalid = validateNewPassword(String(formData.get("password") ?? ""), String(formData.get("confirm") ?? ""));
  if (invalid) return invalid;

  let failure: { error: string; expired?: boolean } | null = null;
  try {
    const client = await deps.createClient();
    const { error } = await client.auth.updateUser({ password: String(formData.get("password") ?? "") });
    if (error) failure = mapUpdatePasswordError(error);
  } catch {
    failure = { error: copy.auth.failed };
  }
  if (failure) return { error: failure.error };

  const after = await deps.getAccess();
  return deps.redirect(after.identity ? "/admin" : "/admin/no-access");
}
