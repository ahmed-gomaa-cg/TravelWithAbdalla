-- Step 4 admin SQL contract tests. Every change is rolled back.
\set ON_ERROR_STOP on
begin;
\ir _helpers.sql
\ir _fixtures.sql

-- Add child rows so duplicate-trip coverage verifies every copied relation.
insert into public.trip_itinerary_items (id, trip_id, day_number, start_time, title_ar)
values ('ff000016-0000-4000-8000-000000000001', 'ff000004-0000-4000-8000-000000000001', 1, '08:00', 'tap itinerary');
insert into public.trip_extras (id, trip_id, name_ar, price, per_person, is_active)
values ('ff000009-0000-4000-8000-000000000002', 'ff000004-0000-4000-8000-000000000001', 'tap extra', 10, false, true);
update public.trip_pickups set departure_time = '07:00'
where id = 'ff000006-0000-4000-8000-000000000001';
insert into public.trip_departures (id, trip_id, departure_date, capacity, status) values
  ('ff000007-0000-4000-8000-000000000101'::uuid, 'ff000004-0000-4000-8000-000000000001'::uuid, '2099-01-01'::date, 2, 'open'),
  ('ff000007-0000-4000-8000-000000000102'::uuid, 'ff000004-0000-4000-8000-000000000001'::uuid, '2099-01-02'::date, 2, 'open'),
  ('ff000007-0000-4000-8000-000000000103'::uuid, 'ff000004-0000-4000-8000-000000000001'::uuid, '2099-01-03'::date, 2, 'open');

create temporary table tap_recurring_dates as
with bounds as (
  select greatest(
    (now() at time zone 'Africa/Cairo')::date + 30,
    coalesce(max(d.departure_date) + 1, (now() at time zone 'Africa/Cairo')::date + 30)
  ) as first_date
  from public.trip_departures d
  where d.trip_id = 'ff000004-0000-4000-8000-000000000001'::uuid
)
select first_date, first_date + 1 as second_date from bounds;
grant select on tap_recurring_dates to authenticated;

update public.profiles set role = 'staff'
where id = '00000000-0000-4000-8000-0000000000a2'::uuid;
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;

-- Recurring departures return only newly-created ids and deduplicate existing dates.
create temporary table tap_returned_departures as
select * from public.admin_create_departures(
  'ff000004-0000-4000-8000-000000000001'::uuid,
  (select array[first_date, second_date, first_date] from tap_recurring_dates),
  2, 2, null::numeric, null::numeric
);
select tap.rows($$select id from tap_returned_departures$$, 2, 'recurring departures deduplicate dates and return created ids');
create temporary table tap_new_departures as
select d.id from public.trip_departures d
join tap_recurring_dates r on d.departure_date in (r.first_date, r.second_date)
where d.trip_id = 'ff000004-0000-4000-8000-000000000001'::uuid;
select tap.rows($$select id from tap_new_departures$$, 2, 'recurring departures persisted the expected future dates');
create temporary table tap_existing_departures as
select * from public.admin_create_departures(
  'ff000004-0000-4000-8000-000000000001'::uuid,
  (select array[first_date] from tap_recurring_dates), 2, null::integer, null::numeric, null::numeric
);
select tap.rows($$select id from tap_existing_departures$$, 0, 'recurring departure call skips an existing trip/date pair');
select tap.ok((select exists(select 1 from public.trip_departures d where d.id = (select n.id from tap_new_departures n order by n.id limit 1) and d.status = 'open' and d.departure_date >= current_date)), 'recurring RPC returns an open future departure id');

