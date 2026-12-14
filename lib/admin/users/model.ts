/** Pure model of the users screen: input schemas and mapping of failures to stable codes. */
import { z } from "zod";

export const userRoles = ["owner", "staff"] as const;
export type UserRole = (typeof userRoles)[number];

export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  displayName: z.string().trim().min(1).max(100),
  role: z.enum(userRoles),
});
export type InviteInput = z.infer<typeof inviteSchema>;

export type UserErrorCode = "last_owner" | "self_deactivate" | "user_exists" | "rate_limited" | "not_configured" | "invite_failed";

/** Copy key (inside `errors` of messages/admin/users.json) for each machine code. */
export const userErrorKeys: Record<UserErrorCode, string> = {
  last_owner: "lastOwner",
  self_deactivate: "selfDeactivate",
  user_exists: "userExists",
  rate_limited: "rateLimited",
  not_configured: "notConfigured",
  invite_failed: "inviteFailed",
};

type ErrorLike = { code?: string; message?: string; status?: number; name?: string } | null | undefined;

/**
 * The profiles guard trigger raises SQLSTATE 23514 with "the last active owner cannot be removed,
 * deactivated or demoted". Turn that into a stable code; anything else is returned untouched so
 * the shared action mapping still applies.
 */
export function classifyProfileError(error: unknown): unknown {
  const value = error as ErrorLike;
  if (value?.code === "23514" && /last active owner/i.test(value.message ?? "")) return { code: "last_owner" };
  return error;
}

/** Failures of the Auth Admin invite call. */
export function classifyAuthError(error: unknown): { code: UserErrorCode } {
  const value = error as ErrorLike;
  if (value?.name === "SupabaseNotConfiguredError") return { code: "not_configured" };
  if (value?.code === "email_exists" || value?.code === "user_already_exists" || /already (?:been )?registered/i.test(value?.message ?? "")) return { code: "user_exists" };
  if (value?.status === 429 || value?.code === "over_email_send_rate_limit" || value?.code === "over_request_rate_limit") return { code: "rate_limited" };
  return { code: "invite_failed" };
}

type ActionResultLike<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

/** Replaces the generic message of a failed action with the specific Arabic one for known codes. */
export function localizeUserError<T>(result: ActionResultLike<T>, errors: Record<string, string>): ActionResultLike<T> {
  if (result.ok) return result;
  const key = userErrorKeys[result.code as UserErrorCode];
  return key && errors[key] ? { ...result, error: errors[key] } : result;
}

export function formatCreated(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", { dateStyle: "medium", timeZone: "Africa/Cairo" }).format(date);
}
