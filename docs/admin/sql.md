# Admin SQL contract

This document is the database contract for the `/admin` dashboard. The dashboard must call the RPCs below through Supabase as an authenticated user. Every admin RPC is `security definer`, pins `search_path = ''`, checks the active profile role, and is executable by `authenticated` only. `anon` has no execute privilege.

## Roles

- `staff`: bookings, payments, departures, trips, reviews, dashboard summary, and manifest.
- `owner`: all staff operations plus inquiries, settings/content through the existing RLS policies, and financial reports.
- Authenticated users without an active `public.profiles` row are not staff and receive `forbidden`.
- `anon` receives SQLSTATE `42501` for admin RPCs and has no sensitive-table access.

## Booking operations

### `admin_set_booking_status`

```sql
public.admin_set_booking_status(
  p_booking_id uuid,
  p_to_status text,
  p_note text default null
) returns void
```

Allowed transitions:

- `pending` → `awaiting_payment`, `confirmed`, `cancelled`
- `awaiting_payment` → `confirmed`, `cancelled`, `pending`
- `confirmed` → `completed`, `cancelled`
- `cancelled` → `pending`
- `completed` is final

A cancellation releases `adults + children + free_children`. Reinstatement atomically re-reserves those seats and creates a new hold using `booking.seat_hold_hours`. Full departures reopen only when the seat accounting trigger releases seats; owner-set `closed` and `cancelled` departure statuses are not overridden. A non-empty note updates `bookings.admin_notes` and creates a `booking_events.event_type = 'note'` row with `auth.uid()`.

### `admin_create_booking`

```sql
public.admin_create_booking(
  p_trip_id uuid,
  p_departure_id uuid,
  p_pickup_id uuid,
  p_adults integer,
  p_children integer,
  p_free_children integer,
  p_extra_ids uuid[],
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text default null,
  p_notes text default null,
  p_source text default 'phone',
  p_locale text default 'ar',
  p_utm jsonb default '{}'
) returns jsonb
```

Staff may use `phone`, `facebook`, `whatsapp`, or `website` as `p_source`. The result is:

```json
{
  "id": "uuid",
  "ref": "TWA-XXXXXX",
  "status": "pending",
  "total": 0,
  "deposit": 0,
  "hold_expires_at": "timestamp"
}
```

Pricing, active extras, pickup surcharge, offers, deposit percentage, Egyptian phone format, and seat capacity are recalculated in SQL. This uses the same internal creator and atomic conditional departure update as `create_booking`, but has no phone rate limit.

### `admin_record_payment`

```sql
public.admin_record_payment(
  p_booking_id uuid,
  p_amount numeric,
  p_method text,
  p_status text default 'confirmed',
  p_provider_ref text default null,
  p_receipt_path text default null,
  p_note text default null
) returns uuid
```

Methods are `instapay`, `wallet`, `cash`, and `paymob`. Statuses are `pending`, `confirmed`, `failed`, and `refunded`. A receipt path, when present, must start with `<booking_id>/` and is a path in the private `payment-receipts` bucket; the column is `receipt_path`, not `receipt_url`. `recorded_by` is set to `auth.uid()`.

A payment trigger maintains `bookings.paid_amount` as the sum of confirmed payments on insert, update, and delete. Existing payment audit triggers create `payment_recorded`, `payment_updated`, or `payment_deleted` events, including the acting user.

### `admin_set_payment_receipt`

```sql
public.admin_set_payment_receipt(
  p_payment_id uuid,
  p_receipt_path text
) returns uuid
```

Staff and owners may attach or replace the receipt of an existing payment. The function derives `booking_id` from the payment, locks booking then payment, requires the exact private object in `payment-receipts`, and accepts only `<booking_id>/<UUIDv4>.(jpg|png|webp|pdf)`. It updates only `receipt_path` and returns the booking ID. The existing payment audit trigger records old/new paths and actor; the paid aggregate trigger remains unchanged. Repeating the already-linked path is a no-op. Historical objects are retained and there is no delete workaround.

## Departure and trip operations

### `admin_create_departures`

```sql
public.admin_create_departures(
  p_trip_id uuid,
  p_dates date[],
  p_capacity integer,
  p_end_offset_days integer default null,
  p_price_adult_override numeric default null,
  p_price_child_override numeric default null
) returns table(id uuid)
```

Creates open departures and returns only newly-created IDs. Existing `(trip_id, departure_date)` pairs are skipped. `p_end_offset_days`, when supplied, is added to each date. Capacity must be positive and cannot be below reserved seats.