-- Same server-side pricing inputs through the manual admin path and step-3 path.
create temporary table tap_manual_result(result jsonb);
insert into tap_manual_result
select public.admin_create_booking(
  'ff000004-0000-4000-8000-000000000001'::uuid,
  'ff000007-0000-4000-8000-000000000101'::uuid,
  'ff000003-0000-4000-8000-000000000001'::uuid,
  2, 0, 0, '{}'::uuid[], 'Manual Customer', '01012345679',
  null::text, null::text, 'phone'::text, 'ar'::text, '{}'::jsonb
);
reset role;
create temporary table tap_service_result(result jsonb);
insert into tap_service_result
select public.create_booking(
  'ff000004-0000-4000-8000-000000000001'::uuid,
  'ff000007-0000-4000-8000-000000000102'::uuid,
  'ff000003-0000-4000-8000-000000000001'::uuid,
  2, 0, 0, '{}'::uuid[], 'Website Customer', '01012345680',
  null::text, null::text, 'website'::text, 'ar'::text, '{}'::jsonb
);
grant select on tap_service_result to authenticated;
select tap.ok(
  (select result->>'total' from tap_manual_result) = (select result->>'total' from tap_service_result)
  and (select result->>'deposit' from tap_manual_result) = (select result->>'deposit' from tap_service_result),
  'manual booking uses the exact create_booking server pricing'
);
select tap.rows($$select 1 from public.bookings where source = 'phone' and customer_phone = '01012345679'$$, 1, 'manual phone booking persisted');
select tap.rows($$select 1 from public.booking_events where booking_id = (select (result->>'id')::uuid from tap_manual_result) and event_type = 'booking_created'$$, 1, 'manual booking creation is audited');
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;

-- Full -> open on cancellation, open -> full on reinstatement, and seat refusal.
select tap.rows($$select 1 from public.trip_departures where id = 'ff000007-0000-4000-8000-000000000101'::uuid and seats_reserved = 2 and status = 'full'$$, 1, 'manual booking fills its departure');
select public.admin_set_booking_status((select (result->>'id')::uuid from tap_manual_result), 'cancelled'::text, 'cancelled for test'::text);
select tap.rows($$select 1 from public.trip_departures where id = 'ff000007-0000-4000-8000-000000000101'::uuid and seats_reserved = 0 and status = 'open'$$, 1, 'cancellation releases seats and reopens a full departure');
select public.admin_set_booking_status((select (result->>'id')::uuid from tap_manual_result), 'pending'::text, 'reinstate for test'::text);
select tap.rows($$select 1 from public.trip_departures where id = 'ff000007-0000-4000-8000-000000000101'::uuid and seats_reserved = 2 and status = 'full'$$, 1, 'reinstate reserves seats and restores full status');
select public.admin_set_booking_status((select (result->>'id')::uuid from tap_manual_result), 'cancelled'::text, null::text);
create temporary table tap_blocker_result(result jsonb);
insert into tap_blocker_result
select public.admin_create_booking(
  'ff000004-0000-4000-8000-000000000001'::uuid,
  'ff000007-0000-4000-8000-000000000101'::uuid,
  'ff000003-0000-4000-8000-000000000001'::uuid,
  2, 0, 0, '{}'::uuid[], 'Blocking Customer', '01012345681',
  null::text, null::text, 'facebook'::text, 'ar'::text, '{}'::jsonb
);
select tap.throws($$select public.admin_set_booking_status((select (result->>'id')::uuid from tap_manual_result), 'pending'::text, null::text)$$, 'P0001', 'reinstate refuses when seats are no longer available');
select public.admin_set_booking_status((select (result->>'id')::uuid from tap_blocker_result), 'cancelled'::text, null::text);

-- Transition map and final-state refusal.
select public.admin_set_booking_status((select (result->>'id')::uuid from tap_service_result), 'awaiting_payment'::text, 'awaiting'::text);
select public.admin_set_booking_status((select (result->>'id')::uuid from tap_service_result), 'pending'::text, null::text);
select public.admin_set_booking_status((select (result->>'id')::uuid from tap_service_result), 'confirmed'::text, null::text);
select public.admin_set_booking_status((select (result->>'id')::uuid from tap_service_result), 'completed'::text, 'complete'::text);
select tap.throws($$select public.admin_set_booking_status((select (result->>'id')::uuid from tap_service_result), 'cancelled'::text, null::text)$$, 'P0001', 'completed booking is final');
select tap.throws($$select public.admin_set_booking_status((select (result->>'id')::uuid from tap_manual_result), 'completed'::text, null::text)$$, 'P0001', 'cancelled booking rejects an invalid transition');
select tap.rows($$select 1 from public.booking_events where booking_id = (select (result->>'id')::uuid from tap_service_result) and event_type = 'note' and note = 'awaiting' and actor_id = '00000000-0000-4000-8000-0000000000a2'$$, 1, 'status note event records the staff actor');
select tap.rows($$select 1 from public.booking_events where booking_id = (select (result->>'id')::uuid from tap_service_result) and event_type = 'status_change' and to_status = 'completed' and actor_id = '00000000-0000-4000-8000-0000000000a2'$$, 1, 'status changes record the staff actor');

