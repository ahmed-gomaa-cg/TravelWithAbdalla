import { safeAdminNext } from "./safe-next";

export const confirmTypes = ["invite", "recovery", "email"] as const;
export type ConfirmType = (typeof confirmTypes)[number];

export type OtpClient = {
  auth: { verifyOtp(params: { type: ConfirmType; token_hash: string }): Promise<{ error: unknown }> };
};

export type ConfirmDeps = {
  isDemo: boolean;
  /** Cookie-session client: `verifyOtp` writes the session cookies through it. */
  createClient: () => Promise<OtpClient>;
};

function redirectTo(requestUrl: string, path: string): Response {
  return new Response(null, { status: 303, headers: { location: new URL(path, requestUrl).href, "cache-control": "no-store" } });
}

/**
 * GET /admin/auth/confirm?token_hash=...&type=invite|recovery|email&next=/admin/...
 * Server-side token-hash flow: the e-mail link carries the hash, this route verifies it with the
 * cookie-session client, then continues to a safe internal `next`. Every failure lands on the
 * login page with `error=link`; the token and the reason are never echoed.
 */
export async function confirmLink(requestUrl: string, deps: ConfirmDeps): Promise<Response> {
  if (deps.isDemo) return redirectTo(requestUrl, "/admin/login?error=preview");
  const params = new URL(requestUrl).searchParams;
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  if (!tokenHash || tokenHash.length > 512 || !confirmTypes.includes(type as ConfirmType)) return redirectTo(requestUrl, "/admin/login?error=link");
  try {
    const client = await deps.createClient();
    const { error } = await client.auth.verifyOtp({ type: type as ConfirmType, token_hash: tokenHash });
    if (error) return redirectTo(requestUrl, "/admin/login?error=link");
  } catch {
    return redirectTo(requestUrl, "/admin/login?error=link");
  }
  return redirectTo(requestUrl, safeAdminNext(params.get("next"), type === "email" ? "/admin" : undefined));
}
