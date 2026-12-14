import { defineRouting } from "next-intl/routing";
import { defaultLocale, localeCookieName, locales } from "./config";

/**
 * Spec section 3: Arabic at the root (no prefix), English under /en.
 *
 * localeDetection stays enabled so the NEXT_LOCALE cookie (the visitor's explicit
 * choice) is honoured. Accept-Language is neutralised in proxy.ts, so a first
 * visit is always Arabic regardless of the browser language.
 */
export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: "as-needed",
  localeDetection: true,
  localeCookie: {
    name: localeCookieName,
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    path: "/",
  },
});