-- Authenticated direct-write lock: only admin_notes is writable on bookings; seats are never writable.
select tap.throws($$update public.bookings set total = 1 where id = (select (result->>'id')::uuid from tap_manual_result)$$, '42501', 'staff cannot update booking price directly');
select tap.throws($$update public.bookings set adults = 1 where id = (select (result->>'id')::uuid from tap_manual_result)$$, '42501', 'staff cannot update traveller counts directly');
select tap.throws($$update public.bookings set departure_id = 'ff000007-0000-4000-8000-000000000101'::uuid where id = (select (result->>'id')::uuid from tap_manual_result)$$, '42501', 'staff cannot update booking departure directly');
select tap.throws($$update public.bookings set status = 'pending' where id = (select (result->>'id')::uuid from tap_manual_result)$$, '42501', 'staff cannot update booking status directly');
select tap.throws($$update public.trip_departures set seats_reserved = 1 where id = 'ff000007-0000-4000-8000-000000000101'::uuid$$, '42501', 'staff cannot update reserved seats directly');
select tap.affected($$update public.bookings set admin_notes = 'internal note' where id = (select (result->>'id')::uuid from tap_manual_result)$$, 1, 'staff can update booking admin_notes');

-- Payment RPC, real private receipt object, reconciliation on insert/update/delete, and audit actor.
reset role;
insert into storage.objects (id, bucket_id, name)
select
  'ee000006-0000-4000-8000-000000000001'::uuid,
  'payment-receipts',
  (result->>'id') || '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png'
from tap_service_result;
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select tap.throws($$select public.admin_record_payment((select (result->>'id')::uuid from tap_service_result), 10::numeric, 'cash'::text, 'confirmed'::text, null::text, 'wrong/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png'::text, null::text)$$, 'P0001', 'receipt path must belong to the booking');
select public.admin_record_payment((select (result->>'id')::uuid from tap_service_result), 50::numeric, 'wallet'::text, 'confirmed'::text, 'staff-ref'::text, ((select (result->>'id')::text from tap_service_result) || '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png')::text, 'deposit'::text);
select tap.rows($$select 1 from public.payments p join storage.objects o on o.bucket_id = 'payment-receipts' and o.name = p.receipt_path where p.booking_id = (select (result->>'id')::uuid from tap_service_result) and p.receipt_path = ((select (result->>'id')::text from tap_service_result) || '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png')$$, 1, 'payment references the existing private receipt object');
select tap.rows($$select 1 from public.bookings where id = (select (result->>'id')::uuid from tap_service_result) and paid_amount = 50$$, 1, 'confirmed payment updates paid_amount');
select tap.rows($$select 1 from public.booking_events where booking_id = (select (result->>'id')::uuid from tap_service_result) and event_type = 'payment_recorded' and actor_id = '00000000-0000-4000-8000-0000000000a2'$$, 1, 'payment event records the staff actor');
reset role;
insert into public.payments (id, booking_id, amount, method, status)
values ('ff000009-0000-4000-8000-000000000003'::uuid, (select (result->>'id')::uuid from tap_service_result), 20, 'cash', 'pending');
select tap.rows($$select 1 from public.bookings where id = (select (result->>'id')::uuid from tap_service_result) and paid_amount = 50$$, 1, 'pending payment is excluded from paid_amount');
update public.payments set status = 'confirmed' where id = 'ff000009-0000-4000-8000-000000000003'::uuid;
select tap.rows($$select 1 from public.bookings where id = (select (result->>'id')::uuid from tap_service_result) and paid_amount = 70$$, 1, 'payment update recomputes paid_amount');
delete from public.payments where id = 'ff000009-0000-4000-8000-000000000003'::uuid;
select tap.rows($$select 1 from public.bookings where id = (select (result->>'id')::uuid from tap_service_result) and paid_amount = 50$$, 1, 'payment delete recomputes paid_amount');

