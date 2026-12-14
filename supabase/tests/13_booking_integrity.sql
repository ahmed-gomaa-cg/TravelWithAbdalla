-- STEP 6 booking-integrity regressions. Sequential PGlite coverage is not a
-- substitute for the documented two-session PostgreSQL concurrency check.
\set ON_ERROR_STOP on
begin;
\ir _helpers.sql
\ir _fixtures.sql

-- -----------------------------------------------------------------------------
-- Payment receipt integrity and role guards.
-- -----------------------------------------------------------------------------
insert into storage.objects (id, bucket_id, name) values
  ('ee000013-0000-4000-8000-000000000001', 'payment-receipts', 'ff000008-0000-4000-8000-000000000001/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf'),
  ('ee000013-0000-4000-8000-000000000002', 'payment-receipts', 'ff000008-0000-4000-8000-000000000099/cccccccc-cccc-4ccc-accc-cccccccccccc.webp'),
  ('ee000013-0000-4000-8000-000000000003', 'public-media', 'ff000008-0000-4000-8000-000000000001/dddddddd-dddd-4ddd-8ddd-dddddddddddd.png');

select tap.ok(
  not has_function_privilege('anon', 'public.admin_record_payment(uuid,numeric,text,text,text,text,text)', 'execute'),
  'anon has no execute privilege on payment recording'
);
select tap.ok(
  has_function_privilege('authenticated', 'public.admin_record_payment(uuid,numeric,text,text,text,text,text)', 'execute'),
  'authenticated role reaches the RPC whose body enforces active staff membership'
);

-- Owner remains authorized, and a cash/manual payment may omit a receipt.
select tap.set_claims('00000000-0000-4000-8000-0000000000a1');
set local role authenticated;
select public.admin_record_payment(
  'ff000008-0000-4000-8000-000000000001', 10, 'cash', 'confirmed', null, null, 'owner cash payment'
);
select tap.rows($$select 1 from public.payments where booking_id='ff000008-0000-4000-8000-000000000001' and amount=10 and receipt_path is null and recorded_by='00000000-0000-4000-8000-0000000000a1'$$, 1, 'owner can record an optional-null cash receipt');
reset role;

-- Inactive staff and anon remain blocked.
update public.profiles set is_active = false where id = '00000000-0000-4000-8000-0000000000a2';
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select tap.throws($$select public.admin_record_payment('ff000008-0000-4000-8000-000000000001', 5, 'cash')$$, '42501', 'inactive staff cannot record a payment');
reset role;
update public.profiles set is_active = true where id = '00000000-0000-4000-8000-0000000000a2';
set local role anon;
select tap.throws($$select public.admin_record_payment('ff000008-0000-4000-8000-000000000001', 5, 'cash')$$, '42501', 'anon cannot execute payment recording');
reset role;

select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select tap.throws($$select public.admin_record_payment('ff000008-0000-4000-8000-000000000001', 5, 'wallet', 'confirmed', null, 'ff000008-0000-4000-8000-000000000001/receipt.png', null)$$, 'P0001', 'valid booking prefix with malformed filename is refused');
select tap.throws($$select public.admin_record_payment('ff000008-0000-4000-8000-000000000001', 5, 'wallet', 'confirmed', null, 'ff000008-0000-4000-8000-000000000099/cccccccc-cccc-4ccc-accc-cccccccccccc.webp', null)$$, 'P0001', 'valid receipt belonging to another booking is refused');
select tap.throws($$select public.admin_record_payment('ff000008-0000-4000-8000-000000000001', 5, 'wallet', 'confirmed', null, 'ff000008-0000-4000-8000-000000000001/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.pdf', null)$$, 'P0001', 'valid receipt path with no object is refused');
select tap.throws($$select public.admin_record_payment('ff000008-0000-4000-8000-000000000001', 5, 'wallet', 'confirmed', null, 'ff000008-0000-4000-8000-000000000001/dddddddd-dddd-4ddd-8ddd-dddddddddddd.png', null)$$, 'P0001', 'same path in the wrong bucket is refused');
select tap.rows($$select 1 from public.bookings where id='ff000008-0000-4000-8000-000000000001' and paid_amount=60$$, 1, 'failed receipt attempts do not alter paid_amount');
select tap.rows($$select 1 where (select count(*) from public.payments where booking_id='ff000008-0000-4000-8000-000000000001')=2 and (select count(*) from public.booking_events where booking_id='ff000008-0000-4000-8000-000000000001' and event_type='payment_recorded')=2$$, 1, 'failed receipt attempts create neither payments nor audit events');

