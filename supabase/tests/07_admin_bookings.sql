\set ON_ERROR_STOP on
begin;
\ir _helpers.sql
\ir _fixtures.sql
insert into public.payments (id,booking_id,amount,method,status) values
 ('ff000009-0000-4000-8000-000000000070','ff000008-0000-4000-8000-000000000001',75,'instapay','pending');
select tap.ok(not has_function_privilege('anon','public.admin_update_payment_status(uuid,text,text)','execute'),'anon cannot execute payment corrections');
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000070','confirmed','verified by staff');
select tap.rows($$select 1 from public.bookings where id='ff000008-0000-4000-8000-000000000001' and paid_amount=125$$,1,'staff confirmation reconciles paid amount');
select tap.rows($$select 1 from public.booking_events where payment_id='ff000009-0000-4000-8000-000000000070' and event_type='payment_updated' and actor_id='00000000-0000-4000-8000-0000000000a2'$$,1,'payment correction audited with staff actor');
select tap.rows($$select 1 from public.payments where id='ff000009-0000-4000-8000-000000000070' and note='verified by staff'$$,1,'correction saves optional note');
select tap.throws($$select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000070','pending',null)$$,'P0001','confirmed cannot return to pending');
select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000070','refunded','refund');
select tap.rows($$select 1 from public.bookings where id='ff000008-0000-4000-8000-000000000001' and paid_amount=50$$,1,'refund removes payment from confirmed total');
select tap.throws($$select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000070','confirmed',null)$$,'P0001','refunded payment is final');
select tap.throws($$select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000070',null,null)$$,'P0001','null status refused');
select tap.throws($$select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000070','invalid',null)$$,'P0001','unknown status refused');
select tap.throws($$select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000099','confirmed',null)$$,'P0001','missing payment refused');
reset role;
insert into public.payments (id,booking_id,amount,method,status) values
 ('ff000009-0000-4000-8000-000000000071','ff000008-0000-4000-8000-000000000001',10,'cash','pending');
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000071','failed',null);
select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000071','pending','retry');
select tap.rows($$select 1 from public.payments where id='ff000009-0000-4000-8000-000000000071' and status='pending'$$,1,'failed payment may be retried');
reset role;
select tap.set_claims('00000000-0000-4000-8000-0000000000a1');
set local role authenticated;
select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000071','confirmed',null);
select tap.rows($$select 1 from public.bookings where id='ff000008-0000-4000-8000-000000000001' and paid_amount=60$$,1,'owner can correct payments');
reset role;
select tap.set_claims('00000000-0000-4000-8000-0000000000a3');
set local role authenticated;
select tap.throws($$select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000071','refunded',null)$$,'42501','profile-less user forbidden');
reset role;
update public.profiles set is_active=false where id='00000000-0000-4000-8000-0000000000a2';
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select tap.throws($$select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000071','refunded',null)$$,'42501','inactive staff forbidden');
reset role;
set local role anon;
select tap.throws($$select public.admin_update_payment_status('ff000009-0000-4000-8000-000000000071','refunded',null)$$,'42501','anonymous user forbidden');
reset role;
rollback;
