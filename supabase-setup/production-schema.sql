-- Travel with Abdallah: fresh production schema handoff only.
-- Target Supabase project ref: wvcuegumvlwbsxwhzxqz
-- Target origin: https://wvcuegumvlwbsxwhzxqz.supabase.co
-- BEFORE EXECUTION, the authorized human operator must confirm in the Supabase Dashboard
-- that SQL Editor is open for exactly the project ref above. This SQL cannot verify host or
-- project identity from a ref in a comment. Do not execute before final owner review and a
-- separate explicit production-apply authorization.
--
-- Fresh-project only: no seed.sql, demo data, TEST export, Auth users, owner profile, trips,
-- prices, bookings, payments, policies content, or business settings are added beyond the exact
-- migration-owned schema/configuration statements embedded below. Manual SQL Editor execution
-- does NOT populate Supabase CLI migration history; record this handoff separately and reconcile
-- migration history before any later CLI upgrade. Never mark migrations applied without proof.
-- Scheduling is NOT VERIFIED by this bundle; pg_cron requires mandatory separate postflight.

BEGIN;

DO $fresh_production_guard$
DECLARE
  existing_public_tables text;
  existing_app_views text;
  existing_app_routines text;
BEGIN
  SELECT string_agg(quote_ident(c.relname), ', ' ORDER BY c.relname)
    INTO existing_public_tables
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relkind IN ('r', 'p');

  SELECT string_agg(quote_ident(c.relname), ', ' ORDER BY c.relname)
    INTO existing_app_views
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relkind IN ('v', 'm')
     AND c.relname = ANY (array['public_reviews']::text[]);

  SELECT string_agg(DISTINCT quote_ident(p.proname), ', ' ORDER BY quote_ident(p.proname))
    INTO existing_app_routines
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname = ANY (array['set_updated_at', 'current_app_role', 'is_owner', 'is_staff', 'profiles_guard', 'audit_booking_changes', 'audit_payment_changes', 'booking_events_block_changes', 'is_public_trip', 'is_public_navigation', 'create_booking', 'lookup_booking', 'expire_booking_holds', 'complete_past_bookings', 'create_inquiry', '_admin_create_booking_internal', 'admin_booking_seat_accounting', 'admin_reconcile_paid_amount', 'admin_departure_capacity_guard', 'admin_set_booking_status', 'admin_create_booking', 'admin_record_payment', 'admin_create_departures', 'admin_set_departure_status', 'admin_duplicate_trip', 'admin_dashboard_summary', 'admin_departure_manifest', 'admin_report_monthly', 'admin_report_top_trips', 'admin_report_sources', 'admin_update_payment_status', 'admin_set_payment_receipt']::text[]);

  IF existing_public_tables IS NOT NULL
     OR existing_app_views IS NOT NULL
     OR existing_app_routines IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '55000',
      MESSAGE = 'Fresh production guard refused schema application.',
      DETAIL = concat_ws('; ',
        CASE WHEN existing_public_tables IS NOT NULL THEN 'public tables: ' || existing_public_tables END,
        CASE WHEN existing_app_views IS NOT NULL THEN 'app views: ' || existing_app_views END,
        CASE WHEN existing_app_routines IS NOT NULL THEN 'app routines: ' || existing_app_routines END
      ),
      HINT = 'Use only on a fresh Supabase project. Do not drop, reset, or overwrite an existing database.';
  END IF;
END
$fresh_production_guard$;

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261022000100_helpers.sql
-- source sha256: c30642dc079a91cf1570c91094c3376b6adf9db2a4cc77015c62b58bce37ffad
-- ============================================================================
-- =============================================================================
-- Travel with Abdallah - migration 1 of 8: shared helpers
-- Apply the 8 migration files in numeric order (Supabase dashboard > SQL Editor,
-- or `supabase db push` later). Each file is meant to be applied ONCE; make later
-- changes in new files. Spec reference: section 6.
-- =============================================================================

-- gen_random_uuid() is built into PostgreSQL 13+ (Supabase runs 15+): no extension needed.

-- Keeps updated_at current on every UPDATE. SECURITY INVOKER, no table access.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.set_updated_at() is
  'Trigger helper: stamps updated_at = now() before every UPDATE.';

