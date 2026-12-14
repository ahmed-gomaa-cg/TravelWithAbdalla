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
