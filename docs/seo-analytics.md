# SEO and analytics preparation (STEP 5)

This document describes the local implementation. Deployment, domain configuration, Search Console registration, analytics accounts, consent UI, and vendor activation are deliberately deferred to the final launch stage.

## Current behavior

- Every public route uses owner-editable `seo_title_ar/en` and `seo_description_ar/en` first, then a localized public-content fallback.
- Arabic canonicals are unprefixed; English canonicals use `/en`. Every indexable page emits `ar`, `en`, and Arabic `x-default` alternates.
- The four built-in trip-type aliases (`/day-use`, `/yachts`, `/packages`, `/sightseeing`) are canonical. Their `/trip-types/...` forms do not create duplicate sitemap entries.
- Booking lookup/status pages, admin pages, unavailable or missing records, demo catalogs, and local URLs are `noindex`. Booking refs, tokens, and query strings are not used in canonical URLs, social metadata, the sitemap, or analytics payloads.
- `sitemap.xml` contains only filtered public records and enabled features, in both locales. It has no fabricated `lastModified` values.
- Production `robots.txt` blocks `/admin`, `/booking`, and `/en/booking` and points to the configured sitemap. Local/demo mode disallows all crawling and emits an empty sitemap. Robots directives are crawler guidance, not authorization; application/RLS guards remain mandatory.
- JSON-LD uses only filtered live public data. It emits `TravelAgency`, `TouristTrip` with an `Offer` when an upcoming departure exists, visible `FAQPage` rows, and `AggregateRating` only from the live approved `public_reviews` view. JSON is escaped before insertion into a script element.
- Trip OG images use the localized trip name, the same current adult-price calculation shown by the trip page, and the bundled brand icon. External trip images are fetched only from `images.unsplash.com` or the configured Supabase `public-media` public-storage path, reject redirects, cap each of at most two transport attempts at two seconds, and are capped at 4 MiB. Failures use a branded gradient fallback. Both language routes embed the unmodified static TTF from the official [Google Fonts Tajawal source](https://github.com/google/fonts/blob/main/ofl/tajawal/Tajawal-Bold.ttf) (`Tajawal-Bold.ttf`, SHA-256 `0342ab6b74b6bd1b4b5bf7beda45a9734a2b3147a31e8a3a45b6a3417a52d9d7`). Copyright 2018 Boutros International; redistribution is under SIL OFL 1.1, whose complete upstream notice is bundled as `public/fonts/OFL-Tajawal.txt`. The font, notice, and logo are explicitly included in OG route deployment traces. OG generation performs no runtime font download. Because the bundled OG renderer does not apply bidi word ordering to a single Arabic text node, Arabic title, brand, and price tokens use an explicit wrapped right-to-left layout; titles are reduced and height-bounded to stay inside the card. English titles use a four-line clamp. Automated smoke validates PNG signatures and 1200×630 dimensions; readable shaping, direction, clipping, and composition still require visual review of the saved Arabic and English artifacts.

## Base URL configuration

Set `NEXT_PUBLIC_SITE_URL` to the exact public origin at launch, with no path, query, fragment, or credentials:

```text
NEXT_PUBLIC_SITE_URL=https://example-owned-domain.tld
```

No real domain is assumed in source. HTTPS non-local origins are eligible for indexing. `http://localhost`, `127.0.0.1`, malformed values, and missing values resolve safely to the local non-indexable context. Request `Host` or forwarding headers are never used to construct canonical URLs.

Before launch, verify the owner has approved the domain, set the same canonical origin in the hosting platform and Supabase Auth, and inspect rendered canonicals after redirects.

## Analytics state and privacy contract

The UI prepares these typed events at their actual interaction/success points:

| Event | Allowed parameters | Trigger |
| --- | --- | --- |
| `view_trip` | `trip_slug`, `locale` | Public trip detail mounted |
| `start_booking` | `trip_slug`, `locale`, `source` | Valid booking form submission starts |
| `submit_booking` | `trip_slug`, `locale` | Server Action reports a successful booking; one event per returned success ref in the current form instance |
| `whatsapp_click` | `locale`, `source`, optional public `trip_slug` | A real WhatsApp link is clicked |
| `group_inquiry` | `locale`, `inquiry_kind` | Group/private-yacht Server Action reports success |

Names, phones, emails, booking refs, lookup tokens, notes, organization names, and free text are not accepted event parameters. Disabled/pre-consent events are dropped rather than queued.

No GA4 or Meta script, pixel, adapter, network dispatch, or environment-ID auto-detection is active. Even if old ID variables exist in a developer environment, they do nothing. Runtime events must match the exact event and parameter allowlists; extra top-level or parameter fields are rejected. Synchronous adapter failures return `false`, while accepted asynchronous sends return `true` and attach an immediate rejection handler so adapter failures do not escape as `unhandledRejection`. Future activation requires a separately reviewed consent experience, explicit user opt-in, an approved adapter, real account IDs, privacy-policy updates, and regional legal review. Configure the adapter only after consent; do not replay pre-consent interactions.

## Local verification

Focused tests:

```powershell
node --test tests/seo-analytics.test.mjs
```

A credential-free isolated build and HTTP/OG smoke can be run without editing `.env.local` or replacing another server/build:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-seo-smoke.ps1
```

The runner scopes `NEXT_DIST_DIR=.next-step5-smoke`, `NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3315`, and empty Supabase public variables to its process, builds, starts port `3315`, verifies both trip and generic `ar`/`en` PNGs, saves all four under `artifacts/seo-review`, and stops its server in `finally`. It restores `tsconfig.json` only when Next added exactly `.next-step5-smoke/types/**/*.ts` and `.next-step5-smoke/dev/types/**/*.ts`; if any other or concurrent change is detected, it refuses to overwrite the file and fails visibly. Use `-SkipBuild` only to recheck an already rebuilt `.next-step5-smoke`. The isolated output and review artifacts are intentionally retained for inspection; do not remove another worker's or developer's files.

## Final launch checklist (not completed here)

1. Replace the local base URL with the owner-approved HTTPS domain and deploy only at the final stage.
2. Confirm live Supabase contains owner-approved, non-demo, published content; validate RLS and no private fields in public responses.
3. Fetch production `robots.txt` and `sitemap.xml`; inspect both locale variants, redirects, canonical links, hreflang, 404/noindex behavior, and booking query/ref privacy.
4. Validate representative trip and static social cards with WhatsApp/Facebook tools and inspect Arabic rendering on the deployed runtime.
5. Register and verify the owner-controlled property in Google Search Console, then submit the production sitemap. This task does not create or configure that external account.
6. Decide whether analytics is legally and operationally required. If approved, implement consent first, add reviewed GA4/Meta adapters and real IDs, test consent withdrawal, and verify no PII in vendor debug views.
7. Run Lighthouse mobile audits against production pages after assets, CDN, fonts, and third-party choices are final. A score of 90 or more remains an acceptance target, not a measured or promised result in this local task.
8. Revalidate live OG image fetch latency and owner-upload origins. Extend the allowlist only through reviewed code; never accept arbitrary remote URLs.

No blanket ISR was added. Catalog, availability, booking, and authenticated paths keep their current correctness and invalidation behavior; caching strategy should be revisited only with production measurements and explicit invalidation requirements.