### `admin_set_departure_status`

```sql
public.admin_set_departure_status(
  p_departure_id uuid,
  p_status text
) returns public.trip_departures
```

Accepted requested statuses are `open`, `closed`, and `cancelled`. `open` is returned as `full` when `seats_reserved = capacity`. Cancellation is rejected while any `pending`, `awaiting_payment`, or `confirmed` booking remains. Closing is always allowed.

### `admin_duplicate_trip`

```sql
public.admin_duplicate_trip(p_trip_id uuid) returns uuid
```

Staff can duplicate a trip. The new trip has an unused `-copy`, `-copy-2`, etc. slug, copy-suffixed titles, `is_active = false`, and copied images, itinerary items, pickups, and extras. Departures and bookings are not copied.

## Read models

### `admin_dashboard_summary`

```sql
public.admin_dashboard_summary() returns jsonb
```

Returns:

```json
{
  "pending_bookings": 0,
  "new_inquiries": 0,
  "today_departures": [],
  "tomorrow_departures": [],
  "low_seat_departures": [],
  "expiring_holds": []
}
```

Departure array rows contain `id`, `trip_id`, `departure_date`, `capacity`, `seats_reserved`, `seats_remaining`, `status`, and `trip_name`. Today/tomorrow and hold windows use `Africa/Cairo`; low-seat departures cover the next 14 days and use `booking.low_seats_threshold`. Holds expire within six hours are included.

### `admin_departure_manifest`

```sql
public.admin_departure_manifest(p_departure_id uuid)
returns table(
  ref text,
  customer_name text,
  phone text,
  pickup_name text,
  pickup_time time,
  adults integer,
  children integer,
  free_children integer,
  total numeric,
  paid numeric,
  remaining numeric,
  status text,
  notes text
)
```

Cancelled bookings are excluded. Rows are ordered by pickup time, then customer name. `notes` is `admin_notes` falling back to the customer booking notes.

## Owner-only reports

All report date filters use the Cairo-local date of `bookings.created_at` and include both endpoints.

```sql
public.admin_report_monthly(p_from date, p_to date)
returns table(
  month date,
  bookings bigint,
  cancelled bigint,
  revenue numeric,
  paid numeric,
  remaining numeric,
  cancellation_rate numeric
)

public.admin_report_top_trips(
  p_from date,
  p_to date,
  p_limit integer default 10
) returns table(
  trip_id uuid,
  trip_name text,
  bookings bigint,
  travellers bigint,
  revenue numeric
)

public.admin_report_sources(p_from date, p_to date)
returns table(
  source text,
  bookings bigint,
  revenue numeric,
  paid numeric
)
```

These three RPCs are owner-only and return `forbidden` to staff.

## Error codes

The UI should branch on the SQL error message/code rather than display raw database text:

- `forbidden` — SQLSTATE `42501`; missing role or owner-only operation.
- `invalid_transition` — requested booking transition is not allowed.
- `not_enough_seats` — a hold or reinstatement cannot fit the departure.
- `departure_has_bookings` — a departure with active bookings cannot be cancelled.
- `capacity_below_reserved` — a departure capacity would be less than `seats_reserved`.
- `invalid_receipt_path` — receipt path is not the strict server-generated `<booking_id>/<UUIDv4>.<allowed extension>` shape.
- `receipt_object_missing` — the named object does not exist in the private `payment-receipts` bucket.
- `invalid_payment`, `invalid_booking`, `invalid_departure`, `invalid_trip`, `invalid_request`, `invalid_phone` — invalid input or missing target.

The custom business errors use SQLSTATE `P0001`; authorization uses `42501`.

## Forbidden direct writes

The dashboard must not issue direct table writes for operational mutations:

- `authenticated` can read bookings and payments but cannot directly insert/update them.
- On `bookings`, authenticated staff can directly update only `admin_notes`; price, traveller, trip, pickup, departure, status, hold, paid, and seat-affecting fields are RPC-controlled.
- `payments` are created only through `admin_record_payment`; status corrections use `admin_update_payment_status`, and an existing receipt pointer uses `admin_set_payment_receipt`. Audit and `paid_amount` reconciliation are trigger-owned.
- `trip_departures.seats_reserved` is never writable by `authenticated`; capacity changes are guarded against `capacity_below_reserved`.
- Booking status changes must use `admin_set_booking_status`.
- `booking_events` is append-only and has no client write policy.

The existing RLS policies allow owners to update inquiry status and allow staff to insert reviews and approve/hide reviews. No UI-side privilege workaround is needed.
