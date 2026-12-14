# Dark-mode contract and review status

## Status and scope

This document records the source-level contract and the independent security, SSR, accessibility, and CSS-scope review. It is **not** a release approval, production security proof, hosted-environment assertion, or a claim of browser/Chrome verification. Dark mode is not published by this documentation change, and no deployment record was changed.

## Preference contract

- The only persisted key is `twa-theme` in browser `localStorage`.
- The preference is exactly one of `system`, `light`, or `dark`; missing, malformed, or hostile values normalize to `system`.
- `system` resolves from `prefers-color-scheme`; it resolves to `light` if that API is unavailable. Explicit `light` and `dark` override later OS changes.
- The resolved value is written to `html[data-theme]` as `light` or `dark`. The preference itself is not written as an HTML attribute.
- The preference is local to the browser profile: it is not stored in cookies, server state, account settings, authentication storage, analytics, or booking/customer data. It therefore has no account sync.
- Storage reads and writes are guarded. A blocked read falls back to `system`; a failed write keeps the chosen preference in memory for the current page.
- While subscribed, the store listens for OS changes and same-origin `storage` events. It ignores unrelated keys and other storage areas, treats `localStorage.clear()` as `system`, and removes both storage and media-query listeners when the final subscription ends.

The contract is implemented by [`preference.ts`](../lib/theme/preference.ts) and [`store.ts`](../lib/theme/store.ts).

## SSR and first paint

The server snapshot is `system`, so the initial React server/client selector value is stable. The root document retains its locale-derived `lang` and `dir`; theme selection does not alter either attribute.

Before first paint, the root layout places a static, standalone bootstrap literal in `<head>`. It reads only `twa-theme`, accepts only the three exact values, optionally checks `matchMedia`, and sets `html[data-theme]`. The literal does not stringify a function, invoke `Function`, use `toString`, or contain a bundler `__name` helper. The root `<html>` uses `suppressHydrationWarning` solely because that pre-hydration script changes `data-theme`.

If an application-wide or edge CSP is introduced, authorize this exact inline bootstrap with a nonce or hash. Do **not** weaken CSP with `unsafe-inline`. The callback route has its own nonce-based strict CSP and is intentionally outside this mechanism.

Relevant files: [`app/layout.tsx`](../app/layout.tsx), [`ThemeController.tsx`](../components/theme/ThemeController.tsx), and [`global-not-found.tsx`](../app/global-not-found.tsx).

## UI, localization, and accessibility

- The public selector is in [`SiteHeader.tsx`](../components/site/SiteHeader.tsx); the Arabic admin selector is in [`app/admin/layout.tsx`](../app/admin/layout.tsx).
- Labels and options come from the `Theme` translation namespace in [`messages/ar.json`](../messages/ar.json) and [`messages/en.json`](../messages/en.json), rather than client-side hard-coded strings.
- The control is a native `<select>` inside a `<label>`, preserving a programmatic label and native keyboard/screen-reader behavior. Its select has a 44px minimum block size, and global `:focus-visible` styling supplies a visible focus indicator.
- The root locale remains Arabic RTL or English LTR according to `getLocale()`; the admin area uses the root Arabic document attributes. The standalone `/admin/auth/callback` document fixes its own Arabic RTL attributes and does not mount the theme UI or theme CSS.

## CSS and print boundaries

Semantic tokens and screen-only theme activation live in [`theme-base.css`](../styles/theme-base.css). Public content and booking overrides are limited to `.site-page` in [`site-theme.css`](../styles/site-theme.css) and [`booking-theme.css`](../styles/booking-theme.css). Admin overrides are limited to `[data-admin-root]` in [`admin-theme.css`](../styles/admin-theme.css).

Dark activation is screen-only. Print forces `color-scheme: light` and hides the theme controls. The manifest print route additionally forces black text on white paper in [`print.css`](../app/admin/(panel)/manifest/print/print.css). `/admin/auth/callback` is also excluded: it is a security-sensitive, resource-minimal callback document with its own styles and script.

### Resolved source-level review finding

