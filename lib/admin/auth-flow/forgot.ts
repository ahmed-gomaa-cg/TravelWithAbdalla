import copy from "../../../messages/admin/shell.json";
import { callbackRedirectUrl } from "./urls";

export type ForgotState = { kind: "sent" | "preview" | "invalid"; message: string } | null;

export type ForgotDeps = {
  isDemo: boolean;
  createClient: () => Promise<{ auth: { resetPasswordForEmail(email: string, options: { redirectTo: string }): Promise<{ error: unknown }> } }>;
  /** Per-browser-session throttle (a short-lived cookie); not a security boundary. */
  throttle: { recentlySent: () => Promise<boolean>; markSent: () => Promise<void> };
  redirectTo?: string;
};

export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * "Forgot password": a well-formed address always gets the same neutral message. Unknown
 * accounts, Auth errors, a missing configuration and throttling are all indistinguishable
 * from success, so the form cannot be used to find out who has an account.
 */
export async function requestPasswordReset(formData: FormData, deps: ForgotDeps): Promise<ForgotState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email || email.length > 254 || !emailPattern.test(email)) return { kind: "invalid", message: copy.auth.forgotInvalid };
  if (deps.isDemo) return { kind: "preview", message: copy.auth.forgotPreview };
  if (!(await deps.throttle.recentlySent().catch(() => false))) {
    try {
      const client = await deps.createClient();
      await client.auth.resetPasswordForEmail(email, { redirectTo: deps.redirectTo ?? callbackRedirectUrl() });
    } catch {
      /* Deliberately silent: never reveal whether the account exists or the call failed. */
    }
    await deps.throttle.markSent().catch(() => undefined);
  }
  return { kind: "sent", message: copy.auth.forgotSent };
}