-- ============================================================================
-- END EXACT MIGRATION: 20261022000100_helpers.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261022000200_catalog_tables.sql
-- source sha256: c9e316c19372e4fa9a34efdddcb9d2e6f8b204a5c6e20b72f988fc3995234538
-- ============================================================================
-- =============================================================================
-- Migration 2 of 8: catalog tables (destinations, trip types, pickup points, trips and
-- everything that hangs off a trip). Spec section 6.
--
-- Conventions
--  * Customer-visible text is bilingual: <field>_ar (required for primary text) and
--    <field>_en (nullable). An empty English value falls back to Arabic in the app and is
--    flagged so the admin can show "translation incomplete" (spec section 3).
--  * Destinations, trip types and pickup points are DATA, not enums: owners add new ones
--    without code changes. There are no CHECK lists of slugs or cities.
--  * is_demo marks seeded demo rows so the owner can find and remove them.
--  * Money is numeric(10,2) EGP.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- destinations
-- ---------------------------------------------------------------------------
create table public.destinations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    constraint destinations_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_ar text not null constraint destinations_name_ar_not_blank check (btrim(name_ar) <> ''),
  name_en text,
  description_ar text,
  description_en text,
  best_time_ar text,
  best_time_en text,
  cover_image_url text
    constraint destinations_cover_url_format check (cover_image_url is null or cover_image_url ~ '^(https://|/)'),
  cover_image_alt_ar text,
  cover_image_alt_en text,
  cover_image_is_illustrative boolean not null default false,
  is_coastal boolean not null default false,
  seo_title_ar text,
  seo_title_en text,
  seo_description_ar text,
  seo_description_en text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint destinations_cover_has_alt check (
    cover_image_url is null or nullif(btrim(cover_image_alt_ar), '') is not null
  )
);
comment on table public.destinations is 'Places we travel to. Owner-editable data, not an enum.';
create index destinations_active_sort_idx on public.destinations (is_active, sort_order);
create trigger destinations_set_updated_at before update on public.destinations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- trip_types
-- ---------------------------------------------------------------------------
create table public.trip_types (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    constraint trip_types_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_ar text not null constraint trip_types_name_ar_not_blank check (btrim(name_ar) <> ''),
  name_en text,
  icon text,
  intro_ar text,
  intro_en text,
  seo_title_ar text,
  seo_title_en text,
  seo_description_ar text,
  seo_description_en text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.trip_types is 'Kinds of trip (day use, yachts, packages, sightseeing, ...). Owner-editable data, not an enum.';
comment on column public.trip_types.icon is 'Free-text icon key resolved by the front end. Not a database enum.';
create index trip_types_active_sort_idx on public.trip_types (is_active, sort_order);
create trigger trip_types_set_updated_at before update on public.trip_types
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- pickup_points
-- ---------------------------------------------------------------------------
create table public.pickup_points (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null constraint pickup_points_name_ar_not_blank check (btrim(name_ar) <> ''),
  name_en text,
  city_ar text not null constraint pickup_points_city_ar_not_blank check (btrim(city_ar) <> ''),
  city_en text,
  address_note_ar text,
  address_note_en text,
  map_url text
    constraint pickup_points_map_url_format check (map_url is null or map_url ~ '^https://'),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.pickup_points is 'Where customers board. City is free text so owners can add any city; it is not an enum.';
create index pickup_points_active_sort_idx on public.pickup_points (is_active, sort_order);
create trigger pickup_points_set_updated_at before update on public.pickup_points
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- trips
-- ---------------------------------------------------------------------------
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    constraint trips_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  type_id uuid not null references public.trip_types (id) on delete restrict,
  destination_id uuid not null references public.destinations (id) on delete restrict,
  title_ar text not null constraint trips_title_ar_not_blank check (btrim(title_ar) <> ''),
  title_en text,
  summary_ar text,
  summary_en text,
  description_ar text,
  description_en text,
  duration_days integer not null default 1 constraint trips_duration_days_positive check (duration_days >= 1),
  duration_label_ar text,
  duration_label_en text,
  price_adult numeric(10, 2) not null constraint trips_price_adult_nonneg check (price_adult >= 0),
  price_child numeric(10, 2) not null constraint trips_price_child_nonneg check (price_child >= 0),
  -- Children younger than this age travel free. Defined per trip (spec section 5).
  child_free_under_age smallint not null default 3
    constraint trips_child_free_age_range check (child_free_under_age between 0 and 17),
  -- Optional per-trip override of the site-wide deposit percentage (site_settings booking.deposit_percent).
  deposit_percent numeric(5, 2)
    constraint trips_deposit_percent_range check (deposit_percent is null or deposit_percent between 0 and 100),
  includes_ar text[] not null default '{}',
  includes_en text[] not null default '{}',
  excludes_ar text[] not null default '{}',
  excludes_en text[] not null default '{}',
  what_to_bring_ar text[] not null default '{}',
  what_to_bring_en text[] not null default '{}',
  cancellation_note_ar text,
  cancellation_note_en text,
  seo_title_ar text,
  seo_title_en text,
  seo_description_ar text,
  seo_description_en text,
  is_featured boolean not null default false,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.trips is 'Sellable trips. Prices here are the defaults; a departure may override them.';
comment on column public.trips.includes_en is 'Empty array = English not written yet; the app shows includes_ar and flags the translation as missing.';
create index trips_type_idx on public.trips (type_id);
create index trips_destination_idx on public.trips (destination_id);
create index trips_active_featured_idx on public.trips (is_active, is_featured);
create trigger trips_set_updated_at before update on public.trips
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- trip_images
-- ---------------------------------------------------------------------------
create table public.trip_images (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  url text not null constraint trip_images_url_format check (url ~ '^(https://|/)'),
  alt_ar text not null constraint trip_images_alt_ar_not_blank check (btrim(alt_ar) <> ''),
  alt_en text,
  -- True for stock/reference photos that do NOT show the actual trip (must be disclosed in the UI).
  is_illustrative boolean not null default false,
  credit text,
  sort_order integer not null default 0,
  is_cover boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index trip_images_trip_sort_idx on public.trip_images (trip_id, sort_order);
create unique index trip_images_one_cover_per_trip on public.trip_images (trip_id) where is_cover;
create trigger trip_images_set_updated_at before update on public.trip_images
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- trip_itinerary_items
-- ---------------------------------------------------------------------------
create table public.trip_itinerary_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  day_number integer not null default 1 constraint trip_itinerary_day_positive check (day_number >= 1),
  start_time time,
  title_ar text not null constraint trip_itinerary_title_ar_not_blank check (btrim(title_ar) <> ''),
  title_en text,
  description_ar text,
  description_en text,
  sort_order integer not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index trip_itinerary_trip_order_idx on public.trip_itinerary_items (trip_id, day_number, sort_order);
create trigger trip_itinerary_items_set_updated_at before update on public.trip_itinerary_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- trip_pickups (which pickup points a trip offers)
-- ---------------------------------------------------------------------------
create table public.trip_pickups (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  pickup_point_id uuid not null references public.pickup_points (id) on delete restrict,
  departure_time time,
  extra_price numeric(10, 2) not null default 0 constraint trip_pickups_extra_price_nonneg check (extra_price >= 0),
  sort_order integer not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- One row per trip + pickup point. Also the target of the bookings composite foreign key,
  -- so a booking can only use a pickup point that its own trip offers.
  constraint trip_pickups_trip_point_unique unique (trip_id, pickup_point_id)
);
create index trip_pickups_point_idx on public.trip_pickups (pickup_point_id);
create trigger trip_pickups_set_updated_at before update on public.trip_pickups
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- trip_departures (dated runs of a trip)
-- ---------------------------------------------------------------------------
create table public.trip_departures (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  departure_date date not null,
  end_date date,
  capacity integer not null constraint trip_departures_capacity_positive check (capacity > 0),
  seats_reserved integer not null default 0 constraint trip_departures_seats_nonneg check (seats_reserved >= 0),
  price_adult_override numeric(10, 2)
    constraint trip_departures_price_adult_override_nonneg check (price_adult_override is null or price_adult_override >= 0),
  price_child_override numeric(10, 2)
    constraint trip_departures_price_child_override_nonneg check (price_child_override is null or price_child_override >= 0),
  status text not null default 'open'
    constraint trip_departures_status_valid check (status in ('open', 'full', 'closed', 'cancelled')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trip_departures_dates_valid check (end_date is null or end_date >= departure_date),
  constraint trip_departures_seats_within_capacity check (seats_reserved <= capacity),
  -- Target of the bookings composite foreign key (a booking's departure must belong to its trip).
  constraint trip_departures_id_trip_unique unique (id, trip_id)
);
comment on column public.trip_departures.seats_reserved is
  'Tracked here; the transactional hold/release procedure (row lock) is implemented in step 3.';
create index trip_departures_trip_date_idx on public.trip_departures (trip_id, departure_date);
create index trip_departures_date_status_idx on public.trip_departures (departure_date, status);
create trigger trip_departures_set_updated_at before update on public.trip_departures
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- trip_extras
-- ---------------------------------------------------------------------------
create table public.trip_extras (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  name_ar text not null constraint trip_extras_name_ar_not_blank check (btrim(name_ar) <> ''),
  name_en text,
  price numeric(10, 2) not null constraint trip_extras_price_nonneg check (price >= 0),
  per_person boolean not null default true,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index trip_extras_trip_idx on public.trip_extras (trip_id, sort_order);
create trigger trip_extras_set_updated_at before update on public.trip_extras
  for each row execute function public.set_updated_at();

-- ============================================================================
-- END EXACT MIGRATION: 20261022000200_catalog_tables.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261022000300_booking_tables.sql
-- source sha256: 1925ec1159b7e8026fc601545ea3118ad7cbbf75faf0548c71b974d0b97e2238
-- ============================================================================
-- =============================================================================
-- Migration 3 of 8: bookings, audit log, payments, reviews, inquiries. Spec sections 5-6.
--
-- Public visitors and signed-in users without an active staff profile have no access here.
-- RLS/grants (migration 7) allow authenticated staff/owner operational access and server code. The customer-facing
-- create-booking path is a server action (step 3); it must recalculate prices on the server
-- and take the seats under a row lock on trip_departures (also step 3).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- bookings
-- ---------------------------------------------------------------------------
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  -- TWA- + 6 characters from an alphabet without look-alikes (no O/0, I/1, L).
  ref_code text not null unique
    constraint bookings_ref_code_format check (ref_code ~ '^TWA-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  trip_id uuid not null references public.trips (id) on delete restrict,
  departure_id uuid not null,
  pickup_id uuid,
  adults integer not null default 1 constraint bookings_adults_nonneg check (adults >= 0),
  children integer not null default 0 constraint bookings_children_nonneg check (children >= 0),
  extras jsonb not null default '[]'::jsonb constraint bookings_extras_is_array check (jsonb_typeof(extras) = 'array'),
  subtotal numeric(10, 2) not null constraint bookings_subtotal_nonneg check (subtotal >= 0),
  discount numeric(10, 2) not null default 0 constraint bookings_discount_nonneg check (discount >= 0),
  total numeric(10, 2) not null constraint bookings_total_nonneg check (total >= 0),
  deposit_amount numeric(10, 2) not null default 0 constraint bookings_deposit_nonneg check (deposit_amount >= 0),
  paid_amount numeric(10, 2) not null default 0 constraint bookings_paid_nonneg check (paid_amount >= 0),
  status text not null default 'pending'
    constraint bookings_status_valid check (status in ('pending', 'awaiting_payment', 'confirmed', 'completed', 'cancelled')),
  source text not null default 'website'
    constraint bookings_source_valid check (source in ('website', 'whatsapp', 'phone', 'facebook')),
  -- Language the customer booked in; staff reply in this language (spec section 3).
  locale text not null default 'ar' constraint bookings_locale_valid check (locale in ('ar', 'en')),
  utm jsonb not null default '{}'::jsonb constraint bookings_utm_is_object check (jsonb_typeof(utm) = 'object'),
  customer_name text not null constraint bookings_customer_name_not_blank check (btrim(customer_name) <> ''),
  -- Egyptian mobile: 010 / 011 / 012 / 015 followed by 8 digits (11 digits total).
  customer_phone text not null constraint bookings_customer_phone_format check (customer_phone ~ '^01[0125][0-9]{8}$'),
  customer_email text constraint bookings_customer_email_format check (customer_email is null or customer_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  notes text,
  admin_notes text,
  hold_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_has_travellers check (adults + children >= 1),
  constraint bookings_total_matches check (total = subtotal - discount),
  constraint bookings_deposit_within_total check (deposit_amount <= total),
  constraint bookings_id_trip_unique unique (id, trip_id),
  -- The departure must belong to the booked trip.
  constraint bookings_departure_belongs_to_trip
    foreign key (departure_id, trip_id) references public.trip_departures (id, trip_id) on delete restrict,
  -- The pickup point must be one the booked trip offers (skipped when pickup_id is null).
  constraint bookings_pickup_offered_by_trip
    foreign key (trip_id, pickup_id) references public.trip_pickups (trip_id, pickup_point_id) on delete restrict
);
comment on table public.bookings is 'Booking requests from website, WhatsApp, phone or Facebook. Contains customer PII: never exposed to anon.';
comment on column public.bookings.hold_expires_at is 'Seat hold deadline (hours come from site_settings booking.seat_hold_hours). Hold/expiry procedure: step 3.';
comment on column public.bookings.paid_amount is 'Maintained by the application (step 3/4) from confirmed payments; not auto-computed by the database.';
create index bookings_trip_idx on public.bookings (trip_id);
create index bookings_departure_idx on public.bookings (departure_id);
create index bookings_status_created_idx on public.bookings (status, created_at desc);
create index bookings_phone_created_idx on public.bookings (customer_phone, created_at desc);
create index bookings_hold_expiry_idx on public.bookings (hold_expires_at) where status in ('pending', 'awaiting_payment');
create trigger bookings_set_updated_at before update on public.bookings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- booking_events (append-only audit log; filled by triggers in migration 6)
-- ---------------------------------------------------------------------------
create table public.booking_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  event_type text not null
    constraint booking_events_type_valid check (
      event_type in ('booking_created', 'status_change', 'payment_recorded', 'payment_updated', 'payment_deleted', 'note')
    ),
  from_status text constraint booking_events_from_status_valid
    check (from_status is null or from_status in ('pending', 'awaiting_payment', 'confirmed', 'completed', 'cancelled')),
  to_status text constraint booking_events_to_status_valid
    check (to_status is null or to_status in ('pending', 'awaiting_payment', 'confirmed', 'completed', 'cancelled')),
  -- Deliberately NOT a foreign key: the audit trail must outlive the payment/user it describes.
  payment_id uuid,
  note text,
  metadata jsonb not null default '{}'::jsonb constraint booking_events_metadata_is_object check (jsonb_typeof(metadata) = 'object'),
  -- auth.uid() of whoever acted (null for the service role / system jobs). Not a foreign key, see above.
  actor_id uuid,
  created_at timestamptz not null default now()
);
comment on table public.booking_events is 'Append-only audit trail. Rows are written by database triggers; updates and deletes are blocked for everyone.';
create index booking_events_booking_created_idx on public.booking_events (booking_id, created_at);

-- ---------------------------------------------------------------------------
-- payments
-- ---------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  amount numeric(10, 2) not null constraint payments_amount_positive check (amount > 0),
  method text not null constraint payments_method_valid check (method in ('instapay', 'wallet', 'cash', 'paymob')),
  provider_ref text,
  status text not null default 'pending'
    constraint payments_status_valid check (status in ('pending', 'confirmed', 'failed', 'refunded')),
  -- Path of the receipt image inside the PRIVATE storage bucket "payment-receipts" (not a public URL).
  receipt_path text,
  note text,
  recorded_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.payments is 'Money received against a booking. Staff/owner and service role only.';
comment on column public.payments.receipt_path is 'Spec calls this receipt_url. Stored as a storage path because the bucket is private; the app issues short-lived signed URLs.';
create index payments_booking_idx on public.payments (booking_id);
create index payments_status_idx on public.payments (status, created_at desc);
create trigger payments_set_updated_at before update on public.payments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- reviews
-- ---------------------------------------------------------------------------
-- Customer comments keep the language they were written in. We never invent a translation
-- of a customer's words: comment_source_locale says which column is the original; the other
-- column stays empty unless the owner adds a translation. Public pages read the
-- public_reviews view (migration 7), which never exposes booking_id.
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid,
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null constraint reviews_name_not_blank check (btrim(name) <> ''),
  rating smallint not null constraint reviews_rating_range check (rating between 1 and 5),
  comment_source_locale text not null default 'ar'
    constraint reviews_comment_source_locale_valid check (comment_source_locale in ('ar', 'en')),
  comment_ar text,
  comment_en text,
  photos text[] not null default '{}',
  -- Where the review came from, e.g. imported from Facebook/WhatsApp by the owner (spec section 7).
  source text not null default 'website'
    constraint reviews_source_valid check (source in ('website', 'facebook', 'whatsapp', 'manual')),
  is_approved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reviews_original_comment_present check (
    (comment_source_locale = 'ar' and nullif(btrim(comment_ar), '') is not null)
    or (comment_source_locale = 'en' and nullif(btrim(comment_en), '') is not null)
  ),
  -- A review linked to a booking must be for that booking's trip.
  constraint reviews_booking_matches_trip
    foreign key (booking_id, trip_id) references public.bookings (id, trip_id) on delete set null (booking_id)
);
comment on table public.reviews is 'Customer reviews. Only the public_reviews view (approved rows, safe columns) is readable by visitors.';
create index reviews_trip_approved_idx on public.reviews (trip_id, is_approved);
create index reviews_booking_idx on public.reviews (booking_id);
create trigger reviews_set_updated_at before update on public.reviews
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- inquiries (group requests, private yacht requests, contact messages)
-- ---------------------------------------------------------------------------
create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  kind text not null constraint inquiries_kind_valid check (kind in ('group', 'private_yacht', 'contact')),
  name text not null constraint inquiries_name_not_blank check (btrim(name) <> ''),
  phone text constraint inquiries_phone_format check (phone is null or phone ~ '^01[0125][0-9]{8}$'),
  email text constraint inquiries_email_format check (email is null or email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  organization text,
  people_count integer constraint inquiries_people_count_positive check (people_count is null or people_count > 0),
  preferred_date date,
  trip_id uuid references public.trips (id) on delete set null,
  message text,
  status text not null default 'new' constraint inquiries_status_valid check (status in ('new', 'contacted', 'closed')),
  locale text not null default 'ar' constraint inquiries_locale_valid check (locale in ('ar', 'en')),
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inquiries_has_contact_channel check (phone is not null or email is not null)
);
comment on table public.inquiries is 'Group / private yacht / contact requests. Contains PII: owner and service role only.';
create index inquiries_status_created_idx on public.inquiries (status, created_at desc);
create trigger inquiries_set_updated_at before update on public.inquiries
  for each row execute function public.set_updated_at();

-- ============================================================================
-- END EXACT MIGRATION: 20261022000300_booking_tables.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261022000400_content_settings_tables.sql
-- source sha256: f5966e0045cb02acc837fc60edcc3a584f701075109e6e55f67c1e1868934616
-- ============================================================================
-- =============================================================================
-- Migration 4 of 8: owner-editable content, settings and templates.
--
-- Spec section 6 lists blog_posts, faqs, offers and site_settings. The human owner also
-- requires that everything routine (page text, branding, navigation, announcement, contact
-- details, deposit %, seat-hold hours, WhatsApp templates, feature visibility) is editable
-- by the site owner, so this file extends the spec MINIMALLY with:
--   media_assets, faq_categories, message_templates, content_pages / content_sections /
--   content_items, navigation_items
-- and makes site_settings a typed key/value table (see lib/content/settings-registry.json).
-- This is intentionally not a generic page builder: no HTML, JavaScript or CSS is stored.
-- Technical secrets (API keys, service credentials) are NEVER stored here; they stay in env.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- media_assets (logos and content images referenced by settings / pages)
-- ---------------------------------------------------------------------------
create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'image' constraint media_assets_kind_valid check (kind in ('image', 'logo', 'video')),
  -- Exactly one source: a Supabase Storage object, or an external / site-relative URL.
  storage_bucket text,
  storage_path text,
  external_url text constraint media_assets_external_url_format check (external_url is null or external_url ~ '^(https://|/)'),
  alt_ar text,
  alt_en text,
  is_decorative boolean not null default false,
  -- True for stock photos that do not show the real place/trip (must be disclosed in the UI).
  is_illustrative boolean not null default false,
  credit text,
  width integer constraint media_assets_width_positive check (width is null or width > 0),
  height integer constraint media_assets_height_positive check (height is null or height > 0),
  is_public boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint media_assets_single_source check (
    (storage_bucket is not null and storage_path is not null and external_url is null)
    or (storage_bucket is null and storage_path is null and external_url is not null)
  ),
  constraint media_assets_has_alt check (is_decorative or nullif(btrim(alt_ar), '') is not null)
);
comment on table public.media_assets is 'Reusable images (logo, share image, page images). Referenced by site_settings and content pages.';
create trigger media_assets_set_updated_at before update on public.media_assets
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- faq_categories / faqs
-- ---------------------------------------------------------------------------
create table public.faq_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique constraint faq_categories_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_ar text not null constraint faq_categories_name_ar_not_blank check (btrim(name_ar) <> ''),
  name_en text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger faq_categories_set_updated_at before update on public.faq_categories
  for each row execute function public.set_updated_at();

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.faq_categories (id) on delete set null,
  -- Optional: a question that belongs to one trip type landing page (e.g. day use).
  trip_type_id uuid references public.trip_types (id) on delete set null,
  question_ar text not null constraint faqs_question_ar_not_blank check (btrim(question_ar) <> ''),
  question_en text,
  answer_ar text not null constraint faqs_answer_ar_not_blank check (btrim(answer_ar) <> ''),
  answer_en text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index faqs_category_idx on public.faqs (category_id, sort_order);
create index faqs_trip_type_idx on public.faqs (trip_type_id);
create trigger faqs_set_updated_at before update on public.faqs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- blog_posts
-- ---------------------------------------------------------------------------
create table public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique constraint blog_posts_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title_ar text not null constraint blog_posts_title_ar_not_blank check (btrim(title_ar) <> ''),
  title_en text,
  excerpt_ar text,
  excerpt_en text,
  -- Plain text; a blank line starts a new paragraph. No HTML is stored.
  body_ar text not null default '',
  body_en text,
  cover_image_url text constraint blog_posts_cover_url_format check (cover_image_url is null or cover_image_url ~ '^(https://|/)'),
  cover_image_alt_ar text,
  cover_image_alt_en text,
  destination_id uuid references public.destinations (id) on delete set null,
  trip_id uuid references public.trips (id) on delete set null,
  seo_title_ar text,
  seo_title_en text,
  seo_description_ar text,
  seo_description_en text,
  is_published boolean not null default false,
  published_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint blog_posts_published_has_date check (not is_published or published_at is not null),
  constraint blog_posts_cover_has_alt check (cover_image_url is null or nullif(btrim(cover_image_alt_ar), '') is not null)
);
create index blog_posts_published_idx on public.blog_posts (is_published, published_at desc);
create trigger blog_posts_set_updated_at before update on public.blog_posts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- offers (time-bound discounts on a trip)
-- ---------------------------------------------------------------------------
create table public.offers (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  label_ar text not null constraint offers_label_ar_not_blank check (btrim(label_ar) <> ''),
  label_en text,
  discount_percent numeric(5, 2) not null constraint offers_discount_range check (discount_percent between 0 and 100),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint offers_period_valid check (ends_at > starts_at)
);
create index offers_trip_idx on public.offers (trip_id);
create index offers_period_idx on public.offers (is_active, starts_at, ends_at);
create trigger offers_set_updated_at before update on public.offers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- site_settings (typed key/value; one row per setting)
-- ---------------------------------------------------------------------------
-- value_type decides which value_* column is used (the others must be NULL). For number/boolean,
-- NULL uses the built-in default. NULL text/media explicitly clears the value; an empty English
-- part falls back to Arabic. Delete a row to restore its full built-in default.
-- ui_copy.* uses localized_text for bounded owner overrides over messages/*.json (plain text only).
-- is_public = true rows are readable by visitors (e.g. contact details, deposit %);
-- private rows (payment details, notification email) are staff/owner only.
create table public.site_settings (
  key text primary key
    constraint site_settings_key_format check (key ~ '^[a-z0-9_]+(\.[a-z0-9_]+)+$'),
  group_key text not null constraint site_settings_group_format check (group_key ~ '^[a-z0-9_]+$'),
  value_type text not null
    constraint site_settings_value_type_valid check (value_type in ('text', 'localized_text', 'number', 'boolean', 'media')),
  value_text text,
  value_ar text,
  value_en text,
  value_number numeric,
  value_boolean boolean,
  value_media_id uuid references public.media_assets (id) on delete set null,
  is_public boolean not null default false,
  label_ar text not null,
  label_en text,
  help_ar text,
  help_en text,
  sort_order integer not null default 0,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint site_settings_value_matches_type check (
    (value_type = 'text'
      and value_ar is null and value_en is null and value_number is null and value_boolean is null and value_media_id is null)
    or (value_type = 'localized_text'
      and value_text is null and value_number is null and value_boolean is null and value_media_id is null)
    or (value_type = 'number'
      and value_text is null and value_ar is null and value_en is null and value_boolean is null and value_media_id is null)
    or (value_type = 'boolean'
      and value_text is null and value_ar is null and value_en is null and value_number is null and value_media_id is null)
    or (value_type = 'media'
      and value_text is null and value_ar is null and value_en is null and value_number is null and value_boolean is null)
  )
);
comment on table public.site_settings is 'Owner-editable settings: contact, social, deposit %, seat-hold hours, announcement, feature visibility, branding. Secrets do NOT belong here.';
create index site_settings_group_idx on public.site_settings (group_key, sort_order);
create trigger site_settings_set_updated_at before update on public.site_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- message_templates (WhatsApp now, email later; Arabic + English bodies)
-- ---------------------------------------------------------------------------
create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  key text not null unique constraint message_templates_key_format check (key ~ '^[a-z0-9_]+(\.[a-z0-9_]+)+$'),
  channel text not null default 'whatsapp' constraint message_templates_channel_valid check (channel in ('whatsapp', 'email')),
  label_ar text not null,
  label_en text,
  body_ar text not null constraint message_templates_body_ar_not_blank check (btrim(body_ar) <> ''),
  body_en text,
  -- Placeholder names this template may use, written {name} in the body (validated in the app).
  placeholders text[] not null default '{}',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.message_templates is 'Owner-editable message texts (spec sections 5 and 7). Staff/owner read; owner edits.';
create trigger message_templates_set_updated_at before update on public.message_templates
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- content_pages -> content_sections -> content_items (bounded, not a page builder)
-- ---------------------------------------------------------------------------
create table public.content_pages (
  id uuid primary key default gen_random_uuid(),
  page_key text not null unique constraint content_pages_key_format check (page_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title_ar text not null constraint content_pages_title_ar_not_blank check (btrim(title_ar) <> ''),
  title_en text,
  seo_title_ar text,
  seo_title_en text,
  seo_description_ar text,
  seo_description_en text,
  og_media_id uuid references public.media_assets (id) on delete set null,
  is_published boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.content_pages is 'Owner-editable pages: home, about, groups, contact, policies. page_key is stable; titles and text are editable.';
create trigger content_pages_set_updated_at before update on public.content_pages
  for each row execute function public.set_updated_at();

create table public.content_sections (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.content_pages (id) on delete cascade,
  section_key text not null constraint content_sections_key_format check (section_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- Names which fixed front-end component renders the section (a developer-level choice).
  kind text not null constraint content_sections_kind_format check (kind ~ '^[a-z][a-z0-9_]*$'),
  eyebrow_ar text,
  eyebrow_en text,
  title_ar text,
  title_en text,
  -- Plain text; a blank line starts a new paragraph. No HTML is stored.
  body_ar text,
  body_en text,
  cta_label_ar text,
  cta_label_en text,
  cta_url text constraint content_sections_cta_url_format check (cta_url is null or cta_url ~ '^(/([^/].*)?|https://.+)$'),
  media_id uuid references public.media_assets (id) on delete set null,
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint content_sections_page_key_unique unique (page_id, section_key),
  constraint content_sections_cta_has_label check (cta_url is null or nullif(btrim(cta_label_ar), '') is not null)
);
create index content_sections_page_idx on public.content_sections (page_id, sort_order);
create trigger content_sections_set_updated_at before update on public.content_sections
  for each row execute function public.set_updated_at();

create table public.content_items (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.content_sections (id) on delete cascade,
  icon_key text,
  title_ar text not null constraint content_items_title_ar_not_blank check (btrim(title_ar) <> ''),
  title_en text,
  body_ar text,
  body_en text,
  url text constraint content_items_url_format check (url is null or url ~ '^(/([^/].*)?|https://.+)$'),
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index content_items_section_idx on public.content_items (section_id, sort_order);
create trigger content_items_set_updated_at before update on public.content_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- navigation_items (header / footer links: label, order, visibility)
-- ---------------------------------------------------------------------------
create table public.navigation_items (
  id uuid primary key default gen_random_uuid(),
  -- Where the link is rendered. Placements are layout slots in code; the links inside are data.
  placement text not null constraint navigation_items_placement_valid check (placement in ('header', 'footer_links', 'footer_policies')),
  parent_id uuid,
  label_ar text not null constraint navigation_items_label_ar_not_blank check (btrim(label_ar) <> ''),
  label_en text,
  -- Site path (starts with a single "/", without the /en prefix) or an https URL.
  href text not null constraint navigation_items_href_format check (href ~ '^(/([^/].*)?|https://.+)$'),
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  open_in_new_tab boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint navigation_items_not_own_parent check (parent_id is null or parent_id <> id),
  constraint navigation_items_id_placement_unique unique (id, placement),
  constraint navigation_items_parent_same_placement
    foreign key (parent_id, placement) references public.navigation_items (id, placement) on delete cascade
);
create index navigation_items_placement_idx on public.navigation_items (placement, sort_order);
create trigger navigation_items_set_updated_at before update on public.navigation_items
  for each row execute function public.set_updated_at();

-- ============================================================================
-- END EXACT MIGRATION: 20261022000400_content_settings_tables.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261022000500_profiles_and_access.sql
-- source sha256: 0c2319648c0a64e18745b6241b9fd11e4096c05fcf50af5b0b90f2c538d2240d
-- ============================================================================
-- =============================================================================
-- Migration 5 of 8: staff profiles and role helpers (spec sections 6 and 7).
--
-- Customers have NO accounts. Supabase Auth is used by administrators only, but "authenticated"
-- is NOT the same as "staff": a signed-in user is staff/owner only if an ACTIVE row exists in
-- public.profiles. Nothing creates a profile automatically on sign-up (there is deliberately no
-- trigger on auth.users), so an arbitrary person who signs up gets no access.
--
-- Bootstrapping the first owner is a manual one-off SQL step documented in README.md
-- ("Create the first owner"). No e-mail, password or user id is stored in this repository.
-- =============================================================================

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null constraint profiles_role_valid check (role in ('owner', 'staff')),
  display_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.profiles is 'Staff/owner roles for Supabase Auth users. Only the owner manages rows; roles are never self-service.';
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Role helpers used by RLS policies.
-- SECURITY DEFINER so they can read public.profiles without triggering that table's own RLS
-- (which would recurse). search_path is pinned to '' and every reference is schema-qualified.
-- EXECUTE is limited to the `authenticated` role in migration 7; anon cannot call them.
-- ---------------------------------------------------------------------------
create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and p.is_active
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() = 'owner', false)
$$;

-- Owner or staff. Used for trips/bookings/reviews work that both roles may do.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() in ('owner', 'staff'), false)
$$;

comment on function public.current_app_role() is 'Role of the calling Supabase Auth user from public.profiles, or NULL for anon / non-staff users.';

-- ---------------------------------------------------------------------------
-- Guard: the last active owner can never be deleted, deactivated or demoted, and the
-- user id of a profile cannot be changed. (Escalating roles is already impossible for
-- staff because they have no INSERT/UPDATE/DELETE policy on profiles.)
-- ---------------------------------------------------------------------------
create or replace function public.profiles_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  other_owners integer;
begin
  if tg_op = 'UPDATE' and new.id is distinct from old.id then
    raise exception 'profiles.id is immutable' using errcode = '23514';
  end if;

  if old.role = 'owner' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'owner' or not new.is_active) then
    -- Lock the complete active-owner set, not just the row being removed. Concurrent
    -- removals must wait or one transaction must abort (deadlock/serialization failure),
    -- rather than both observing the other owner and leaving the site ownerless.
    -- Do not replace this with an unlocked count or a snapshot-only advisory-lock check.
    perform p.id from public.profiles p
    where p.role = 'owner' and p.is_active
    order by p.id for update;

    select count(*) into other_owners
    from public.profiles p
    where p.role = 'owner' and p.is_active and p.id <> old.id;

    if other_owners = 0 then
      raise exception 'the last active owner cannot be removed, deactivated or demoted' using errcode = '23514';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_trigger
  before update or delete on public.profiles
  for each row execute function public.profiles_guard();

-- ============================================================================
-- END EXACT MIGRATION: 20261022000500_profiles_and_access.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261022000600_audit_triggers.sql
-- source sha256: 94ba7be348b3671ffb7cb4577674677c5e4cd5242a3ef65897a5363bac0891f1
-- ============================================================================
-- =============================================================================
-- Migration 6 of 8: audit trail (spec: "every booking status change and payment is logged
-- in booking_events").
--
-- The log is written by DATABASE TRIGGERS, so no application code path can change a booking
-- status or a payment without leaving a row, and a future bug cannot silently skip logging.
-- The functions are SECURITY DEFINER so they can insert into booking_events even though no
-- client role has an INSERT policy on that table.
-- =============================================================================

create or replace function public.audit_booking_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.booking_events (booking_id, event_type, from_status, to_status, note, actor_id)
    values (new.id, 'booking_created', null, new.status, 'booking created', (select auth.uid()));
  elsif new.status is distinct from old.status then
    insert into public.booking_events (booking_id, event_type, from_status, to_status, actor_id)
    values (new.id, 'status_change', old.status, new.status, (select auth.uid()));
  end if;
  return null;
end;
$$;

create trigger bookings_audit
  after insert or update on public.bookings
  for each row execute function public.audit_booking_changes();

create or replace function public.audit_payment_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_booking uuid;
  current_booking_status text;
begin
  if tg_op = 'UPDATE' and new.booking_id is distinct from old.booking_id then
    raise exception 'payments.booking_id is immutable; record a correction against the original booking'
      using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    target_booking := old.booking_id;
  else
    target_booking := new.booking_id;
  end if;

  select b.status into current_booking_status from public.bookings b where b.id = target_booking;

  if tg_op = 'INSERT' then
    insert into public.booking_events (booking_id, event_type, from_status, to_status, payment_id, metadata, actor_id)
    values (
      new.booking_id, 'payment_recorded', current_booking_status, current_booking_status, new.id,
      to_jsonb(new) - 'updated_at',
      (select auth.uid())
    );
  elsif tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
      insert into public.booking_events (booking_id, event_type, from_status, to_status, payment_id, metadata, actor_id)
      values (
        new.booking_id, 'payment_updated', current_booking_status, current_booking_status, new.id,
        jsonb_build_object(
          'old', to_jsonb(old) - 'updated_at',
          'new', to_jsonb(new) - 'updated_at'
        ),
        (select auth.uid())
      );
    end if;
  else
    insert into public.booking_events (booking_id, event_type, from_status, to_status, payment_id, metadata, actor_id)
    values (
      old.booking_id, 'payment_deleted', current_booking_status, current_booking_status, old.id,
      to_jsonb(old) - 'updated_at',
      (select auth.uid())
    );
  end if;
  return null;
end;
$$;

create trigger payments_audit
  after insert or update or delete on public.payments
  for each row execute function public.audit_payment_changes();

-- ---------------------------------------------------------------------------
-- booking_events is append-only for EVERYONE (clients, owner, even the service role):
-- updates, deletes and truncation are rejected. RLS also gives clients no write policy.
-- ---------------------------------------------------------------------------
create or replace function public.booking_events_block_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'booking_events is append-only (% is not allowed)', tg_op using errcode = '42501';
end;
$$;

create trigger booking_events_no_update_delete
  before update or delete on public.booking_events
  for each row execute function public.booking_events_block_changes();

create trigger booking_events_no_truncate
  before truncate on public.booking_events
  for each statement execute function public.booking_events_block_changes();

-- ============================================================================
-- END EXACT MIGRATION: 20261022000600_audit_triggers.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261022000700_privileges_and_rls.sql
-- source sha256: cb86bc52aa4d2bff0756fd96d2f0ce06d67a6bf6374ca53019f54e9355adeb87
-- ============================================================================
-- =============================================================================
-- Migration 7 of 8: privileges and Row Level Security.
--
-- Security model (summary; full matrix in README.md):
--   anon (visitors)      : read PUBLISHED / ACTIVE content only. No access at all to bookings,
--                          booking_events, payments, inquiries, profiles, message_templates,
--                          or the reviews table (approved reviews come from public_reviews).
--                          NO insert/update/delete anywhere: bookings, inquiries and payments
--                          are created server-side with the service role (step 3).
--   authenticated        : a signed-in Auth user is NOT automatically staff. Staff/owner powers
--                          require an active row in public.profiles (public.is_staff() / is_owner()).
--   staff                : trips + trip children, bookings, payments (operational recording),
--                          reviews. Read-only: destinations, trip types, pickup points, settings,
--                          message templates, offers.
--   owner                : everything above plus settings, users (profiles), content, navigation,
--                          templates, offers, destinations/types/pickup points, inquiries.
--   service_role         : bypasses RLS (Supabase default). Server-side code only.
--
-- Payments note: staff can read/record payment ROWS because passenger lists and the booking
-- workflow need paid/remaining amounts. Financial REPORTS (revenue, totals) are an owner-only
-- feature enforced in the application layer in step 4; this database does not claim to hide
-- individual payment rows from staff.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Visibility helper: is this trip publicly visible (trip, destination AND type all active)?
-- SECURITY INVOKER on purpose (no privilege escalation): it runs with the caller's rights, so
-- RLS on trips/destinations/trip_types also applies. The explicit joins keep the rule correct
-- when it is evaluated by the owner of a view (public_reviews).
-- ---------------------------------------------------------------------------
create or replace function public.is_public_trip(p_trip_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.trips t
    join public.destinations d on d.id = t.destination_id
    join public.trip_types tt on tt.id = t.type_id
    where t.id = p_trip_id
      and t.is_active
      and d.is_active
      and tt.is_active
  )
$$;

-- A navigation child is public only when its entire ancestor chain is visible. Reading the
-- table from its own policy would recurse, so this narrowly scoped DEFINER returns a boolean
-- only. Cycles have no root and are never public; the path array bounds recursion safely.
create or replace function public.is_public_navigation(p_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive ancestors as (
    select n.id, n.parent_id, n.is_visible, array[n.id] as path
    from public.navigation_items n where n.id = p_item_id
    union all
    select p.id, p.parent_id, p.is_visible, a.path || p.id
    from public.navigation_items p join ancestors a on p.id = a.parent_id
    where not p.id = any(a.path)
  )
  select coalesce(bool_and(a.is_visible) and bool_or(a.parent_id is null), false)
  from ancestors a
$$;

-- ---------------------------------------------------------------------------
-- 1. Start closed: remove every default grant Supabase gave to anon/authenticated.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Enable RLS on every table (a table without policies is invisible to clients).
-- ---------------------------------------------------------------------------
alter table public.destinations enable row level security;
alter table public.trip_types enable row level security;
alter table public.pickup_points enable row level security;
alter table public.trips enable row level security;
alter table public.trip_images enable row level security;
alter table public.trip_itinerary_items enable row level security;
alter table public.trip_pickups enable row level security;
alter table public.trip_departures enable row level security;
alter table public.trip_extras enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_events enable row level security;
alter table public.payments enable row level security;
alter table public.reviews enable row level security;
alter table public.inquiries enable row level security;
alter table public.media_assets enable row level security;
alter table public.faq_categories enable row level security;
alter table public.faqs enable row level security;
alter table public.blog_posts enable row level security;
alter table public.offers enable row level security;
alter table public.site_settings enable row level security;
alter table public.message_templates enable row level security;
alter table public.content_pages enable row level security;
alter table public.content_sections enable row level security;
alter table public.content_items enable row level security;
alter table public.navigation_items enable row level security;
alter table public.profiles enable row level security;

-- ---------------------------------------------------------------------------
-- 3. Function privileges (role helpers are for signed-in users only).
-- ---------------------------------------------------------------------------
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_public_trip(uuid) to anon, authenticated;
grant execute on function public.is_public_navigation(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Table privileges. RLS policies below decide WHICH rows; these decide WHAT verbs.
-- ---------------------------------------------------------------------------
-- Public content: readable by visitors (rows filtered by policies below).
grant select on
  public.destinations, public.trip_types, public.pickup_points, public.trips, public.trip_images,
  public.trip_itinerary_items, public.trip_pickups, public.trip_departures, public.trip_extras,
  public.faq_categories, public.faqs, public.blog_posts, public.offers, public.site_settings,
  public.media_assets, public.content_pages, public.content_sections, public.content_items,
  public.navigation_items
to anon, authenticated;

-- Signed-in staff/owner sessions may write; non-staff users are stopped by RLS.
grant insert, update, delete on
  public.destinations, public.trip_types, public.pickup_points, public.trips, public.trip_images,
  public.trip_itinerary_items, public.trip_pickups, public.trip_departures, public.trip_extras,
  public.faq_categories, public.faqs, public.blog_posts, public.offers, public.site_settings,
  public.media_assets, public.content_pages, public.content_sections, public.content_items,
  public.navigation_items
to authenticated;

grant select, insert, update, delete on public.message_templates to authenticated;
grant select, insert, update, delete on public.reviews to authenticated;
grant select, insert, update, delete on public.inquiries to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
-- Bookings and payments can never be deleted by a client session; the audit log is read-only.
grant select, insert, update on public.bookings to authenticated;
grant select, insert, update on public.payments to authenticated;
grant select on public.booking_events to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Policies: public catalog (visitors + any signed-in user see the same public rows).
--    Child tables require the parent trip, its destination and its type to be active.
-- ---------------------------------------------------------------------------
create policy destinations_public_read on public.destinations
  for select to anon, authenticated using (is_active);

create policy trip_types_public_read on public.trip_types
  for select to anon, authenticated using (is_active);

create policy pickup_points_public_read on public.pickup_points
  for select to anon, authenticated using (is_active);

-- trips cannot call is_public_trip() here (it reads trips, which would recurse), so the rule is inline.
create policy trips_public_read on public.trips
  for select to anon, authenticated
  using (
    is_active
    and exists (select 1 from public.destinations d where d.id = trips.destination_id and d.is_active)
    and exists (select 1 from public.trip_types tt where tt.id = trips.type_id and tt.is_active)
  );

create policy trip_images_public_read on public.trip_images
  for select to anon, authenticated using (public.is_public_trip(trip_id));

create policy trip_itinerary_items_public_read on public.trip_itinerary_items
  for select to anon, authenticated using (public.is_public_trip(trip_id));

create policy trip_pickups_public_read on public.trip_pickups
  for select to anon, authenticated
  using (
    public.is_public_trip(trip_id)
    and exists (select 1 from public.pickup_points pp where pp.id = trip_pickups.pickup_point_id and pp.is_active)
  );

-- Visitors see open and full departures (full shows "sold out"); closed/cancelled stay hidden.
create policy trip_departures_public_read on public.trip_departures
  for select to anon, authenticated
  using (status in ('open', 'full') and public.is_public_trip(trip_id));

create policy trip_extras_public_read on public.trip_extras
  for select to anon, authenticated using (is_active and public.is_public_trip(trip_id));

-- Offers are time-bound: visible only while running.
create policy offers_public_read on public.offers
  for select to anon, authenticated
  using (is_active and starts_at <= now() and ends_at > now() and public.is_public_trip(trip_id));

-- ---------------------------------------------------------------------------
-- 6. Policies: public content and settings.
-- ---------------------------------------------------------------------------
create policy faq_categories_public_read on public.faq_categories
  for select to anon, authenticated using (is_active);

create policy faqs_public_read on public.faqs
  for select to anon, authenticated
  using (
    is_active
    and (category_id is null or exists (select 1 from public.faq_categories c where c.id = faqs.category_id and c.is_active))
    and (trip_type_id is null or exists (select 1 from public.trip_types tt where tt.id = faqs.trip_type_id and tt.is_active))
  );

create policy blog_posts_public_read on public.blog_posts
  for select to anon, authenticated using (is_published and published_at <= now());

create policy site_settings_public_read on public.site_settings
  for select to anon, authenticated using (is_public);

create policy media_assets_public_read on public.media_assets
  for select to anon, authenticated using (is_public);

create policy content_pages_public_read on public.content_pages
  for select to anon, authenticated using (is_published);

create policy content_sections_public_read on public.content_sections
  for select to anon, authenticated
  using (
    is_visible
    and exists (select 1 from public.content_pages p where p.id = content_sections.page_id and p.is_published)
  );

create policy content_items_public_read on public.content_items
  for select to anon, authenticated
  using (
    is_visible
    and exists (
      select 1
      from public.content_sections s
      join public.content_pages p on p.id = s.page_id
      where s.id = content_items.section_id and s.is_visible and p.is_published
    )
  );

create policy navigation_items_public_read on public.navigation_items
  for select to anon, authenticated using (public.is_public_navigation(id));

-- ---------------------------------------------------------------------------
-- 7. Policies: staff + owner. is_staff() = owner or staff; is_owner() = owner only.
-- ---------------------------------------------------------------------------
-- Trips and everything that hangs off a trip: staff may manage (spec section 7).
create policy trips_staff_all on public.trips
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy trip_images_staff_all on public.trip_images
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy trip_itinerary_items_staff_all on public.trip_itinerary_items
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy trip_pickups_staff_all on public.trip_pickups
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy trip_departures_staff_all on public.trip_departures
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy trip_extras_staff_all on public.trip_extras
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Staff can READ lookup data and settings they need, including inactive rows and private settings.
create policy destinations_staff_read on public.destinations
  for select to authenticated using (public.is_staff());
create policy trip_types_staff_read on public.trip_types
  for select to authenticated using (public.is_staff());
create policy pickup_points_staff_read on public.pickup_points
  for select to authenticated using (public.is_staff());
create policy offers_staff_read on public.offers
  for select to authenticated using (public.is_staff());
create policy site_settings_staff_read on public.site_settings
  for select to authenticated using (public.is_staff());
create policy message_templates_staff_read on public.message_templates
  for select to authenticated using (public.is_staff());

-- Bookings: staff read, create (manual bookings), update (status, notes). Never delete.
create policy bookings_staff_select on public.bookings
  for select to authenticated using (public.is_staff());
create policy bookings_staff_insert on public.bookings
  for insert to authenticated with check (public.is_staff());
create policy bookings_staff_update on public.bookings
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

-- Payments: staff record and correct payments for the booking workflow. Never delete.
create policy payments_staff_select on public.payments
  for select to authenticated using (public.is_staff());
create policy payments_staff_insert on public.payments
  for insert to authenticated with check (public.is_staff());
create policy payments_staff_update on public.payments
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

-- Audit log: staff can read; NOBODY has an insert/update/delete policy (triggers write it).
create policy booking_events_staff_select on public.booking_events
  for select to authenticated using (public.is_staff());

-- Reviews: staff moderate (approve/hide, add imported reviews).
create policy reviews_staff_all on public.reviews
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Owner-only management.
create policy destinations_owner_write on public.destinations
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy trip_types_owner_write on public.trip_types
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy pickup_points_owner_write on public.pickup_points
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy offers_owner_write on public.offers
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy faq_categories_owner_write on public.faq_categories
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy faqs_owner_write on public.faqs
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy blog_posts_owner_all on public.blog_posts
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy site_settings_owner_write on public.site_settings
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy message_templates_owner_write on public.message_templates
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy media_assets_owner_all on public.media_assets
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy content_pages_owner_all on public.content_pages
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy content_sections_owner_all on public.content_sections
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy content_items_owner_all on public.content_items
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy navigation_items_owner_all on public.navigation_items
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy inquiries_owner_all on public.inquiries
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- Profiles: a user may read only their own profile; only an owner manages profiles.
-- Staff have NO insert/update/delete policy, so nobody can promote themselves.
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_owner_all on public.profiles
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- ---------------------------------------------------------------------------
-- 8. Public reviews view: approved reviews of publicly visible trips, SAFE columns only.
-- booking_id, source and updated_at are deliberately not exposed. The view runs with its owner's
-- rights (so it can read the otherwise-hidden reviews table) and is protected by security_barrier
-- plus the explicit WHERE clause. It is the ONLY way visitors read reviews.
-- ---------------------------------------------------------------------------
create or replace view public.public_reviews
with (security_barrier = true)
as
select
  r.id,
  r.trip_id,
  r.name,
  r.rating,
  r.comment_source_locale,
  r.comment_ar,
  r.comment_en,
  r.photos,
  r.created_at
from public.reviews r
where r.is_approved
  and public.is_public_trip(r.trip_id);

comment on view public.public_reviews is 'Public-safe projection of reviews. Does not expose booking_id or any booking data.';

revoke all on public.public_reviews from public, anon, authenticated;
grant select on public.public_reviews to anon, authenticated;

-- ============================================================================
-- END EXACT MIGRATION: 20261022000700_privileges_and_rls.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261022000800_storage.sql
-- source sha256: 861a9b396192985f6886ad629c2e6da125dd51f19704a559f957416352e5283a
-- ============================================================================
-- =============================================================================
-- Migration 8 of 8: Supabase Storage buckets and policies (spec section 3: images in Storage).
--
-- Two buckets only:
--   public-media      PUBLIC. Trip photos, brand/content images. Anyone can fetch an object
--                     by its URL, but visitors cannot LIST the bucket (no SELECT policy for anon).
--                     Upload: owner anywhere; staff only under the "trips/" folder.
--   payment-receipts  PRIVATE. Payment receipt images/PDFs. No public read or list. Only staff
--                     and owner can read/upload; only the owner can replace or delete.
--                     The app serves receipts with short-lived signed URLs (step 4).
-- Object path convention: public-media/trips/<trip_id>/<file>, payment-receipts/<booking_id>/<file>.
--
-- Run this in the Supabase SQL editor (it needs the storage schema that Supabase provides).
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('public-media', 'public-media', true, 5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('payment-receipts', 'payment-receipts', false, 5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- public-media policies (no anon policy: public URLs work without one; listing is not allowed)
-- ---------------------------------------------------------------------------
drop policy if exists public_media_staff_select on storage.objects;
create policy public_media_staff_select on storage.objects
  for select to authenticated
  using (bucket_id = 'public-media' and public.is_staff());

drop policy if exists public_media_staff_insert_trips on storage.objects;
create policy public_media_staff_insert_trips on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'public-media'
    and public.is_staff()
    and (storage.foldername(name))[1] = 'trips'
  );

drop policy if exists public_media_staff_update_trips on storage.objects;
create policy public_media_staff_update_trips on storage.objects
  for update to authenticated
  using (
    bucket_id = 'public-media'
    and public.is_staff()
    and (storage.foldername(name))[1] = 'trips'
  )
  with check (
    bucket_id = 'public-media'
    and public.is_staff()
    and (storage.foldername(name))[1] = 'trips'
  );

drop policy if exists public_media_staff_delete_trips on storage.objects;
create policy public_media_staff_delete_trips on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'public-media'
    and public.is_staff()
    and (storage.foldername(name))[1] = 'trips'
  );

drop policy if exists public_media_owner_all on storage.objects;
create policy public_media_owner_all on storage.objects
  for all to authenticated
  using (bucket_id = 'public-media' and public.is_owner())
  with check (bucket_id = 'public-media' and public.is_owner());

-- ---------------------------------------------------------------------------
-- payment-receipts policies (private)
-- ---------------------------------------------------------------------------
drop policy if exists payment_receipts_staff_select on storage.objects;
create policy payment_receipts_staff_select on storage.objects
  for select to authenticated
  using (bucket_id = 'payment-receipts' and public.is_staff());

drop policy if exists payment_receipts_staff_insert on storage.objects;
create policy payment_receipts_staff_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'payment-receipts' and public.is_staff());

drop policy if exists payment_receipts_owner_all on storage.objects;
create policy payment_receipts_owner_all on storage.objects
  for all to authenticated
  using (bucket_id = 'payment-receipts' and public.is_owner())
  with check (bucket_id = 'payment-receipts' and public.is_owner());

-- ============================================================================
-- END EXACT MIGRATION: 20261022000800_storage.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261023000100_booking_flow.sql
-- source sha256: ae392a981f95a527e02d4910d83c0caf035f60d07aa9a59e924a0cb6b498bc34
-- ============================================================================
-- Step 3: customer booking flow. Existing migration history is immutable.
alter table public.bookings add column free_children integer not null default 0
  constraint bookings_free_children_nonneg check (free_children >= 0);
alter table public.bookings drop constraint bookings_has_travellers;
alter table public.bookings add constraint bookings_has_travellers check (adults + children + free_children >= 1);

create or replace function public.create_booking(
  p_trip_id uuid, p_departure_id uuid, p_pickup_id uuid,
  p_adults integer, p_children integer, p_free_children integer, p_extra_ids uuid[],
  p_customer_name text, p_customer_phone text, p_customer_email text, p_notes text,
  p_source text, p_locale text, p_utm jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t public.trips%rowtype; d public.trip_departures%rowtype; pk public.trip_pickups%rowtype;
  v_seats integer; v_rate integer; v_deposit numeric; v_hold integer; v_discount numeric;
  v_subtotal numeric(10,2); v_disc numeric(10,2); v_total numeric(10,2); v_deposit_amount numeric(10,2);
  v_extras jsonb := '[]'::jsonb; v_extra record; v_ref text; v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_id uuid; v_i integer; v_cairo_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if p_adults < 0 or p_children < 0 or p_free_children < 0 or p_adults+p_children+p_free_children < 1 then raise exception 'invalid_travellers'; end if;
  if p_customer_phone !~ '^01[0125][0-9]{8}$' then raise exception 'invalid_phone'; end if;
  if p_source not in ('website','whatsapp') or p_locale not in ('ar','en') then raise exception 'invalid_request'; end if;
  select * into t from public.trips where id=p_trip_id and is_active;
  if not found or not exists(select 1 from public.destinations where id=t.destination_id and is_active)
    or not exists(select 1 from public.trip_types where id=t.type_id and is_active) then raise exception 'trip_unavailable'; end if;
  select * into d from public.trip_departures where id=p_departure_id and trip_id=p_trip_id for update;
  if not found then raise exception 'departure_closed'; end if;
  -- Release this departure's expired holds before checking seats.
  for v_id in select id from public.bookings where departure_id=d.id and status in ('pending','awaiting_payment') and hold_expires_at <= now() for update loop
    update public.bookings set status='cancelled' where id=v_id;
    insert into public.booking_events(booking_id,event_type,note) values(v_id,'note','Automatically cancelled: booking hold expired');
    update public.trip_departures set seats_reserved=greatest(0,seats_reserved-(select adults+children+free_children from public.bookings where id=v_id)), status=case when status='full' then 'open' else status end where id=d.id;
  end loop;
  select * into d from public.trip_departures where id=p_departure_id;
  if d.departure_date < v_cairo_today or d.status <> 'open' then raise exception 'departure_closed'; end if;
  if p_pickup_id is not null then
    select * into pk from public.trip_pickups where trip_id=p_trip_id and pickup_point_id=p_pickup_id;
    if not found then raise exception 'invalid_pickup'; end if;
  elsif exists(select 1 from public.trip_pickups where trip_id=p_trip_id) then
    raise exception 'invalid_pickup';
  end if;
  if exists(select 1 from unnest(coalesce(p_extra_ids,'{}'::uuid[])) x(id) left join public.trip_extras e on e.id=x.id and e.trip_id=p_trip_id and e.is_active where e.id is null) then raise exception 'invalid_extra'; end if;
  select coalesce(value_number,25) into v_deposit from public.site_settings where key='booking.deposit_percent'; v_deposit:=coalesce(t.deposit_percent,v_deposit,25);
  select coalesce(value_number,24)::integer into v_hold from public.site_settings where key='booking.seat_hold_hours'; v_hold:=coalesce(v_hold,24);
  select coalesce(value_number,5)::integer into v_rate from public.site_settings where key='booking.max_requests_per_phone_per_day'; v_rate:=coalesce(v_rate,5);
  if (select count(*) from public.bookings where customer_phone=p_customer_phone and (created_at at time zone 'Africa/Cairo')::date=v_cairo_today)>=v_rate then raise exception 'rate_limited'; end if;
  -- Atomic conditional update is the concurrency boundary; PostgreSQL rechecks the predicate after row-lock waits.
  update public.trip_departures set seats_reserved=seats_reserved+p_adults+p_children+p_free_children,
    status=case when seats_reserved+p_adults+p_children+p_free_children=capacity then 'full' else status end
    where id=d.id and status='open' and seats_reserved+p_adults+p_children+p_free_children<=capacity returning seats_reserved into v_seats;
  if not found then raise exception 'not_enough_seats'; end if;
  v_discount:=coalesce((select max(discount_percent) from public.offers where trip_id=t.id and is_active and starts_at<=now() and ends_at>now()),0);
  v_subtotal:=round((coalesce(d.price_adult_override,t.price_adult)*p_adults+coalesce(d.price_child_override,t.price_child)*p_children+coalesce(pk.extra_price,0)*(p_adults+p_children+p_free_children)+coalesce((select sum(e.price*case when e.per_person then p_adults+p_children+p_free_children else 1 end) from public.trip_extras e where e.id=any(coalesce(p_extra_ids,'{}'::uuid[]))),0))::numeric,2);
  v_disc:=round(v_subtotal*v_discount/100,2); v_total:=v_subtotal-v_disc; v_deposit_amount:=round(v_total*v_deposit/100,2);
  select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'name_ar',e.name_ar,'name_en',e.name_en,'price',e.price,'per_person',e.per_person) order by e.id),'[]'::jsonb) into v_extras from public.trip_extras e where e.id=any(coalesce(p_extra_ids,'{}'::uuid[]));
  for v_i in 1..12 loop
    v_ref:='TWA-'; for v_rate in 1..6 loop v_ref:=v_ref||substr(v_alphabet,1+floor(random()*length(v_alphabet))::integer,1); end loop;
    exit when not exists(select 1 from public.bookings where ref_code=v_ref);
  end loop;
  if exists(select 1 from public.bookings where ref_code=v_ref) then raise exception 'reference_collision'; end if;
  insert into public.bookings(ref_code,trip_id,departure_id,pickup_id,adults,children,free_children,extras,subtotal,discount,total,deposit_amount,status,source,locale,utm,customer_name,customer_phone,customer_email,notes,hold_expires_at)
  values(v_ref,t.id,d.id,p_pickup_id,p_adults,p_children,p_free_children,v_extras,v_subtotal,v_disc,v_total,v_deposit_amount,'pending',p_source,p_locale,
    case when jsonb_typeof(p_utm)='object' then p_utm else '{}'::jsonb end,left(btrim(p_customer_name),120),p_customer_phone,nullif(btrim(p_customer_email),''),left(nullif(btrim(p_notes),''),2000),now()+make_interval(hours=>v_hold)) returning id into v_id;
  return jsonb_build_object('id',v_id,'ref',v_ref,'status','pending','total',v_total,'deposit',v_deposit_amount,'hold_expires_at',now()+make_interval(hours=>v_hold));
end $$;

create or replace function public.lookup_booking(p_ref text,p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings%rowtype;
begin
  if p_phone !~ '^01[0125][0-9]{8}$' or p_ref !~ '^TWA-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$' then return null; end if;
  select * into b from public.bookings where ref_code=p_ref and customer_phone=p_phone;
  if not found then return null; end if;
  if b.status in ('pending','awaiting_payment') and b.hold_expires_at<=now() then
    update public.bookings set status='cancelled' where id=b.id;
    insert into public.booking_events(booking_id,event_type,note) values(b.id,'note','Automatically cancelled: booking hold expired');
    update public.trip_departures set seats_reserved=greatest(0,seats_reserved-b.adults-b.children-b.free_children),status=case when status='full' then 'open' else status end where id=b.departure_id;
    select * into b from public.bookings where id=b.id;
  end if;
  return jsonb_build_object('ref',b.ref_code,'status',b.status,'trip_id',b.trip_id,'departure_id',b.departure_id,'pickup_id',b.pickup_id,'adults',b.adults,'children',b.children,'free_children',b.free_children,'extras',b.extras,'total',b.total,'deposit',b.deposit_amount,'paid',b.paid_amount,'hold_expires_at',b.hold_expires_at,'locale',b.locale);
end $$;

create or replace function public.expire_booking_holds() returns integer language plpgsql security definer set search_path = '' as $$
declare n integer:=0; b record;
begin
 for b in select id,departure_id,adults+children+free_children seats from public.bookings where status in ('pending','awaiting_payment') and hold_expires_at<=now() for update loop
  update public.bookings set status='cancelled' where id=b.id;
  insert into public.booking_events(booking_id,event_type,note) values(b.id,'note','Automatically cancelled: booking hold expired');
  update public.trip_departures set seats_reserved=greatest(0,seats_reserved-b.seats),status=case when status='full' then 'open' else status end where id=b.departure_id;n:=n+1;
 end loop; return n;
end $$;

create or replace function public.complete_past_bookings() returns integer language plpgsql security definer set search_path = '' as $$
declare n integer:=0; b record;
begin
 for b in select x.id from public.bookings x join public.trip_departures d on d.id=x.departure_id where x.status='confirmed' and coalesce(d.end_date,d.departure_date)<(now() at time zone 'Africa/Cairo')::date for update of x loop
  update public.bookings set status='completed' where id=b.id;n:=n+1;
  insert into public.booking_events(booking_id,event_type,note) values(b.id,'note','Automatically completed: trip end date passed');
 end loop;return n;
end $$;

create or replace function public.create_inquiry(p_kind text,p_name text,p_phone text,p_email text,p_organization text,p_people integer,p_date date,p_trip uuid,p_message text,p_locale text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare n integer; limit_n integer; v_id uuid;
begin
 if p_kind not in ('group','private_yacht','contact') or p_locale not in ('ar','en') or p_name is null or btrim(p_name)='' then raise exception 'invalid_request'; end if;
 if p_phone is not null and p_phone !~ '^01[0125][0-9]{8}$' then raise exception 'invalid_phone'; end if;
 select coalesce(value_number,5)::integer into limit_n from public.site_settings where key='booking.max_requests_per_phone_per_day';limit_n:=coalesce(limit_n,5);
 if p_phone is not null then select count(*) into n from public.inquiries where phone=p_phone and (created_at at time zone 'Africa/Cairo')::date=(now() at time zone 'Africa/Cairo')::date; if n>=limit_n then raise exception 'rate_limited'; end if; end if;
 insert into public.inquiries(kind,name,phone,email,organization,people_count,preferred_date,trip_id,message,locale) values(p_kind,left(btrim(p_name),120),p_phone,nullif(btrim(p_email),''),left(nullif(btrim(p_organization),''),200),p_people,p_date,p_trip,left(nullif(btrim(p_message),''),3000),p_locale) returning id into v_id; return v_id;
end $$;

revoke all on function public.create_booking(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb) from public,anon,authenticated;
revoke all on function public.lookup_booking(text,text) from public,anon,authenticated;
revoke all on function public.expire_booking_holds() from public,anon,authenticated;
revoke all on function public.complete_past_bookings() from public,anon,authenticated;
revoke all on function public.create_inquiry(text,text,text,text,text,integer,date,uuid,text,text) from public,anon,authenticated;
grant execute on function public.create_booking(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb) to service_role;
grant execute on function public.lookup_booking(text,text) to service_role;
grant execute on function public.expire_booking_holds() to service_role;
grant execute on function public.complete_past_bookings() to service_role;
grant execute on function public.create_inquiry(text,text,text,text,text,integer,date,uuid,text,text) to service_role;

insert into public.message_templates(key,channel,label_ar,label_en,body_ar,body_en,placeholders,is_active) values
('email.booking_received_customer','email','استلام طلب الحجز للعميل','Booking request received by customer','مرحبًا {customer_name}، استلمنا طلبك {ref} لرحلة {trip_name} يوم {date}. الإجمالي {total} جنيه والعربون المقترح {deposit} جنيه.','Hello {customer_name}, we received request {ref} for {trip_name} on {date}. The total is EGP {total}, with a requested deposit of EGP {deposit}.',array['customer_name','ref','trip_name','date','total','deposit'],true),
('email.booking_new_admin','email','حجز جديد للإدارة','New booking for the team','طلب جديد {ref} للرحلة {trip_name} بتاريخ {date}، من {pickup}. العميل {customer_name}، الهاتف {phone}، البريد {email}. المسافرون: {adults} بالغ و{children} طفل و{free_children} طفل مجاني. الإجمالي {total} جنيه، المصدر {source}.','New request {ref} for {trip_name} on {date}, departing from {pickup}. Customer: {customer_name}; phone: {phone}; email: {email}. Travellers: {adults} adults, {children} children, {free_children} free children. Total: EGP {total}; source: {source}.',array['ref','trip_name','date','pickup','customer_name','phone','email','adults','children','free_children','total','source'],true),
('email.inquiry_new_admin','email','طلب تواصل جديد للإدارة','New inquiry for the team','طلب {kind} جديد من {name}، الهاتف {phone}، البريد {email}، الجهة {organization}، العدد {people}، التاريخ {date}. الرسالة: {message}','New {kind} request from {name}; phone: {phone}; email: {email}; organisation: {organization}; group size: {people}; preferred date: {date}. Message: {message}',array['kind','name','phone','email','organization','people','date','message'],true)
on conflict(key) do nothing;

do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
  perform cron.schedule('twa-booking-maintenance','0 * * * *','select public.expire_booking_holds(); select public.complete_past_bookings();');
 end if;
exception when undefined_table or undefined_function or insufficient_privilege then null; end $$;

-- ============================================================================
-- END EXACT MIGRATION: 20261023000100_booking_flow.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261024000100_admin_operations.sql
-- source sha256: ba8f6eaf14683ae9bd6959f4a993595838317e64c221edea467acc9d433a36b5
-- ============================================================================
-- Step 4 / Phase A: database contract for the Arabic admin dashboard.
-- All browser-facing admin operations are SECURITY DEFINER RPCs. Direct writes that
-- can bypass pricing, seat accounting, status transitions, or payment reconciliation
-- are deliberately removed from the authenticated table privileges below.

-- -----------------------------------------------------------------------------
-- Shared internal booking creator. Public wrappers below own the authorization.
-- -----------------------------------------------------------------------------
create or replace function public._admin_create_booking_internal(
  p_trip_id uuid, p_departure_id uuid, p_pickup_id uuid,
  p_adults integer, p_children integer, p_free_children integer, p_extra_ids uuid[],
  p_customer_name text, p_customer_phone text, p_customer_email text, p_notes text,
  p_source text, p_locale text, p_utm jsonb, p_rate_limit boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.trips%rowtype;
  d public.trip_departures%rowtype;
  pk public.trip_pickups%rowtype;
  v_seats integer;
  v_rate integer;
  v_deposit numeric;
  v_hold integer;
  v_discount numeric;
  v_subtotal numeric(10,2);
  v_disc numeric(10,2);
  v_total numeric(10,2);
  v_deposit_amount numeric(10,2);
  v_extras jsonb := '[]'::jsonb;
  v_ref text;
  v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_id uuid;
  v_i integer;
  v_cairo_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if p_adults < 0 or p_children < 0 or p_free_children < 0
     or p_adults + p_children + p_free_children < 1 then
    raise exception 'invalid_travellers';
  end if;
  if p_customer_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'invalid_phone';
  end if;
  if p_source not in ('website', 'whatsapp', 'phone', 'facebook')
     or p_locale not in ('ar', 'en') then
    raise exception 'invalid_request';
  end if;
  select * into t from public.trips where id = p_trip_id and is_active;
  if not found
     or not exists (select 1 from public.destinations where id = t.destination_id and is_active)
     or not exists (select 1 from public.trip_types where id = t.type_id and is_active) then
    raise exception 'trip_unavailable';
  end if;

  -- This row lock plus the conditional UPDATE is the seat concurrency boundary.
  select * into d
  from public.trip_departures
  where id = p_departure_id and trip_id = p_trip_id
  for update;
  if not found then
    raise exception 'departure_closed';
  end if;

  -- Expired holds are cancelled through the same trigger used by every other path.
  for v_id in
    select id
    from public.bookings
    where departure_id = d.id
      and status in ('pending', 'awaiting_payment')
      and hold_expires_at <= now()
    for update
  loop
    update public.bookings set status = 'cancelled' where id = v_id;
    insert into public.booking_events (booking_id, event_type, note)
    values (v_id, 'note', 'Automatically cancelled: booking hold expired');
  end loop;
  select * into d from public.trip_departures where id = p_departure_id;
  if d.departure_date < v_cairo_today or d.status <> 'open' then
    raise exception 'departure_closed';
  end if;

  if p_pickup_id is not null then
    select * into pk from public.trip_pickups
    where trip_id = p_trip_id and pickup_point_id = p_pickup_id;
    if not found then raise exception 'invalid_pickup'; end if;
  elsif exists (select 1 from public.trip_pickups where trip_id = p_trip_id) then
    raise exception 'invalid_pickup';
  end if;
  if exists (
    select 1
    from unnest(coalesce(p_extra_ids, '{}'::uuid[])) x(id)
    left join public.trip_extras e on e.id = x.id and e.trip_id = p_trip_id and e.is_active
    where e.id is null
  ) then
    raise exception 'invalid_extra';
  end if;

  select coalesce(value_number, 25) into v_deposit
  from public.site_settings where key = 'booking.deposit_percent';
  v_deposit := coalesce(t.deposit_percent, v_deposit, 25);
  select coalesce(value_number, 24)::integer into v_hold
  from public.site_settings where key = 'booking.seat_hold_hours';
  v_hold := coalesce(v_hold, 24);
  if p_rate_limit then
    select coalesce(value_number, 5)::integer into v_rate
    from public.site_settings where key = 'booking.max_requests_per_phone_per_day';
    v_rate := coalesce(v_rate, 5);
    if (select count(*) from public.bookings
        where customer_phone = p_customer_phone
          and (created_at at time zone 'Africa/Cairo')::date = v_cairo_today) >= v_rate then
      raise exception 'rate_limited';
    end if;
  end if;

  update public.trip_departures
  set seats_reserved = seats_reserved + p_adults + p_children + p_free_children,
      status = case
        when seats_reserved + p_adults + p_children + p_free_children = capacity then 'full'
        else status
      end
  where id = d.id
    and status = 'open'
    and seats_reserved + p_adults + p_children + p_free_children <= capacity
  returning seats_reserved into v_seats;
  if not found then raise exception 'not_enough_seats'; end if;

  v_discount := coalesce((select max(discount_percent) from public.offers
    where trip_id = t.id and is_active and starts_at <= now() and ends_at > now()), 0);
  v_subtotal := round((
    coalesce(d.price_adult_override, t.price_adult) * p_adults
    + coalesce(d.price_child_override, t.price_child) * p_children
    + coalesce(pk.extra_price, 0) * (p_adults + p_children + p_free_children)
    + coalesce((select sum(e.price * case when e.per_person
        then p_adults + p_children + p_free_children else 1 end)
      from public.trip_extras e where e.id = any(coalesce(p_extra_ids, '{}'::uuid[]))), 0)
  )::numeric, 2);
  v_disc := round(v_subtotal * v_discount / 100, 2);
  v_total := v_subtotal - v_disc;
  v_deposit_amount := round(v_total * v_deposit / 100, 2);
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'name_ar', e.name_ar, 'name_en', e.name_en,
    'price', e.price, 'per_person', e.per_person) order by e.id), '[]'::jsonb)
  into v_extras
  from public.trip_extras e where e.id = any(coalesce(p_extra_ids, '{}'::uuid[]));

  for v_i in 1..12 loop
    v_ref := 'TWA-';
    for v_rate in 1..6 loop
      v_ref := v_ref || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1);
    end loop;
    exit when not exists (select 1 from public.bookings where ref_code = v_ref);
  end loop;
  if exists (select 1 from public.bookings where ref_code = v_ref) then
    raise exception 'reference_collision';
  end if;

  insert into public.bookings (
    ref_code, trip_id, departure_id, pickup_id, adults, children, free_children,
    extras, subtotal, discount, total, deposit_amount, status, source, locale, utm,
    customer_name, customer_phone, customer_email, notes, hold_expires_at
  ) values (
    v_ref, t.id, d.id, p_pickup_id, p_adults, p_children, p_free_children,
    v_extras, v_subtotal, v_disc, v_total, v_deposit_amount, 'pending', p_source, p_locale,
    case when jsonb_typeof(p_utm) = 'object' then p_utm else '{}'::jsonb end,
    left(btrim(p_customer_name), 120), p_customer_phone,
    nullif(btrim(p_customer_email), ''), left(nullif(btrim(p_notes), ''), 2000),
    now() + make_interval(hours => v_hold)
  ) returning id into v_id;

  return jsonb_build_object(
    'id', v_id, 'ref', v_ref, 'status', 'pending', 'total', v_total,
    'deposit', v_deposit_amount, 'hold_expires_at', now() + make_interval(hours => v_hold)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Seat release/re-reservation and paid_amount reconciliation.
-- -----------------------------------------------------------------------------
create or replace function public.admin_booking_seat_accounting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seats integer;
  v_hold integer;
begin
  if old.status is distinct from new.status and new.status = 'cancelled'
     and old.status <> 'cancelled' then
    update public.trip_departures
    set seats_reserved = greatest(0, seats_reserved - old.adults - old.children - old.free_children),
        status = case when status = 'full' then 'open' else status end
    where id = old.departure_id;
  elsif old.status = 'cancelled' and new.status = 'pending' then
    update public.trip_departures
    set seats_reserved = seats_reserved + new.adults + new.children + new.free_children,
        status = case when seats_reserved + new.adults + new.children + new.free_children = capacity
                      then 'full' else status end
    where id = new.departure_id
      and status = 'open'
      and seats_reserved + new.adults + new.children + new.free_children <= capacity
    returning seats_reserved into v_seats;
    if not found then raise exception 'not_enough_seats'; end if;
    select coalesce(value_number, 24)::integer into v_hold
    from public.site_settings where key = 'booking.seat_hold_hours';
    new.hold_expires_at := now() + make_interval(hours => coalesce(v_hold, 24));
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_admin_seat_accounting on public.bookings;
create trigger bookings_admin_seat_accounting
before update of status on public.bookings
for each row execute function public.admin_booking_seat_accounting();

create or replace function public.admin_reconcile_paid_amount()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking_id uuid;
begin
  v_booking_id := case when tg_op = 'DELETE' then old.booking_id else new.booking_id end;
  update public.bookings b
  set paid_amount = coalesce((select sum(p.amount) from public.payments p
                              where p.booking_id = v_booking_id and p.status = 'confirmed'), 0)
  where b.id = v_booking_id;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists payments_reconcile_paid_amount on public.payments;
create trigger payments_reconcile_paid_amount
after insert or update or delete on public.payments
for each row execute function public.admin_reconcile_paid_amount();

create or replace function public.admin_departure_capacity_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.capacity < new.seats_reserved then
    raise exception 'capacity_below_reserved';
  end if;
  return new;
end;
$$;

drop trigger if exists trip_departures_capacity_guard on public.trip_departures;
create trigger trip_departures_capacity_guard
before insert or update on public.trip_departures
for each row execute function public.admin_departure_capacity_guard();

-- -----------------------------------------------------------------------------
-- Rebuild step-3 functions on the shared creator and trigger accounting.
-- -----------------------------------------------------------------------------
create or replace function public.create_booking(
  p_trip_id uuid, p_departure_id uuid, p_pickup_id uuid,
  p_adults integer, p_children integer, p_free_children integer, p_extra_ids uuid[],
  p_customer_name text, p_customer_phone text, p_customer_email text, p_notes text,
  p_source text, p_locale text, p_utm jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_source not in ('website', 'whatsapp') then raise exception 'invalid_request'; end if;
  return public._admin_create_booking_internal(
    p_trip_id, p_departure_id, p_pickup_id, p_adults, p_children, p_free_children,
    p_extra_ids, p_customer_name, p_customer_phone, p_customer_email, p_notes,
    p_source, p_locale, p_utm, true
  );
end;
$$;

create or replace function public.lookup_booking(p_ref text, p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bookings%rowtype;
begin
  if p_phone !~ '^01[0125][0-9]{8}$' or p_ref !~ '^TWA-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$' then return null; end if;
  select * into b from public.bookings where ref_code = p_ref and customer_phone = p_phone;
  if not found then return null; end if;
  if b.status in ('pending', 'awaiting_payment') and b.hold_expires_at <= now() then
    update public.bookings set status = 'cancelled' where id = b.id;
    insert into public.booking_events (booking_id, event_type, note)
    values (b.id, 'note', 'Automatically cancelled: booking hold expired');
    select * into b from public.bookings where id = b.id;
  end if;
  return jsonb_build_object(
    'ref', b.ref_code, 'status', b.status, 'trip_id', b.trip_id,
    'departure_id', b.departure_id, 'pickup_id', b.pickup_id,
    'adults', b.adults, 'children', b.children, 'free_children', b.free_children,
    'extras', b.extras, 'total', b.total, 'deposit', b.deposit_amount,
    'paid', b.paid_amount, 'hold_expires_at', b.hold_expires_at, 'locale', b.locale
  );
end;
$$;

create or replace function public.expire_booking_holds() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer := 0; b record;
begin
  for b in select id from public.bookings
    where status in ('pending', 'awaiting_payment') and hold_expires_at <= now()
    for update
  loop
    update public.bookings set status = 'cancelled' where id = b.id;
    insert into public.booking_events (booking_id, event_type, note)
    values (b.id, 'note', 'Automatically cancelled: booking hold expired');
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function public.complete_past_bookings() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer := 0; b record;
begin
  for b in select x.id from public.bookings x
    join public.trip_departures d on d.id = x.departure_id
    where x.status = 'confirmed'
      and coalesce(d.end_date, d.departure_date) < (now() at time zone 'Africa/Cairo')::date
    for update of x
  loop
    update public.bookings set status = 'completed' where id = b.id;
    insert into public.booking_events (booking_id, event_type, note)
    values (b.id, 'note', 'Automatically completed: trip end date passed');
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function public.create_inquiry(
  p_kind text, p_name text, p_phone text, p_email text, p_organization text,
  p_people integer, p_date date, p_trip uuid, p_message text, p_locale text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare n integer; limit_n integer; v_id uuid;
begin
  if p_kind not in ('group', 'private_yacht', 'contact') or p_locale not in ('ar', 'en')
     or p_name is null or btrim(p_name) = '' then raise exception 'invalid_request'; end if;
  if p_phone is not null and p_phone !~ '^01[0125][0-9]{8}$' then raise exception 'invalid_phone'; end if;
  select coalesce(value_number, 5)::integer into limit_n
  from public.site_settings where key = 'booking.max_requests_per_phone_per_day';
  limit_n := coalesce(limit_n, 5);
  if p_phone is not null then
    select count(*) into n from public.inquiries where phone = p_phone
      and (created_at at time zone 'Africa/Cairo')::date = (now() at time zone 'Africa/Cairo')::date;
    if n >= limit_n then raise exception 'rate_limited'; end if;
  end if;
  insert into public.inquiries(kind, name, phone, email, organization, people_count,
    preferred_date, trip_id, message, locale)
  values (p_kind, left(btrim(p_name), 120), p_phone, nullif(btrim(p_email), ''),
    left(nullif(btrim(p_organization), ''), 200), p_people, p_date, p_trip,
    left(nullif(btrim(p_message), ''), 3000), p_locale)
  returning id into v_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Admin booking operations.
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_booking_status(
  p_booking_id uuid, p_to_status text, p_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'invalid_booking'; end if;
  if not (
    (b.status = 'pending' and p_to_status in ('awaiting_payment', 'confirmed', 'cancelled'))
    or (b.status = 'awaiting_payment' and p_to_status in ('confirmed', 'cancelled', 'pending'))
    or (b.status = 'confirmed' and p_to_status in ('completed', 'cancelled'))
    or (b.status = 'cancelled' and p_to_status = 'pending')
  ) then
    raise exception 'invalid_transition';
  end if;
  update public.bookings
  set status = p_to_status,
      admin_notes = case when p_note is null then admin_notes else p_note end
  where id = p_booking_id;
  if nullif(btrim(p_note), '') is not null then
    insert into public.booking_events (booking_id, event_type, note, actor_id)
    values (p_booking_id, 'note', p_note, (select auth.uid()));
  end if;
end;
$$;

create or replace function public.admin_create_booking(
  p_trip_id uuid, p_departure_id uuid, p_pickup_id uuid,
  p_adults integer, p_children integer, p_free_children integer, p_extra_ids uuid[],
  p_customer_name text, p_customer_phone text,
  p_customer_email text default null, p_notes text default null,
  p_source text default 'phone', p_locale text default 'ar', p_utm jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_source not in ('phone', 'facebook', 'whatsapp', 'website') then raise exception 'invalid_request'; end if;
  return public._admin_create_booking_internal(
    p_trip_id, p_departure_id, p_pickup_id, p_adults, p_children, p_free_children,
    p_extra_ids, p_customer_name, p_customer_phone, p_customer_email, p_notes,
    p_source, p_locale, p_utm, false
  );
end;
$$;

create or replace function public.admin_record_payment(
  p_booking_id uuid, p_amount numeric, p_method text,
  p_status text default 'confirmed', p_provider_ref text default null,
  p_receipt_path text default null, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.bookings where id = p_booking_id) then
    raise exception 'invalid_booking';
  end if;
  if p_amount is null or p_amount <= 0 or p_method not in ('instapay', 'wallet', 'cash', 'paymob')
     or p_status not in ('pending', 'confirmed', 'failed', 'refunded') then
    raise exception 'invalid_payment';
  end if;
  if p_receipt_path is not null
     and left(p_receipt_path, length(p_booking_id::text) + 1) <> p_booking_id::text || '/' then
    raise exception 'invalid_receipt_path';
  end if;
  insert into public.payments (booking_id, amount, method, status, provider_ref,
    receipt_path, note, recorded_by)
  values (p_booking_id, p_amount, p_method, p_status, p_provider_ref,
    p_receipt_path, p_note, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Admin departure operations.
-- -----------------------------------------------------------------------------
create unique index if not exists trip_departures_trip_date_unique
  on public.trip_departures (trip_id, departure_date);

create or replace function public.admin_create_departures(
  p_trip_id uuid, p_dates date[], p_capacity integer,
  p_end_offset_days integer default null,
  p_price_adult_override numeric default null,
  p_price_child_override numeric default null
) returns table(id uuid)
language plpgsql security definer set search_path = '' as $$
declare d date; v_id uuid;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.trips t where t.id = p_trip_id) then raise exception 'invalid_trip'; end if;
  if p_capacity <= 0 or p_end_offset_days < 0 then raise exception 'invalid_request'; end if;
  for d in select distinct x from unnest(coalesce(p_dates, '{}'::date[])) x order by x loop
    insert into public.trip_departures (
      trip_id, departure_date, end_date, capacity, price_adult_override, price_child_override, status
    ) values (
      p_trip_id, d,
      case when p_end_offset_days is null then null else d + p_end_offset_days end,
      p_capacity, p_price_adult_override, p_price_child_override, 'open'
    ) on conflict (trip_id, departure_date) do nothing
    returning trip_departures.id into v_id;
    if v_id is not null then
      id := v_id;
      return next;
    end if;
  end loop;
end;
$$;

create or replace function public.admin_set_departure_status(
  p_departure_id uuid, p_status text
) returns public.trip_departures
language plpgsql security definer set search_path = '' as $$
declare d public.trip_departures%rowtype; v_active integer;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status not in ('open', 'closed', 'cancelled') then raise exception 'invalid_request'; end if;
  select * into d from public.trip_departures where id = p_departure_id for update;
  if not found then raise exception 'invalid_departure'; end if;
  if p_status = 'cancelled' then
    select count(*) into v_active from public.bookings
    where departure_id = p_departure_id and status not in ('cancelled', 'completed');
    if v_active > 0 then raise exception 'departure_has_bookings'; end if;
  end if;
  update public.trip_departures
  set status = case when p_status = 'open' and seats_reserved >= capacity then 'full' else p_status end
  where id = p_departure_id
  returning * into d;
  return d;
end;
$$;

-- -----------------------------------------------------------------------------
-- Trip duplication.
-- -----------------------------------------------------------------------------
create or replace function public.admin_duplicate_trip(p_trip_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  src public.trips%rowtype; v_slug text; v_n integer := 1; v_id uuid;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into src from public.trips where id = p_trip_id;
  if not found then raise exception 'invalid_trip'; end if;
  v_slug := src.slug || '-copy';
  while exists (select 1 from public.trips where slug = v_slug) loop
    v_n := v_n + 1; v_slug := src.slug || '-copy-' || v_n;
  end loop;
  insert into public.trips (
    slug, type_id, destination_id, title_ar, title_en, summary_ar, summary_en,
    description_ar, description_en, duration_days, duration_label_ar, duration_label_en,
    price_adult, price_child, child_free_under_age, deposit_percent,
    includes_ar, includes_en, excludes_ar, excludes_en, what_to_bring_ar, what_to_bring_en,
    cancellation_note_ar, cancellation_note_en, seo_title_ar, seo_title_en,
    seo_description_ar, seo_description_en, is_featured, is_active, is_demo
  ) values (
    v_slug, src.type_id, src.destination_id, src.title_ar || ' - نسخة',
    case when src.title_en is null then null else src.title_en || ' - Copy' end,
    src.summary_ar, src.summary_en, src.description_ar, src.description_en,
    src.duration_days, src.duration_label_ar, src.duration_label_en, src.price_adult,
    src.price_child, src.child_free_under_age, src.deposit_percent, src.includes_ar,
    src.includes_en, src.excludes_ar, src.excludes_en, src.what_to_bring_ar,
    src.what_to_bring_en, src.cancellation_note_ar, src.cancellation_note_en,
    src.seo_title_ar, src.seo_title_en, src.seo_description_ar, src.seo_description_en,
    false, false, false
  ) returning id into v_id;

  insert into public.trip_images (trip_id, url, alt_ar, alt_en, is_illustrative, credit,
    sort_order, is_cover, is_demo)
  select v_id, url, alt_ar, alt_en, is_illustrative, credit, sort_order, is_cover, false
  from public.trip_images where trip_id = p_trip_id;
  insert into public.trip_itinerary_items (trip_id, day_number, start_time, title_ar, title_en,
    description_ar, description_en, sort_order, is_demo)
  select v_id, day_number, start_time, title_ar, title_en, description_ar, description_en,
    sort_order, false from public.trip_itinerary_items where trip_id = p_trip_id;
  insert into public.trip_pickups (trip_id, pickup_point_id, departure_time, extra_price, sort_order, is_demo)
  select v_id, pickup_point_id, departure_time, extra_price, sort_order, false
  from public.trip_pickups where trip_id = p_trip_id;
  insert into public.trip_extras (trip_id, name_ar, name_en, price, per_person, sort_order, is_active, is_demo)
  select v_id, name_ar, name_en, price, per_person, sort_order, is_active, false
  from public.trip_extras where trip_id = p_trip_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Dashboard and read models.
-- -----------------------------------------------------------------------------
create or replace function public.admin_dashboard_summary() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_threshold integer;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select coalesce(value_number, 5)::integer into v_threshold
  from public.site_settings where key = 'booking.low_seats_threshold';
  v_threshold := coalesce(v_threshold, 5);
  return jsonb_build_object(
    'pending_bookings', (select count(*) from public.bookings where status = 'pending'),
    'new_inquiries', (select count(*) from public.inquiries where status = 'new'),
    'today_departures', coalesce((select jsonb_agg(x order by x.departure_date, x.trip_name)
      from (select d.id, d.trip_id, d.departure_date, d.capacity, d.seats_reserved,
        d.capacity - d.seats_reserved as seats_remaining, d.status, t.title_ar as trip_name
        from public.trip_departures d join public.trips t on t.id = d.trip_id
        where d.departure_date = v_today and d.status <> 'cancelled') x), '[]'::jsonb),
    'tomorrow_departures', coalesce((select jsonb_agg(x order by x.departure_date, x.trip_name)
      from (select d.id, d.trip_id, d.departure_date, d.capacity, d.seats_reserved,
        d.capacity - d.seats_reserved as seats_remaining, d.status, t.title_ar as trip_name
        from public.trip_departures d join public.trips t on t.id = d.trip_id
        where d.departure_date = v_today + 1 and d.status <> 'cancelled') x), '[]'::jsonb),
    'low_seat_departures', coalesce((select jsonb_agg(x order by x.departure_date, x.trip_name)
      from (select d.id, d.trip_id, d.departure_date, d.capacity, d.seats_reserved,
        d.capacity - d.seats_reserved as seats_remaining, d.status, t.title_ar as trip_name
        from public.trip_departures d join public.trips t on t.id = d.trip_id
        where d.departure_date >= v_today and d.departure_date < v_today + 14
          and d.status in ('open', 'full') and d.capacity - d.seats_reserved <= v_threshold) x), '[]'::jsonb),
    'expiring_holds', coalesce((select jsonb_agg(x order by x.hold_expires_at)
      from (select b.id, b.ref_code, b.customer_name, b.hold_expires_at,
        b.total, b.status from public.bookings b
        where b.status in ('pending', 'awaiting_payment')
          and b.hold_expires_at > now() and b.hold_expires_at <= now() + interval '6 hours') x), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_departure_manifest(p_departure_id uuid)
returns table(
  ref text, customer_name text, phone text, pickup_name text, pickup_time time,
  adults integer, children integer, free_children integer, total numeric,
  paid numeric, remaining numeric, status text, notes text
)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select b.ref_code, b.customer_name, b.customer_phone, pp.name_ar, tp.departure_time,
    b.adults, b.children, b.free_children, b.total, b.paid_amount,
    b.total - b.paid_amount, b.status, coalesce(b.admin_notes, b.notes)
  from public.bookings b
  left join public.trip_pickups tp on tp.trip_id = b.trip_id and tp.pickup_point_id = b.pickup_id
  left join public.pickup_points pp on pp.id = b.pickup_id
  where b.departure_id = p_departure_id and b.status <> 'cancelled'
  order by tp.departure_time nulls last, b.customer_name;
end;
$$;

create or replace function public.admin_report_monthly(p_from date, p_to date)
returns table(month date, bookings bigint, cancelled bigint, revenue numeric, paid numeric, remaining numeric, cancellation_rate numeric)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select date_trunc('month', (b.created_at at time zone 'Africa/Cairo'))::date,
    count(*)::bigint,
    count(*) filter (where b.status = 'cancelled')::bigint,
    coalesce(sum(b.total) filter (where b.status <> 'cancelled'), 0),
    coalesce(sum(b.paid_amount) filter (where b.status <> 'cancelled'), 0),
    coalesce(sum(b.total - b.paid_amount) filter (where b.status <> 'cancelled'), 0),
    case when count(*) = 0 then 0 else round(100.0 * count(*) filter (where b.status = 'cancelled') / count(*), 2) end
  from public.bookings b
  where (b.created_at at time zone 'Africa/Cairo')::date between p_from and p_to
  group by 1 order by 1;
end;
$$;

create or replace function public.admin_report_top_trips(p_from date, p_to date, p_limit integer default 10)
returns table(trip_id uuid, trip_name text, bookings bigint, travellers bigint, revenue numeric)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select t.id, t.title_ar, count(*)::bigint,
    coalesce(sum(b.adults + b.children + b.free_children), 0)::bigint,
    coalesce(sum(b.total) filter (where b.status <> 'cancelled'), 0)
  from public.bookings b join public.trips t on t.id = b.trip_id
  where (b.created_at at time zone 'Africa/Cairo')::date between p_from and p_to
  group by t.id, t.title_ar order by bookings desc, revenue desc limit greatest(coalesce(p_limit, 10), 0);
end;
$$;

create or replace function public.admin_report_sources(p_from date, p_to date)
returns table(source text, bookings bigint, revenue numeric, paid numeric)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select b.source, count(*)::bigint,
    coalesce(sum(b.total) filter (where b.status <> 'cancelled'), 0),
    coalesce(sum(b.paid_amount) filter (where b.status <> 'cancelled'), 0)
  from public.bookings b
  where (b.created_at at time zone 'Africa/Cairo')::date between p_from and p_to
  group by b.source order by bookings desc, source;
end;
$$;

-- -----------------------------------------------------------------------------
-- Authenticated table privileges: operational reads remain, direct sensitive writes do not.
-- -----------------------------------------------------------------------------
revoke insert, update on public.bookings from authenticated;
grant update (admin_notes) on public.bookings to authenticated;
revoke insert, update on public.payments from authenticated;
revoke update on public.trip_departures from authenticated;
-- Departure creation/status changes use the admin RPCs; allow safe schedule fields only.
grant update (trip_id, departure_date, end_date, capacity, price_adult_override,
  price_child_override, is_demo) on public.trip_departures to authenticated;
revoke insert on public.trip_departures from authenticated;
grant insert (trip_id, departure_date, end_date, capacity, price_adult_override,
  price_child_override, status, is_demo) on public.trip_departures to authenticated;

-- RPC execution: no anon/public execution; authenticated is checked inside every admin RPC.
revoke all on function public.admin_set_booking_status(uuid, text, text) from public, anon;
grant execute on function public.admin_set_booking_status(uuid, text, text) to authenticated;
revoke all on function public.admin_create_booking(uuid, uuid, uuid, integer, integer, integer, uuid[], text, text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.admin_create_booking(uuid, uuid, uuid, integer, integer, integer, uuid[], text, text, text, text, text, text, jsonb) to authenticated;
revoke all on function public.admin_record_payment(uuid, numeric, text, text, text, text, text) from public, anon;
grant execute on function public.admin_record_payment(uuid, numeric, text, text, text, text, text) to authenticated;
revoke all on function public.admin_create_departures(uuid, date[], integer, integer, numeric, numeric) from public, anon;
grant execute on function public.admin_create_departures(uuid, date[], integer, integer, numeric, numeric) to authenticated;
revoke all on function public.admin_set_departure_status(uuid, text) from public, anon;
grant execute on function public.admin_set_departure_status(uuid, text) to authenticated;
revoke all on function public.admin_duplicate_trip(uuid) from public, anon;
grant execute on function public.admin_duplicate_trip(uuid) to authenticated;
revoke all on function public.admin_dashboard_summary() from public, anon;
grant execute on function public.admin_dashboard_summary() to authenticated;
revoke all on function public.admin_departure_manifest(uuid) from public, anon;
grant execute on function public.admin_departure_manifest(uuid) to authenticated;
revoke all on function public.admin_report_monthly(date, date) from public, anon;
grant execute on function public.admin_report_monthly(date, date) to authenticated;
revoke all on function public.admin_report_top_trips(date, date, integer) from public, anon;
grant execute on function public.admin_report_top_trips(date, date, integer) to authenticated;
revoke all on function public.admin_report_sources(date, date) from public, anon;
grant execute on function public.admin_report_sources(date, date) to authenticated;

revoke all on function public._admin_create_booking_internal(uuid, uuid, uuid, integer, integer, integer, uuid[], text, text, text, text, text, text, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.admin_booking_seat_accounting() from public, anon, authenticated;
revoke all on function public.admin_reconcile_paid_amount() from public, anon, authenticated;
revoke all on function public.admin_departure_capacity_guard() from public, anon, authenticated;

-- ============================================================================
-- END EXACT MIGRATION: 20261024000100_admin_operations.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261024000300_admin_bookings.sql
-- source sha256: e2c9c6f3c114ead9cd25a7857c8a9081b077140cd2e298eb0ac859d4b204fd3c
-- ============================================================================
-- Booking module: audited payment corrections. Monetary reconciliation and audit
-- events remain owned by the existing payment triggers.
create or replace function public.admin_update_payment_status(
 p_payment_id uuid, p_status text, p_note text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
 v_payment public.payments%rowtype;
 v_booking_id uuid;
begin
 if not public.is_staff() then
  raise exception 'forbidden' using errcode = '42501';
 end if;
 if p_payment_id is null or p_status is null
    or p_status not in ('pending','confirmed','failed','refunded') then
  raise exception 'invalid_payment';
 end if;
 -- Serialize corrections on the booking before changing any payment, so the
 -- confirmed-payment aggregate cannot lose a concurrent payment update.
 select booking_id into v_booking_id from public.payments where id = p_payment_id;
 if not found then raise exception 'invalid_payment'; end if;
 perform 1 from public.bookings where id = v_booking_id for update;
 select * into v_payment from public.payments where id = p_payment_id for update;
 if not found then raise exception 'invalid_payment'; end if;
 if not (
  (v_payment.status = 'pending' and p_status in ('confirmed','failed'))
  or (v_payment.status = 'confirmed' and p_status = 'refunded')
  or (v_payment.status = 'failed' and p_status = 'pending')
 ) then
  raise exception 'invalid_transition';
 end if;
 update public.payments
 set status = p_status,
     note = coalesce(nullif(btrim(p_note),''), note)
 where id = p_payment_id;
end;
$$;
revoke all on function public.admin_update_payment_status(uuid,text,text) from public, anon;
grant execute on function public.admin_update_payment_status(uuid,text,text) to authenticated;
comment on function public.admin_update_payment_status(uuid,text,text) is
 'Staff-only payment corrections: pending to confirmed/failed, failed to pending, confirmed to refunded. Trigger-audited and reconciled.';

-- ============================================================================
-- END EXACT MIGRATION: 20261024000300_admin_bookings.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261024000600_admin_content.sql
-- source sha256: b36fe408864e23ce6a017bbd40ae02fe435b7c40fd1321e8fbea4d6139c86696
-- ============================================================================
-- Content module hardening: indexes used by owner moderation and reference checks.
-- All content writes remain owner-only through the policies in the access migration.
create index if not exists blog_posts_status_date_idx on public.blog_posts (is_published, published_at desc);
create index if not exists content_pages_public_idx on public.content_pages (is_published, page_key);
create index if not exists content_sections_media_idx on public.content_sections (media_id) where media_id is not null;
create index if not exists content_pages_og_media_idx on public.content_pages (og_media_id) where og_media_id is not null;
create index if not exists site_settings_media_idx on public.site_settings (value_media_id) where value_media_id is not null;

-- ============================================================================
-- END EXACT MIGRATION: 20261024000600_admin_content.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261024000700_admin_engagement.sql
-- source sha256: f5d8c7d7f7e499e280443e349d93d46756e01fc0bbad1633e13a4cafd95cc869
-- ============================================================================
-- Engagement module hardening: owner-only inquiry urgency in the staff dashboard.
-- Review and inquiry writes continue to use their existing staff/owner RLS policies.
create or replace function public.admin_dashboard_summary() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_threshold integer;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select coalesce(value_number, 5)::integer into v_threshold
  from public.site_settings where key = 'booking.low_seats_threshold';
  v_threshold := coalesce(v_threshold, 5);
  return jsonb_build_object(
    'pending_bookings', (select count(*) from public.bookings where status = 'pending'),
    'new_inquiries', case when public.is_owner() then (select count(*) from public.inquiries where status = 'new') else 0 end,
    'today_departures', coalesce((select jsonb_agg(x order by x.departure_date, x.trip_name) from (
      select d.id, d.trip_id, d.departure_date, d.capacity, d.seats_reserved, d.capacity - d.seats_reserved as seats_remaining, d.status, t.title_ar as trip_name
      from public.trip_departures d join public.trips t on t.id = d.trip_id
      where d.departure_date = v_today and d.status <> 'cancelled') x), '[]'::jsonb),
    'tomorrow_departures', coalesce((select jsonb_agg(x order by x.departure_date, x.trip_name) from (
      select d.id, d.trip_id, d.departure_date, d.capacity, d.seats_reserved, d.capacity - d.seats_reserved as seats_remaining, d.status, t.title_ar as trip_name
      from public.trip_departures d join public.trips t on t.id = d.trip_id
      where d.departure_date = v_today + 1 and d.status <> 'cancelled') x), '[]'::jsonb),
    'low_seat_departures', coalesce((select jsonb_agg(x order by x.departure_date, x.trip_name) from (
      select d.id, d.trip_id, d.departure_date, d.capacity, d.seats_reserved, d.capacity - d.seats_reserved as seats_remaining, d.status, t.title_ar as trip_name
      from public.trip_departures d join public.trips t on t.id = d.trip_id
      where d.departure_date >= v_today and d.departure_date < v_today + 14 and d.status in ('open', 'full') and d.capacity - d.seats_reserved <= v_threshold) x), '[]'::jsonb),
    'expiring_holds', coalesce((select jsonb_agg(x order by x.hold_expires_at) from (
      select b.id, b.ref_code, b.customer_name, b.hold_expires_at, b.total, b.status from public.bookings b
      where b.status in ('pending', 'awaiting_payment') and b.hold_expires_at > now() and b.hold_expires_at <= now() + interval '6 hours') x), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_dashboard_summary() from public, anon;
grant execute on function public.admin_dashboard_summary() to authenticated;

-- ============================================================================
-- END EXACT MIGRATION: 20261024000700_admin_engagement.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261025000100_admin_payment_receipts.sql
-- source sha256: b218aee9335988925acfaf1155cff508990863811c4b42e9b3d3cb9ea3b0420b
-- ============================================================================
-- Attach or replace a private receipt on an existing payment. The payment audit
-- trigger remains authoritative, and historical receipt objects are retained.
create or replace function public.admin_set_payment_receipt(
  p_payment_id uuid,
  p_receipt_path text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_booking_id uuid;
  v_path_pattern text;
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_payment_id is null or p_receipt_path is null then
    raise exception 'invalid_payment';
  end if;

  -- Discover the parent first, then serialize booking -> payment exactly like
  -- payment-status corrections. This avoids reversing the reconciliation lock order.
  select booking_id into v_booking_id
  from public.payments
  where id = p_payment_id;
  if not found then
    raise exception 'invalid_payment';
  end if;

  perform 1 from public.bookings where id = v_booking_id for update;
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'invalid_payment';
  end if;

  v_path_pattern := '^' || v_booking_id::text
    || '/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$';
  if p_receipt_path !~ v_path_pattern then
    raise exception 'invalid_receipt_path';
  end if;
  if not exists (
    select 1
    from storage.objects
    where bucket_id = 'payment-receipts'
      and name = p_receipt_path
  ) then
    raise exception 'receipt_object_missing';
  end if;

  -- A retry with the already-linked object is a no-op and creates no duplicate audit event.
  if v_payment.receipt_path is distinct from p_receipt_path then
    update public.payments
    set receipt_path = p_receipt_path
    where id = p_payment_id;
  end if;

  return v_booking_id;
end;
$$;

revoke all on function public.admin_set_payment_receipt(uuid,text) from public, anon;
grant execute on function public.admin_set_payment_receipt(uuid,text) to authenticated;
comment on function public.admin_set_payment_receipt(uuid,text) is
  'Staff-only attach/replace of an existing payment receipt. Updates receipt_path only; private historical objects are retained.';

-- ============================================================================
-- END EXACT MIGRATION: 20261025000100_admin_payment_receipts.sql
-- ============================================================================

-- ============================================================================
-- BEGIN EXACT MIGRATION: 20261025000200_booking_integrity.sql
-- source sha256: 8ecb38ef24b2f6991c28cf964160401b1673873de160f6c00e3490788c2ee680
-- ============================================================================
-- STEP 6 integrity fixes: strict payment-receipt association and an atomic
-- per-phone/Cairo-day booking quota. Historical migrations remain unchanged.

-- One private row serializes booking requests for one phone on one Cairo day.
-- It is internal state only: clients receive no table privileges or RLS policy.
create table public.booking_phone_daily_limits (
  customer_phone text not null
    constraint booking_phone_daily_limits_phone_format check (customer_phone ~ '^01[0125][0-9]{8}$'),
  cairo_day date not null,
  request_count integer not null
    constraint booking_phone_daily_limits_count_positive check (request_count > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (customer_phone, cairo_day)
);

comment on table public.booking_phone_daily_limits is
  'Internal serialization guard and committed booking count per phone/Cairo day; never exposed to clients.';

create trigger booking_phone_daily_limits_set_updated_at before update on public.booking_phone_daily_limits
for each row execute function public.set_updated_at();

alter table public.booking_phone_daily_limits enable row level security;
revoke all on table public.booking_phone_daily_limits from public, anon, authenticated;

-- Preserve bookings already committed on the Cairo day when this migration is applied.
insert into public.booking_phone_daily_limits (customer_phone, cairo_day, request_count)
select
  b.customer_phone,
  (b.created_at at time zone 'Africa/Cairo')::date,
  count(*)::integer
from public.bookings b
where (b.created_at at time zone 'Africa/Cairo')::date = (now() at time zone 'Africa/Cairo')::date
group by b.customer_phone, (b.created_at at time zone 'Africa/Cairo')::date;

-- Rebuild the shared creator so every booking (including an authorized manual
-- bypass) advances the guard. Only the public path enforces the configured cap.
create or replace function public._admin_create_booking_internal(
  p_trip_id uuid, p_departure_id uuid, p_pickup_id uuid,
  p_adults integer, p_children integer, p_free_children integer, p_extra_ids uuid[],
  p_customer_name text, p_customer_phone text, p_customer_email text, p_notes text,
  p_source text, p_locale text, p_utm jsonb, p_rate_limit boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.trips%rowtype;
  d public.trip_departures%rowtype;
  pk public.trip_pickups%rowtype;
  v_seats integer;
  v_rate integer;
  v_phone_day_count integer;
  v_deposit numeric;
  v_hold integer;
  v_discount numeric;
  v_subtotal numeric(10,2);
  v_disc numeric(10,2);
  v_total numeric(10,2);
  v_deposit_amount numeric(10,2);
  v_extras jsonb := '[]'::jsonb;
  v_ref text;
  v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_id uuid;
  v_i integer;
  v_j integer;
  v_cairo_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if p_adults < 0 or p_children < 0 or p_free_children < 0
     or p_adults + p_children + p_free_children < 1 then
    raise exception 'invalid_travellers';
  end if;
  if p_customer_phone is null or p_customer_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'invalid_phone';
  end if;
  if p_source not in ('website', 'whatsapp', 'phone', 'facebook')
     or p_locale not in ('ar', 'en') then
    raise exception 'invalid_request';
  end if;

  if p_rate_limit then
    select coalesce(value_number, 5)::integer into v_rate
    from public.site_settings where key = 'booking.max_requests_per_phone_per_day';
    v_rate := coalesce(v_rate, 5);
  end if;

  -- This unique-row mutation is the phone/day serialization boundary and must
  -- remain before every departure or booking row lock. The seed COUNT is used
  -- only when no guard exists yet, so bookings committed before this migration
  -- (including cancelled/manual bookings) retain their prior meaning.
  insert into public.booking_phone_daily_limits as quota (
    customer_phone, cairo_day, request_count
  ) values (
    p_customer_phone,
    v_cairo_today,
    (select count(*)::integer + 1
     from public.bookings b
     where b.customer_phone = p_customer_phone
       and (b.created_at at time zone 'Africa/Cairo')::date = v_cairo_today)
  )
  on conflict (customer_phone, cairo_day) do update
  set request_count = quota.request_count + 1,
      updated_at = now()
  returning request_count into v_phone_day_count;

  if p_rate_limit and v_phone_day_count > v_rate then
    raise exception 'rate_limited';
  end if;

  select * into t from public.trips where id = p_trip_id and is_active;
  if not found
     or not exists (select 1 from public.destinations where id = t.destination_id and is_active)
     or not exists (select 1 from public.trip_types where id = t.type_id and is_active) then
    raise exception 'trip_unavailable';
  end if;

  -- The phone/day row is already held before this seat concurrency boundary.
  select * into d
  from public.trip_departures
  where id = p_departure_id and trip_id = p_trip_id
  for update;
  if not found then
    raise exception 'departure_closed';
  end if;

  -- Expired holds are cancelled through the same trigger used by every other path.
  for v_id in
    select id
    from public.bookings
    where departure_id = d.id
      and status in ('pending', 'awaiting_payment')
      and hold_expires_at <= now()
    for update
  loop
    update public.bookings set status = 'cancelled' where id = v_id;
    insert into public.booking_events (booking_id, event_type, note)
    values (v_id, 'note', 'Automatically cancelled: booking hold expired');
  end loop;
  select * into d from public.trip_departures where id = p_departure_id;
  if d.departure_date < v_cairo_today or d.status <> 'open' then
    raise exception 'departure_closed';
  end if;

  if p_pickup_id is not null then
    select * into pk from public.trip_pickups
    where trip_id = p_trip_id and pickup_point_id = p_pickup_id;
    if not found then raise exception 'invalid_pickup'; end if;
  elsif exists (select 1 from public.trip_pickups where trip_id = p_trip_id) then
    raise exception 'invalid_pickup';
  end if;
  if exists (
    select 1
    from unnest(coalesce(p_extra_ids, '{}'::uuid[])) x(id)
    left join public.trip_extras e on e.id = x.id and e.trip_id = p_trip_id and e.is_active
    where e.id is null
  ) then
    raise exception 'invalid_extra';
  end if;

  select coalesce(value_number, 25) into v_deposit
  from public.site_settings where key = 'booking.deposit_percent';
  v_deposit := coalesce(t.deposit_percent, v_deposit, 25);
  select coalesce(value_number, 24)::integer into v_hold
  from public.site_settings where key = 'booking.seat_hold_hours';
  v_hold := coalesce(v_hold, 24);

  update public.trip_departures
  set seats_reserved = seats_reserved + p_adults + p_children + p_free_children,
      status = case
        when seats_reserved + p_adults + p_children + p_free_children = capacity then 'full'
        else status
      end
  where id = d.id
    and status = 'open'
    and seats_reserved + p_adults + p_children + p_free_children <= capacity
  returning seats_reserved into v_seats;
  if not found then raise exception 'not_enough_seats'; end if;

  v_discount := coalesce((select max(discount_percent) from public.offers
    where trip_id = t.id and is_active and starts_at <= now() and ends_at > now()), 0);
  v_subtotal := round((
    coalesce(d.price_adult_override, t.price_adult) * p_adults
    + coalesce(d.price_child_override, t.price_child) * p_children
    + coalesce(pk.extra_price, 0) * (p_adults + p_children + p_free_children)
    + coalesce((select sum(e.price * case when e.per_person
        then p_adults + p_children + p_free_children else 1 end)
      from public.trip_extras e where e.id = any(coalesce(p_extra_ids, '{}'::uuid[]))), 0)
  )::numeric, 2);
  v_disc := round(v_subtotal * v_discount / 100, 2);
  v_total := v_subtotal - v_disc;
  v_deposit_amount := round(v_total * v_deposit / 100, 2);
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'name_ar', e.name_ar, 'name_en', e.name_en,
    'price', e.price, 'per_person', e.per_person) order by e.id), '[]'::jsonb)
  into v_extras
  from public.trip_extras e where e.id = any(coalesce(p_extra_ids, '{}'::uuid[]));

  for v_i in 1..12 loop
    v_ref := 'TWA-';
    for v_j in 1..6 loop
      v_ref := v_ref || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1);
    end loop;
    exit when not exists (select 1 from public.bookings where ref_code = v_ref);
  end loop;
  if exists (select 1 from public.bookings where ref_code = v_ref) then
    raise exception 'reference_collision';
  end if;

  insert into public.bookings (
    ref_code, trip_id, departure_id, pickup_id, adults, children, free_children,
    extras, subtotal, discount, total, deposit_amount, status, source, locale, utm,
    customer_name, customer_phone, customer_email, notes, hold_expires_at
  ) values (
    v_ref, t.id, d.id, p_pickup_id, p_adults, p_children, p_free_children,
    v_extras, v_subtotal, v_disc, v_total, v_deposit_amount, 'pending', p_source, p_locale,
    case when jsonb_typeof(p_utm) = 'object' then p_utm else '{}'::jsonb end,
    left(btrim(p_customer_name), 120), p_customer_phone,
    nullif(btrim(p_customer_email), ''), left(nullif(btrim(p_notes), ''), 2000),
    now() + make_interval(hours => v_hold)
  ) returning id into v_id;

  return jsonb_build_object(
    'id', v_id, 'ref', v_ref, 'status', 'pending', 'total', v_total,
    'deposit', v_deposit_amount, 'hold_expires_at', now() + make_interval(hours => v_hold)
  );
end;
$$;

revoke all on function public._admin_create_booking_internal(uuid, uuid, uuid, integer, integer, integer, uuid[], text, text, text, text, text, text, jsonb, boolean) from public, anon, authenticated;

-- Record a payment only after locking its booking and validating any optional
-- receipt against the exact path/object contract used by the normal upload UI.
create or replace function public.admin_record_payment(
  p_booking_id uuid, p_amount numeric, p_method text,
  p_status text default 'confirmed', p_provider_ref text default null,
  p_receipt_path text default null, p_note text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_path_pattern text;
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 or p_method not in ('instapay', 'wallet', 'cash', 'paymob')
     or p_status not in ('pending', 'confirmed', 'failed', 'refunded') then
    raise exception 'invalid_payment';
  end if;

  -- Keep the accounting lock order booking -> payment. This new payment has no
  -- payment row to lock yet; reconciliation runs while this booking lock is held.
  perform 1 from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'invalid_booking';
  end if;

  if p_receipt_path is not null then
    v_path_pattern := '^' || p_booking_id::text
      || '/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$';
    if p_receipt_path !~ v_path_pattern then
      raise exception 'invalid_receipt_path';
    end if;
    if not exists (
      select 1
      from storage.objects
      where bucket_id = 'payment-receipts'
        and name = p_receipt_path
    ) then
      raise exception 'receipt_object_missing';
    end if;
  end if;

  insert into public.payments (booking_id, amount, method, status, provider_ref,
    receipt_path, note, recorded_by)
  values (p_booking_id, p_amount, p_method, p_status, p_provider_ref,
    p_receipt_path, p_note, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.admin_record_payment(uuid, numeric, text, text, text, text, text) from public, anon;
grant execute on function public.admin_record_payment(uuid, numeric, text, text, text, text, text) to authenticated;

comment on function public.admin_record_payment(uuid, numeric, text, text, text, text, text) is
  'Staff-only payment recording. Optional receipts must be existing payment-receipts objects at the strict booking/UUIDv4 path; booking is locked before payment insertion.';

-- ============================================================================
-- END EXACT MIGRATION: 20261025000200_booking_integrity.sql
-- ============================================================================


COMMIT;

-- READ-ONLY POSTFLIGHT. These queries expose schema/configuration indicators only, not PII.
SELECT
  27::integer AS expected_app_tables,
  count(*)::integer AS present_app_tables,
  count(*) FILTER (WHERE c.relrowsecurity)::integer AS rls_enabled_app_tables
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND c.relname = ANY (array['destinations', 'trip_types', 'pickup_points', 'trips', 'trip_images', 'trip_itinerary_items', 'trip_pickups', 'trip_departures', 'trip_extras', 'bookings', 'booking_events', 'payments', 'reviews', 'inquiries', 'media_assets', 'faq_categories', 'faqs', 'blog_posts', 'offers', 'site_settings', 'message_templates', 'content_pages', 'content_sections', 'content_items', 'navigation_items', 'profiles', 'booking_phone_daily_limits']::text[]);

SELECT
  32::integer AS expected_app_routine_names,
  count(DISTINCT p.proname)::integer AS present_app_routine_names,
  to_regclass('public.booking_phone_daily_limits') IS NOT NULL AS quota_guard_table_present,
  to_regprocedure('public._admin_create_booking_internal(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb,boolean)') IS NOT NULL AS latest_booking_guard_present,
  to_regprocedure('public.admin_record_payment(uuid,numeric,text,text,text,text,text)') IS NOT NULL AS latest_receipt_guard_present
FROM pg_catalog.pg_proc AS p
JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = ANY (array['set_updated_at', 'current_app_role', 'is_owner', 'is_staff', 'profiles_guard', 'audit_booking_changes', 'audit_payment_changes', 'booking_events_block_changes', 'is_public_trip', 'is_public_navigation', 'create_booking', 'lookup_booking', 'expire_booking_holds', 'complete_past_bookings', 'create_inquiry', '_admin_create_booking_internal', 'admin_booking_seat_accounting', 'admin_reconcile_paid_amount', 'admin_departure_capacity_guard', 'admin_set_booking_status', 'admin_create_booking', 'admin_record_payment', 'admin_create_departures', 'admin_set_departure_status', 'admin_duplicate_trip', 'admin_dashboard_summary', 'admin_departure_manifest', 'admin_report_monthly', 'admin_report_top_trips', 'admin_report_sources', 'admin_update_payment_status', 'admin_set_payment_receipt']::text[]);

SELECT grantee, privilege_type, count(*)::integer AS grant_count
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated', 'service_role')
GROUP BY grantee, privilege_type
ORDER BY grantee, privilege_type;

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('public-media', 'payment-receipts')
ORDER BY id;

SELECT
  (SELECT count(*) FROM public.trips) AS trips_rows,
  (SELECT count(*) FROM public.profiles) AS profiles_rows,
  (SELECT count(*) FROM public.bookings) AS bookings_rows,
  (SELECT count(*) FROM public.payments) AS payments_rows,
  (SELECT count(*) FROM public.booking_phone_daily_limits) AS quota_rows;

-- Mandatory separate live checks remain: Dashboard project identity, Supabase plan, Auth/JWT,
-- Storage gateway and signed URLs, effective privileges through Supabase APIs, pg_cron job and
-- executions, backups/restore, and production content. This schema handoff is not a GO decision.