-- Departure cancellation guard and capacity guard.
set local role authenticated;
create temporary table tap_guard_result(result jsonb);
insert into tap_guard_result
select public.admin_create_booking(
  'ff000004-0000-4000-8000-000000000001'::uuid,
  'ff000007-0000-4000-8000-000000000103'::uuid,
  'ff000003-0000-4000-8000-000000000001'::uuid,
  1, 0, 0, '{}'::uuid[], 'Guard Customer', '01012345682',
  null::text, null::text, 'phone'::text, 'ar'::text, '{}'::jsonb
);
select tap.throws($$select public.admin_set_departure_status('ff000007-0000-4000-8000-000000000103'::uuid, 'cancelled'::text)$$, 'P0001', 'departure with active bookings cannot be cancelled');
select public.admin_set_booking_status((select (result->>'id')::uuid from tap_guard_result), 'cancelled'::text, null::text);
select public.admin_set_departure_status('ff000007-0000-4000-8000-000000000103'::uuid, 'cancelled'::text);
select tap.rows($$select 1 from public.trip_departures where id = 'ff000007-0000-4000-8000-000000000103'::uuid and status = 'cancelled'$$, 1, 'empty departure can be cancelled');
select public.admin_set_departure_status('ff000007-0000-4000-8000-000000000103'::uuid, 'open'::text);
select tap.rows($$select 1 from public.trip_departures where id = 'ff000007-0000-4000-8000-000000000103'::uuid and status = 'open'$$, 1, 'reopening computes open status');
select tap.throws($$update public.trip_departures set capacity = 0 where id = 'ff000007-0000-4000-8000-000000000101'::uuid$$, '23514', 'departure capacity remains positive');
select tap.throws($$update public.trip_departures set capacity = 1 where id = 'ff000007-0000-4000-8000-000000000102'::uuid$$, 'P0001', 'capacity cannot fall below reserved seats');

-- Duplicate trip copies images, itinerary, pickups and extras into an inactive copy.
select (public.admin_duplicate_trip('ff000004-0000-4000-8000-000000000001'::uuid)) into temporary table tap_duplicate_result;
select tap.rows($$select 1 from public.trips t join tap_duplicate_result d on t.id = d.admin_duplicate_trip where t.is_active = false and t.slug = 'tap-active-trip-copy' and t.title_ar like '%نسخة'$$, 1, 'duplicate trip is inactive with copy-suffixed title and slug');
select tap.rows($$select 1 from public.trip_images i join tap_duplicate_result d on i.trip_id = d.admin_duplicate_trip$$, 1, 'duplicate copies images');
select tap.rows($$select 1 from public.trip_itinerary_items i join tap_duplicate_result d on i.trip_id = d.admin_duplicate_trip$$, 1, 'duplicate copies itinerary');
select tap.rows($$select 1 from public.trip_pickups p join tap_duplicate_result d on p.trip_id = d.admin_duplicate_trip$$, 1, 'duplicate copies pickups');
select tap.rows($$select 1 from public.trip_extras e join tap_duplicate_result d on e.trip_id = d.admin_duplicate_trip$$, 1, 'duplicate copies extras');

-- Dashboard and manifest return stable shapes and exclude cancelled manifest rows.
create temporary table tap_dashboard(result jsonb);
insert into tap_dashboard select public.admin_dashboard_summary();
select tap.ok((select jsonb_typeof(result->'today_departures') = 'array' and jsonb_typeof(result->'tomorrow_departures') = 'array' and jsonb_typeof(result->'low_seat_departures') = 'array' and jsonb_typeof(result->'expiring_holds') = 'array' from tap_dashboard), 'dashboard summary returns all departure and hold arrays');
select tap.ok((select result ? 'pending_bookings' and result ? 'new_inquiries' from tap_dashboard), 'dashboard summary returns booking and inquiry counters');
select tap.rows($$select ref, customer_name, phone, pickup_name, pickup_time, adults, children, free_children, total, paid, remaining, status, notes from public.admin_departure_manifest('ff000007-0000-4000-8000-000000000102'::uuid)$$, 1, 'departure manifest returns the contracted row shape');
select tap.rows($$select 1 from public.admin_departure_manifest('ff000007-0000-4000-8000-000000000101'::uuid) where status = 'cancelled'$$, 0, 'departure manifest excludes cancelled bookings');

