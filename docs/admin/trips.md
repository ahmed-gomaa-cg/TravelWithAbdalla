# Trips admin module

The staff-accessible module is available at `/admin/trips`, with concrete create and edit routes at `/admin/trips/new` and `/admin/trips/[id]`.

It provides:

- Search plus type, destination, and active-state filters.
- Translation-incomplete markers, next-departure dates, and seat summaries.
- Zod-validated bilingual trip fields, localized lists, prices, deposit override, SEO, and publish flags.
- Image upload to `public-media/trips/<trip_id>/`, with browser preparation of originals up to 25 MiB into a maximum 2400 px, at-most-900 KiB WebP/JPEG file before the Server Action; bilingual alt text, illustrative/cover flags, ordering, and deletion remain unchanged.
- Ordered itinerary, active pickup-point, and extra editors.
- Links to the departures editor and public trip page.
- `admin_duplicate_trip`, deactivate/reactivate, and booking-safe deletion.

All reads use `getAdminSource()`. All writes use staff `adminAction` guards and return the shared read-only result in DEMO mode. The existing catalog schema and `admin_duplicate_trip` RPC are sufficient, so this module adds no migration.

Verification commands:

```powershell
node --test tests/admin-trips.test.mjs
npm run typecheck
npm run lint
npm run test:db:local
$env:NEXT_DIST_DIR = ".next-trips"
npm run build
npm run verify:admin -- --dist .next-trips --only trips
```
