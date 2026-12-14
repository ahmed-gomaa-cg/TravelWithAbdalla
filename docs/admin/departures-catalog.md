# Departures, catalog, and offers

`/admin/departures` provides a Cairo-month calendar, trip filter, mobile-first departure cards, recurring weekday creation, schedule/price edits, status controls, and manifest links. Creation and status changes use `admin_create_departures` and `admin_set_departure_status`; schedule edits update only permitted fields and then recompute availability through the status RPC.

`/admin/catalog/destinations`, `/types`, and `/pickups` are owner-only bilingual forms using `BilingualField`. The module-local cover uploader prepares supported originals through the shared 25 MiB/2400 px/900 KiB browser contract, then calls the session-authenticated upload action with the `destinations/` prefix and saves its returned storage path. Trip-type icons are restricted to `sun`, `sailboat`, `bed`, and `landmark`. Map links must use HTTPS.

`/admin/offers` is owner-only and groups offers as running, upcoming, expired, or inactive. Local datetime fields are converted from `Africa/Cairo` to UTC timestamps before persistence. All writes are blocked in DEMO by `adminAction`.

No migration was needed: catalog/offer owner RLS, departure schedule column grants, business guards, and RPCs already exist in the Phase A schema. Test coverage is in `tests/admin-departures.test.mjs`, `tests/admin-catalog.test.mjs`, and `supabase/tests/09_admin_departures_catalog.sql`.