- [`nav-theme.css:5-150`](../styles/nav-theme.css#L5-L150) now qualifies every public-navigation dark selector with `.site-page`, matching the public-content and booking sheets. The localized 404 wraps its existing header, main content, and footer in that same shell, without adding a duplicate wrapper to regular pages. Same-named elements outside the public shell no longer receive these navigation-specific dark rules. The global 404 reuses this localized page; no separate theme-excluded 404 document was identified.

## Review findings with no source defect identified

- Stored-value input is exact-match validated before it can affect the DOM; it cannot inject an arbitrary attribute value or script.
- The theme code reads no auth key and contains no PII handling.
- The reviewed source adds no CSP relaxation. [`next.config.ts`](../next.config.ts) currently has no application-wide CSP; deployment/edge headers were not inspected.
- The callback route is excluded from the theme path and keeps its nonce-based CSP, no-referrer policy, and no external resource loading.
- The source implements listener cleanup, cross-tab synchronization, storage-exception handling, native-control keyboard access, visible focus treatment, 44px theme-control sizing, and a light print exception.

These are source-review observations, not a substitute for parent verification or the manual/browser checks below.

## Verification

Run the focused preference test:

```sh
node --test tests/theme-preference.test.mjs
```

This command was run during this review and passed: 13 tests, 0 failures. It exercises valid/invalid storage values, first-paint bootstrap behavior, no unrelated/auth-key reads, blocked storage/media APIs, SSR snapshot agreement, OS changes, cross-tab events, legacy listeners, and cleanup.

Parent verification after integration passed: `node scripts/verify-dark-mode.mjs` (12 cases, 384 assertions), `npm test` (400/400), `npm run typecheck`, `npm run lint`, and `npm run build`. The browser gate uses real Chromium with the actual compiled CSS and client theme/navigation/gallery/admin components, but a composed server-header fixture and fake data; it is not a hosted-route or physical Android/Safari check. The initial print-emulation failure was repaired by waiting for media/style invalidation with forced layout and a bounded strict light-palette condition; the document also has an explicit print fallback without overriding manifest black-on-white rules. After explicit owner approval, Dark mode was deployed to protected TEST as version `5bc61776-d8ad-4b47-ae53-543b702b3155`. The parent rechecked 22/22 source/stage file hashes before publication, scanned 2185 bundle files with zero exact private-service-key matches, and verified anonymous main/login/callback and version-preview requests returned 302 to Cloudflare Access after publication. The three encrypted runtime secrets remained present. Hosted visual interaction and physical-device acceptance still require the owner's test; no Auth/DB/mail/settings changes were made.

Use this manual matrix before parent acceptance; record results rather than treating this checklist as passed:

| Locale | Widths | Checks |
| --- | --- | --- |
| Arabic (`lang="ar" dir="rtl"`) | 360px, 768px, 1440px | Select `system`, `light`, and `dark`; change the OS scheme while on `system`; reload; check no horizontal overflow, localized label/options, logical RTL placement, focus ring, keyboard select operation, and 44px control target. |
| English (`lang="en" dir="ltr"`) | 360px, 768px, 1440px | Repeat the Arabic checks, including LTR placement and English strings. |
| Public, admin, print, and callback routes | applicable viewport | Check public header and admin toolbar; print preview remains light; confirm `/admin/auth/callback` remains its independent security document without theme bootstrap/UI. |

The automated browser matrix passed locally, including sampled contrast, control targets, overflow, OS/storage behavior, gallery geometry, and light print colors. The owner-run hosted and physical-device checks above remain unverified. Parent also made a one-line routing-test update to allow the intentional root hydration-warning attribute while retaining exact locale/direction assertions, and added that test to the safe staging allowlist.

## Files reviewed

[`assets/travel-with-abdallah-spec.md`](../assets/travel-with-abdallah-spec.md), [`app/layout.tsx`](../app/layout.tsx), [`app/global-not-found.tsx`](../app/global-not-found.tsx), [`app/globals.css`](../app/globals.css), [`app/admin/layout.tsx`](../app/admin/layout.tsx), [`app/admin/auth/callback/route.ts`](../app/admin/auth/callback/route.ts), [`components/site/SiteHeader.tsx`](../components/site/SiteHeader.tsx), [`components/theme/ThemeController.tsx`](../components/theme/ThemeController.tsx), [`components/theme/ThemeSelector.tsx`](../components/theme/ThemeSelector.tsx), [`lib/theme/preference.ts`](../lib/theme/preference.ts), [`lib/theme/store.ts`](../lib/theme/store.ts), [`styles/theme-base.css`](../styles/theme-base.css), [`styles/site-theme.css`](../styles/site-theme.css), [`styles/nav-theme.css`](../styles/nav-theme.css), [`styles/admin-theme.css`](../styles/admin-theme.css), [`styles/booking-theme.css`](../styles/booking-theme.css), [`app/admin/(panel)/manifest/manifest.css`](../app/admin/(panel)/manifest/manifest.css), [`app/admin/(panel)/manifest/print/print.css`](../app/admin/(panel)/manifest/print/print.css), [`next.config.ts`](../next.config.ts), and [`tests/theme-preference.test.mjs`](../tests/theme-preference.test.mjs).
