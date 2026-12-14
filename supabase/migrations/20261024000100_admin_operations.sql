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
