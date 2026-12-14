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
