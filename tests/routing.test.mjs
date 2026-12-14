// Routing configuration checks. The runtime behaviour (SSR default, /en, switch, cookie) is
// exercised in a real browser by the CDP script; these tests pin the configuration that drives it.
import test from "node:test";
import assert from "node:assert/strict";
import { defaultLocale, isLocale, localeCookieName, localeDirection, localeLabels, locales, otherLocale } from "../i18n/config.ts";
import { read } from "./helpers.mjs";

test("Arabic is the default locale and English the only other one", () => {
  assert.deepEqual([...locales], ["ar", "en"]);
  assert.equal(defaultLocale, "ar");
  assert.equal(localeCookieName, "NEXT_LOCALE");
});

test("direction follows the locale (spec section 3)", () => {
  assert.equal(localeDirection.ar, "rtl");
  assert.equal(localeDirection.en, "ltr");
});

test("language names are written in their own language", () => {
  assert.equal(localeLabels.ar, "العربية");
  assert.equal(localeLabels.en, "English");
});

test("locale helpers", () => {
  assert.equal(isLocale("ar"), true);
  assert.equal(isLocale("en"), true);
  assert.equal(isLocale("fr"), false);
  assert.equal(isLocale(undefined), false);
  assert.equal(otherLocale("ar"), "en");
  assert.equal(otherLocale("en"), "ar");
});

test("next-intl routing uses as-needed prefixes with Arabic as default", () => {
  const routing = read("i18n/routing.ts");
  assert.match(routing, /localePrefix:\s*"as-needed"/);
  assert.match(routing, /defaultLocale/);
  assert.match(routing, /localeCookie:/);
  assert.doesNotMatch(routing, /localePrefix:\s*"always"/);
});

test("the proxy removes Accept-Language so the browser language can never redirect", () => {
  const proxy = read("proxy.ts");
  assert.match(proxy, /headers\.delete\("accept-language"\)/);
  assert.match(proxy, /createMiddleware\(routing\)/);
});

test("the proxy matcher handles site/admin locale headers but excludes API, internals and files", () => {
  const proxy = read("proxy.ts");
  const matcher = proxy.match(/matcher:\s*\["([^"]+)"\]/);
  assert.ok(matcher, "matcher not found");
  const pattern = new RegExp(`^${matcher[1].replaceAll("\\\\", "\\")}$`);
  for (const path of ["/", "/en", "/en/trips", "/trips/fayoum-wadi-el-rayan-day-use", "/blog/some-post", "/policies/terms", "/admin", "/admin/bookings"]) {
    assert.ok(pattern.test(path), `${path} should go through locale routing`);
  }
  for (const path of ["/api/webhooks/paymob", "/_next/static/chunk.js", "/brand/icon.png", "/favicon.ico", "/robots.txt"]) {
    assert.ok(!pattern.test(path), `${path} should bypass locale routing`);
  }
});

test("the app uses one SSR document with a separate Arabic-only admin area and full-document 404", () => {
  const root = read("app/layout.tsx");
  assert.match(root, /<html lang=\{locale\} dir=\{localeDirection\[locale\]\}(?: suppressHydrationWarning)?>/);
  assert.match(read("app/[locale]/layout.tsx"), /setRequestLocale\(locale\)/);
  const proxy = read("proxy.ts");
  assert.match(proxy, /headers\.set\("X-NEXT-INTL-LOCALE", "ar"\)/);
  assert.match(proxy, /headers\.set\("X-TWA-ADMIN", "1"\)/);
  assert.match(read("app/global-not-found.tsx"), /<RootLayout>/);
  assert.match(read("next.config.ts"), /globalNotFound: true/);
  assert.match(read("components/site/LanguageSwitcher.tsx"), /<a\s+href=\{href\}/);
});
