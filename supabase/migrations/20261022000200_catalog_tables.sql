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
