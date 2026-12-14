\set ON_ERROR_STOP on
begin;
\ir _helpers.sql
\ir _fixtures.sql

insert into storage.objects (id, bucket_id, name) values
  ('ee000001-0000-4000-8000-000000000001', 'payment-receipts', 'ff000008-0000-4000-8000-000000000001/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf'),
  ('ee000001-0000-4000-8000-000000000002', 'payment-receipts', 'ff000008-0000-4000-8000-000000000001/bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb.png'),
  ('ee000001-0000-4000-8000-000000000003', 'payment-receipts', 'ff000008-0000-4000-8000-000000000099/cccccccc-cccc-4ccc-accc-cccccccccccc.webp');

select tap.ok(
  not has_function_privilege('anon', 'public.admin_set_payment_receipt(uuid,text)', 'execute'),
  'anon has no execute privilege on receipt linking'
);

select tap.set_claims('00000000-0000-4000-8000-0000000000a3');
set local role authenticated;
select tap.throws($$select public.admin_set_payment_receipt('ff000009-0000-4000-8000-000000000001','ff000008-0000-4000-8000-000000000001/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf')$$, '42501', 'profile-less user cannot attach a receipt');
reset role;

update public.profiles set is_active = false where id = '00000000-0000-4000-8000-0000000000a2';
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select tap.throws($$select public.admin_set_payment_receipt('ff000009-0000-4000-8000-000000000001','ff000008-0000-4000-8000-000000000001/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf')$$, '42501', 'inactive staff cannot attach a receipt');
reset role;
update public.profiles set is_active = true where id = '00000000-0000-4000-8000-0000000000a2';

set local role anon;
select tap.throws($$select public.admin_set_payment_receipt('ff000009-0000-4000-8000-000000000001','ff000008-0000-4000-8000-000000000001/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf')$$, '42501', 'anonymous user cannot attach a receipt');
reset role;

select tap.set_claims('00000000-0000-4000-8000-0000000000a1');
set local role authenticated;
select public.admin_set_payment_receipt(
  'ff000009-0000-4000-8000-000000000001',
  'ff000008-0000-4000-8000-000000000001/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf'
);
select tap.rows($$select 1 from public.payments where id='ff000009-0000-4000-8000-000000000001' and receipt_path='ff000008-0000-4000-8000-000000000001/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf'$$, 1, 'owner can attach a receipt to an existing payment');
select tap.rows($$select 1 from public.booking_events where payment_id='ff000009-0000-4000-8000-000000000001' and event_type='payment_updated' and actor_id='00000000-0000-4000-8000-0000000000a1' and metadata->'old'->>'receipt_path' is null and metadata->'new'->>'receipt_path'='ff000008-0000-4000-8000-000000000001/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf'$$, 1, 'attach audit stores old and new paths with owner actor');
reset role;

select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select public.admin_set_payment_receipt(
  'ff000009-0000-4000-8000-000000000001',
  'ff000008-0000-4000-8000-000000000001/bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb.png'
);
select tap.rows($$select 1 from public.payments where id='ff000009-0000-4000-8000-000000000001' and receipt_path='ff000008-0000-4000-8000-000000000001/bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb.png'$$, 1, 'staff can replace an existing receipt');
select tap.rows($$select 1 from public.booking_events where payment_id='ff000009-0000-4000-8000-000000000001' and event_type='payment_updated' and actor_id='00000000-0000-4000-8000-0000000000a2' and metadata->'old'->>'receipt_path'='ff000008-0000-4000-8000-000000000001/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf' and metadata->'new'->>'receipt_path'='ff000008-0000-4000-8000-000000000001/bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb.png'$$, 1, 'replace audit stores both paths with staff actor');
select public.admin_set_payment_receipt(
  'ff000009-0000-4000-8000-000000000001',
  'ff000008-0000-4000-8000-000000000001/bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb.png'
);
select tap.rows($$select 1 from public.booking_events where payment_id='ff000009-0000-4000-8000-000000000001' and event_type='payment_updated'$$, 2, 'idempotent retry creates no duplicate audit event');
select tap.throws($$select public.admin_set_payment_receipt('ff000009-0000-4000-8000-000000000099','ff000008-0000-4000-8000-000000000001/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf')$$, 'P0001', 'missing payment is refused');
select tap.throws($$select public.admin_set_payment_receipt('ff000009-0000-4000-8000-000000000001','ff000008-0000-4000-8000-000000000099/cccccccc-cccc-4ccc-accc-cccccccccccc.webp')$$, 'P0001', 'receipt path for another booking is refused');
select tap.throws($$select public.admin_set_payment_receipt('ff000009-0000-4000-8000-000000000001','ff000008-0000-4000-8000-000000000001/nested/dddddddd-dddd-4ddd-8ddd-dddddddddddd.pdf')$$, 'P0001', 'non-server path shape is refused');
select tap.throws($$select public.admin_set_payment_receipt('ff000009-0000-4000-8000-000000000001','ff000008-0000-4000-8000-000000000001/dddddddd-dddd-4ddd-8ddd-dddddddddddd.pdf')$$, 'P0001', 'missing private storage object is refused');
select tap.rows($$select 1 from public.payments where id='ff000009-0000-4000-8000-000000000001' and booking_id='ff000008-0000-4000-8000-000000000001' and amount=50 and method='cash' and status='confirmed' and provider_ref is null and note is null and receipt_path='ff000008-0000-4000-8000-000000000001/bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb.png'$$, 1, 'receipt operations change no other payment field');
select tap.rows($$select 1 from public.bookings b join public.trip_departures d on d.id=b.departure_id where b.id='ff000008-0000-4000-8000-000000000001' and b.status='pending' and b.total=200 and b.paid_amount=50 and d.seats_reserved=2$$, 1, 'receipt operations preserve booking status totals and seats');
select tap.rows($$select 1 where (select count(*) from public.payments where booking_id='ff000008-0000-4000-8000-000000000001')=1$$, 1, 'receipt operations never create a second payment');
select tap.rows($$select 1 where (select count(*) from storage.objects where bucket_id='payment-receipts' and name in ('ff000008-0000-4000-8000-000000000001/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf','ff000008-0000-4000-8000-000000000001/bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb.png'))=2$$, 1, 'old and replacement objects are retained');
reset role;

insert into public.payments (id, booking_id, amount, method, status) values
  ('ff000009-0000-4000-8000-000000000012', 'ff000008-0000-4000-8000-000000000001', 10, 'cash', 'pending');
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000012', 'failed', 'unchanged correction RPC');
select tap.rows($$select 1 from public.payments where id='ff000009-0000-4000-8000-000000000012' and status='failed' and note='unchanged correction RPC'$$, 1, 'existing payment-status RPC behavior is unchanged');
reset role;

rollback;
