import { DEFAULT_NEXT } from "./safe-next";

/** Public origin of the site, without a trailing slash. */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  const raw = env.NEXT_PUBLIC_SITE_URL?.trim();
  return (raw || "http://localhost:3000").replace(/\/+$/, "");
}

/**
 * Where Supabase sends default invite/recovery links. The callback supports the implicit fragment
 * and PKCE code forms, validates them with the anon cookie client, then continues internally.
 */
export function callbackRedirectUrl(env: Record<string, string | undefined> = process.env): string {
  return `${siteUrl(env)}/admin/auth/callback?next=${DEFAULT_NEXT}`;
}

/** Kept for callers that still use the old helper name; custom token_hash links keep their route. */
export const confirmRedirectUrl = callbackRedirectUrl;
