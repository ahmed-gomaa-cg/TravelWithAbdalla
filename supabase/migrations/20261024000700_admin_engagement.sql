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
