# Dashboard, reviews, inquiries, and reports

`/admin` and `/admin/reviews` require staff access. `/admin/inquiries`, `/admin/reports`, and the report export route require owner access on the server. The navigation contract mirrors this: catalog, offers, inquiries, and every content subsection are owner-only; dashboard, bookings, manifest, trips, departures, and reviews remain available to staff.

## Dashboard

The home screen reads `admin_dashboard_summary`. It shows pending bookings, imminent holds, today/tomorrow departures with manifest links, low-seat departures in the next fourteen Cairo days, and manual-booking/departure shortcuts. New inquiry urgency is returned and rendered only for owners; migration `20261024000700_admin_engagement.sql` returns zero for staff as a defense-in-depth measure.

## Reviews and inquiries

Staff can filter reviews by approval and trip, create imported Facebook/WhatsApp/manual reviews, edit, approve/hide, or delete through `adminAction`. A review always retains its original `comment_source_locale`; no translation is generated. Optional review images use the shared browser preparation contract (25 MiB original, 2400 px longest edge, 900 KiB prepared target), upload with the authenticated user session under `trips/<trip_id>/reviews/`, and retain server-side prefix/type/signature validation before saving. Review actions revalidate the home page and public trip listing.

Owners filter inquiries by kind/status, see the full request, use WhatsApp/phone/email links, and save status (`new`, `contacted`, `closed`) with private admin notes. Inquiry writes are owner-only `adminAction` calls. In DEMO both review and inquiry mutations return the common read-only result.

## Reports and verification

Reports default to six Cairo calendar months and read the owner-only monthly, top-trip, and source RPCs. The responsive monthly table and accessible CSS bars use Arabic number/money formatting. `/admin/reports/export` uses `monthlyReportSheet` and `buildXlsx` to produce Arabic right-to-left sheets for monthly totals, top trips, and sources.

Run `node --test tests/admin-engagement.test.mjs tests/admin-foundation.test.mjs`, `npm run test:db:local`, and `$env:NEXT_DIST_DIR=".next-engagement"; npm run build`. Then run `npm run verify:admin -- --dist .next-engagement --only foundation,engagement`; screenshots are written below `%TEMP%/travel-admin-review`.
