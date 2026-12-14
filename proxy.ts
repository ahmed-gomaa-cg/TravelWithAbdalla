import { NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import { publicRouteExists } from "./lib/public/route-exists";
import { createServerClient } from "@supabase/ssr";
import { readPublicSupabaseConfig } from "./lib/env/schema";

const handleI18nRouting = createMiddleware(routing);

/**
 * Next.js 16 "proxy" (formerly middleware): locale routing only.
 *
 * Spec section 3: the first visit is Arabic with NO automatic redirect from the
 * browser language. next-intl would otherwise negotiate Accept-Language, so that
 * header is removed before routing. The NEXT_LOCALE cookie (explicit choice made
 * with the language switch) is still honoured.
 */
export default async function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("accept-language");
  headers.delete("X-TWA-ADMIN");
  if (request.nextUrl.pathname === "/admin" || request.nextUrl.pathname.startsWith("/admin/")) {
    headers.set("X-NEXT-INTL-LOCALE", "ar");
    headers.set("X-TWA-ADMIN", "1");
    const response = NextResponse.next({ request: { headers } });
    const config = readPublicSupabaseConfig(process.env);
    if (config.configured) {
      const supabase = createServerClient(config.url, config.anonKey, {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(values) {
            values.forEach(({ name, value }) => request.cookies.set(name, value));
            values.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          },
        },
      });
      await supabase.auth.getUser();
    }
    return response;
  }
  const response = handleI18nRouting(new NextRequest(request, { headers }));
  if (response.headers.has("location")) return response;
  const parts = request.nextUrl.pathname.split("/").filter(Boolean);
  if (parts[0] === "en" || parts[0] === "ar") parts.shift();
  const isAlias = parts.length === 1 && ["day-use", "yachts", "packages", "sightseeing"].includes(parts[0]);
  if (isAlias || parts.length === 2 && ["trips", "destinations", "trip-types", "blog", "policies"].includes(parts[0])) {
    let slug: string;
    try { slug = decodeURIComponent(isAlias ? parts[0] : parts[1]); } catch { slug = ""; }
    const exists = await publicRouteExists(isAlias ? "trip-types" : parts[0], slug);
    if (exists === false) {
      const rewrite = response.headers.get("x-middleware-rewrite");
      const locale = rewrite && new URL(rewrite).pathname.startsWith("/en/") ? "en" : "ar";
      response.headers.set("x-middleware-rewrite", new URL(`/${locale}/__public_missing__/missing`, request.url).href);
    }
  }
  return response;
}

export const config = {
  // Admin passes through only to pin its locale; it never reaches next-intl routing.
  // Exclude API routes, Next internals and files with an extension.
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