select public.admin_record_payment(
  'ff000008-0000-4000-8000-000000000001', 25, 'wallet', 'confirmed', 'valid-receipt',
  'ff000008-0000-4000-8000-000000000001/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf', 'staff receipt payment'
);
select tap.rows($$select 1 from public.payments p join storage.objects o on o.bucket_id='payment-receipts' and o.name=p.receipt_path where p.booking_id='ff000008-0000-4000-8000-000000000001' and p.amount=25 and p.recorded_by='00000000-0000-4000-8000-0000000000a2'$$, 1, 'staff can record a payment with an existing matching private object');
select tap.rows($$select 1 from public.bookings where id='ff000008-0000-4000-8000-000000000001' and paid_amount=85$$, 1, 'valid receipt payment reconciles paid_amount transactionally');
select tap.rows($$select 1 where (select count(*) from public.booking_events where booking_id='ff000008-0000-4000-8000-000000000001' and event_type='payment_recorded')=3$$, 1, 'valid receipt payment emits exactly one audit event');
reset role;

-- -----------------------------------------------------------------------------
-- Atomic phone/Cairo-day quota semantics across different departures.
-- -----------------------------------------------------------------------------
insert into public.trip_departures (id, trip_id, departure_date, capacity, status) values
  ('ff000007-0000-4000-8000-000000000201', 'ff000004-0000-4000-8000-000000000001', current_date + 50, 20, 'open'),
  ('ff000007-0000-4000-8000-000000000202', 'ff000004-0000-4000-8000-000000000001', current_date + 51, 20, 'open'),
  ('ff000007-0000-4000-8000-000000000203', 'ff000004-0000-4000-8000-000000000001', current_date + 52, 20, 'open'),
  ('ff000007-0000-4000-8000-000000000204', 'ff000004-0000-4000-8000-000000000001', current_date + 53, 20, 'closed');

-- One historical row is outside today's Cairo boundary; today's cancelled row counts.
insert into public.bookings (
  id, ref_code, trip_id, departure_id, pickup_id, adults, children,
  subtotal, discount, total, deposit_amount, status, source, locale,
  customer_name, customer_phone, created_at
) values
  ('ff000008-0000-4000-8000-000000000201', 'TWA-A2A2A2', 'ff000004-0000-4000-8000-000000000001',
   'ff000007-0000-4000-8000-000000000201', 'ff000003-0000-4000-8000-000000000001', 1, 0,
   100, 0, 100, 25, 'cancelled', 'website', 'ar', 'Historical phone row', '01511111111',
   ((((now() at time zone 'Africa/Cairo')::date - 1)::timestamp at time zone 'Africa/Cairo') + interval '12 hours')),
  ('ff000008-0000-4000-8000-000000000202', 'TWA-B3B3B3', 'ff000004-0000-4000-8000-000000000001',
   'ff000007-0000-4000-8000-000000000202', 'ff000003-0000-4000-8000-000000000001', 1, 0,
   100, 0, 100, 25, 'cancelled', 'website', 'ar', 'Cancelled today row', '01511111111',
   ((((now() at time zone 'Africa/Cairo')::date)::timestamp at time zone 'Africa/Cairo') + interval '12 hours'));

update public.site_settings set value_number = 2 where key = 'booking.max_requests_per_phone_per_day';
select public.create_booking(
  'ff000004-0000-4000-8000-000000000001', 'ff000007-0000-4000-8000-000000000201',
  'ff000003-0000-4000-8000-000000000001', 1, 0, 0, '{}', 'Quota A', '01511111111',
  null, null, 'website', 'ar', '{}'
);
select tap.throws($$select public.create_booking('ff000004-0000-4000-8000-000000000001','ff000007-0000-4000-8000-000000000202','ff000003-0000-4000-8000-000000000001',1,0,0,'{}','Quota A','01511111111',null,null,'website','ar','{}')$$, 'P0001', 'same phone is limited across different departures');
select tap.rows($$select 1 where (select count(*) from public.bookings where customer_phone='01511111111' and (created_at at time zone 'Africa/Cairo')::date=(now() at time zone 'Africa/Cairo')::date)=2$$, 1, 'cancelled existing booking counts while historical booking does not');
select tap.rows($$select 1 from public.booking_phone_daily_limits where customer_phone='01511111111' and cairo_day=(now() at time zone 'Africa/Cairo')::date and request_count=2$$, 1, 'rejected attempt rolls its guard increment back at the configured threshold');

