import copy from "../../../messages/admin/shell.json";

export const MIN_PASSWORD_LENGTH = 10;

export type PasswordErrorKey = "tooShort" | "mismatch";

/** The only rules: at least 10 characters, and the confirmation must match. */
export function validateNewPassword(password: string, confirm: string): { error: string } | null {
  if ([...password].length < MIN_PASSWORD_LENGTH) return { error: copy.auth.tooShort };
  if (password !== confirm) return { error: copy.auth.mismatch };
  return null;
}

/** Maps a Supabase Auth `updateUser` failure to a clear Arabic message. Never includes the password. */
export function mapUpdatePasswordError(error: unknown): { error: string; expired?: boolean } {
  const value = (error ?? {}) as { code?: string; status?: number };
  if (value.code === "weak_password") return { error: copy.auth.weak };
  if (value.code === "same_password") return { error: copy.auth.same };
  if (value.code === "session_not_found" || value.code === "session_expired" || value.code === "user_not_found" || value.status === 401) return { error: copy.auth.expired, expired: true };
  return { error: copy.auth.failed };
}