-- Owner-only reports and owner inquiry update; staff can moderate and add reviews.
select tap.throws($$select * from public.admin_report_monthly(current_date - 1, current_date + 60)$$, '42501', 'staff cannot read monthly reports');
select tap.throws($$select * from public.admin_report_top_trips(current_date - 1, current_date + 60, 5)$$, '42501', 'staff cannot read top-trip reports');
select tap.throws($$select * from public.admin_report_sources(current_date - 1, current_date + 60)$$, '42501', 'staff cannot read source reports');
select tap.affected($$update public.reviews set is_approved = false where id = 'ff00000a-0000-4000-8000-000000000001'::uuid$$, 1, 'staff can hide reviews');
select tap.affected($$insert into public.reviews (trip_id, name, rating, comment_source_locale, comment_ar, source, is_approved) values ('ff000004-0000-4000-8000-000000000001'::uuid, 'tap added', 5, 'ar', 'tap added review', 'manual', true)$$, 1, 'staff can add reviews');
reset role;
select tap.set_claims('00000000-0000-4000-8000-0000000000a1');
set local role authenticated;
select tap.affected($$update public.inquiries set status = 'contacted' where id = 'ff00000b-0000-4000-8000-000000000001'::uuid$$, 1, 'owner can update inquiry status');
select tap.rows($$select * from public.admin_report_monthly(current_date - 1, current_date + 60)$$, 1, 'owner can read monthly report');
select tap.rows($$select * from public.admin_report_top_trips(current_date - 1, current_date + 60, 5)$$, 1, 'owner can read top-trip report');
select tap.rows($$select * from public.admin_report_sources(current_date - 1, current_date + 60)$$, 3, 'owner can read source report');

-- Profile-less user and anon cannot execute or use any admin operation.
reset role;
select tap.set_claims('00000000-0000-4000-8000-0000000000a3');
set local role authenticated;
select tap.throws($$select public.admin_dashboard_summary()$$, '42501', 'profile-less authenticated user cannot read dashboard');
select tap.throws($$select public.admin_set_booking_status('ff000008-0000-4000-8000-000000000001'::uuid, 'cancelled'::text, null::text)$$, '42501', 'profile-less user cannot change booking status');
select tap.throws($$select public.admin_record_payment('ff000008-0000-4000-8000-000000000001'::uuid, 1::numeric, 'cash'::text)$$, '42501', 'profile-less user cannot record payments');
select tap.throws($$select * from public.admin_create_departures('ff000004-0000-4000-8000-000000000001'::uuid, array[current_date + 90]::date[], 2)$$, '42501', 'profile-less user cannot create departures');
select tap.throws($$select public.admin_duplicate_trip('ff000004-0000-4000-8000-000000000001'::uuid)$$, '42501', 'profile-less user cannot duplicate trips');
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select tap.throws($$select public.admin_dashboard_summary()$$, '42501', 'anon cannot execute dashboard RPC');
select tap.throws($$select public.admin_set_booking_status('ff000008-0000-4000-8000-000000000001'::uuid, 'cancelled'::text, null::text)$$, '42501', 'anon cannot execute booking RPC');
select tap.throws($$select public.admin_record_payment('ff000008-0000-4000-8000-000000000001'::uuid, 1::numeric, 'cash'::text)$$, '42501', 'anon cannot execute payment RPC');
select tap.throws($$select * from public.admin_report_sources(current_date - 1, current_date + 60)$$, '42501', 'anon cannot execute owner report RPC');
reset role;
rollback;
