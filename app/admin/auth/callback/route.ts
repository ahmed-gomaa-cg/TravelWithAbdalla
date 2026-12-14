import { NextRequest, NextResponse } from "next/server";
import copy from "../../../../messages/admin/shell.json";
import { canUseAdminDemo } from "@/lib/admin/demo-mode";
import { adminCallbackBrowserScript } from "@/lib/admin/auth-flow/callback-browser";
import { completeAdminAuthCallback, type CallbackClient } from "@/lib/admin/auth-flow/callback";
import { createAdminCallbackClient, type CallbackCookie } from "@/lib/supabase/admin-callback";

export const dynamic = "force-dynamic";

const CONTEXT_COOKIE = "twa_admin_callback";
const CALLBACK_PATH = "/admin/auth/callback";
const commonHeaders = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
};

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/** Minimal document: it strips query/fragment credentials before loading any other resource. */
export function GET(request: NextRequest) {
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const script = adminCallbackBrowserScript();
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(copy.loading)}</title><style nonce="${nonce}">body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:1rem;color:#0b1f3a;background:#f7f4ee}form{display:grid;gap:.75rem}form[hidden]{display:none}input,button{box-sizing:border-box;min-height:44px;width:100%;font:inherit;padding:.75rem}button{background:#c9a35b;color:#0b1f3a;border:0;border-radius:8px;font-weight:700}</style></head><body><p>${escapeHtml(copy.loading)}</p><form id="callback-email-form" hidden><p>${escapeHtml(copy.auth.callbackEmail)}</p><label for="callback-email">${escapeHtml(copy.auth.callbackEmailLabel)}</label><input id="callback-email" name="email" type="email" autocomplete="email" required maxlength="254"><button type="submit">${escapeHtml(copy.auth.callbackContinue)}</button></form><script nonce="${nonce}">${script}</script></body></html>`;
  const response = new NextResponse(html, {
    headers: {
      ...commonHeaders,
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      "cross-origin-opener-policy": "same-origin",
    },
  });
  response.cookies.set(CONTEXT_COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: CALLBACK_PATH,
    maxAge: 300,
  });
  return response;
}

function validPostContext(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  const length = Number(request.headers.get("content-length") ?? "0");
  const context = request.cookies.get(CONTEXT_COOKIE)?.value;
  return origin === request.nextUrl.origin
    && (!fetchSite || fetchSite === "same-origin")
    && contentType === "application/json"
    && Number.isFinite(length) && length >= 0 && length <= 16_384
    && typeof context === "string" && /^[a-f0-9]{32}$/.test(context);
}

function jsonResponse(redirect: string) {
  const response = NextResponse.json({ redirect }, { headers: commonHeaders });
  response.cookies.set(CONTEXT_COOKIE, "", { httpOnly: true, sameSite: "lax", path: CALLBACK_PATH, maxAge: 0 });
  return response;
}

/** Credentials arrive only in this same-origin POST after the browser has erased them from its URL. */
export async function POST(request: NextRequest) {
  if (!validPostContext(request)) return jsonResponse("/admin/login?error=link");

  let payload: unknown;
  try {
    const body = await request.text();
    if (body.length > 16_384) return jsonResponse("/admin/login?error=link");
    payload = JSON.parse(body);
  } catch {
    return jsonResponse("/admin/login?error=link");
  }

  const staged = new Map<string, CallbackCookie>();
  const result = await completeAdminAuthCallback(payload, {
    isDemo: canUseAdminDemo(process.env),
    createClient: async () => createAdminCallbackClient(
      request.cookies.getAll(),
      (values) => values.forEach((cookie) => staged.set(cookie.name, cookie)),
    ) as unknown as CallbackClient,
  });
  const response = jsonResponse(result.ok ? result.next : `/admin/login?error=${result.error}`);
  if (result.ok) {
    for (const cookie of staged.values()) response.cookies.set(cookie.name, cookie.value, cookie.options);
  }
  return response;
}