select public.create_booking(
  'ff000004-0000-4000-8000-000000000001', 'ff000007-0000-4000-8000-000000000202',
  'ff000003-0000-4000-8000-000000000001', 1, 0, 0, '{}', 'Quota B', '01522222222',
  null, null, 'website', 'ar', '{}'
);
select tap.rows($$select 1 from public.booking_phone_daily_limits where customer_phone='01522222222' and request_count=1$$, 1, 'different phones use independent quota rows');

-- A failure after quota acquisition must not consume quota or reserve a seat.
update public.site_settings set value_number = 1 where key = 'booking.max_requests_per_phone_per_day';
select tap.throws($$select public.create_booking('ff000004-0000-4000-8000-000000000001','ff000007-0000-4000-8000-000000000204','ff000003-0000-4000-8000-000000000001',1,0,0,'{}','Rollback quota','01533333333',null,null,'website','ar','{}')$$, 'P0001', 'closed-departure failure rolls back quota acquisition');
select public.create_booking(
  'ff000004-0000-4000-8000-000000000001', 'ff000007-0000-4000-8000-000000000203',
  'ff000003-0000-4000-8000-000000000001', 1, 0, 0, '{}', 'Rollback quota', '01533333333',
  null, null, 'website', 'ar', '{}'
);
select tap.rows($$select 1 from public.booking_phone_daily_limits where customer_phone='01533333333' and request_count=1$$, 1, 'successful retry consumes exactly one quota unit');
select tap.rows($$select 1 from public.trip_departures where id='ff000007-0000-4000-8000-000000000204' and seats_reserved=0$$, 1, 'failed transaction does not reserve seats');

-- Manual staff booking bypasses enforcement but still contributes to the count.
select public.create_booking(
  'ff000004-0000-4000-8000-000000000001', 'ff000007-0000-4000-8000-000000000201',
  'ff000003-0000-4000-8000-000000000001', 1, 0, 0, '{}', 'Manual bypass', '01544444444',
  null, null, 'website', 'ar', '{}'
);
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select public.admin_create_booking(
  'ff000004-0000-4000-8000-000000000001', 'ff000007-0000-4000-8000-000000000202',
  'ff000003-0000-4000-8000-000000000001', 1, 0, 0, '{}', 'Manual bypass', '01544444444',
  null, null, 'phone', 'ar', '{}'
);
reset role;
select tap.throws($$select public.create_booking('ff000004-0000-4000-8000-000000000001','ff000007-0000-4000-8000-000000000203','ff000003-0000-4000-8000-000000000001',1,0,0,'{}','Manual bypass','01544444444',null,null,'website','ar','{}')$$, 'P0001', 'manual bypass remains allowed but counts against later public requests');
select tap.rows($$select 1 from public.booking_phone_daily_limits where customer_phone='01544444444' and request_count=2$$, 1, 'manual bypass increments the committed phone/day count');
select tap.rows($$select 1 where (select count(*) from public.bookings where customer_phone='01544444444')=2$$, 1, 'rejected request creates no duplicate booking after manual bypass');

-- The guard table and internal helper are not client interfaces.
select tap.ok(not has_table_privilege('anon', 'public.booking_phone_daily_limits', 'select'), 'anon has no quota-table privilege');
select tap.ok(not has_table_privilege('authenticated', 'public.booking_phone_daily_limits', 'select'), 'authenticated has no quota-table privilege');
select tap.ok(not has_function_privilege('authenticated', 'public._admin_create_booking_internal(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb,boolean)', 'execute'), 'internal booking helper remains unexposed');
set local role anon;
select tap.throws($$select * from public.booking_phone_daily_limits$$, '42501', 'anon cannot read quota rows');
reset role;

rollback;
