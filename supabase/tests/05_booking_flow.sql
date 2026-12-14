-- Step 3 booking RPC regression tests. Run only on disposable databases; this file rolls back.
\set ON_ERROR_STOP on
begin;
\ir _helpers.sql
\ir _fixtures.sql

insert into public.trips(id,slug,type_id,destination_id,title_ar,price_adult,price_child,child_free_under_age,deposit_percent,is_active) values
 ('ff000004-0000-4000-8000-000000000101','tap-booking-flow-trip','ff000002-0000-4000-8000-000000000001','ff000001-0000-4000-8000-000000000001','Booking test trip',100,50,5,33,true);
insert into public.trip_pickups(id,trip_id,pickup_point_id,departure_time,extra_price) values
 ('ff000006-0000-4000-8000-000000000101','ff000004-0000-4000-8000-000000000101','ff000003-0000-4000-8000-000000000001','08:00',10);
insert into public.trip_extras(id,trip_id,name_ar,name_en,price,per_person,is_active) values
 ('ff000009-0000-4000-8000-000000000101','ff000004-0000-4000-8000-000000000101','Extra per traveller','Per traveller extra',5,true,true),
 ('ff000009-0000-4000-8000-000000000102','ff000004-0000-4000-8000-000000000101','Extra per booking','Per booking extra',20,false,true);
insert into public.trip_departures(id,trip_id,departure_date,capacity,price_adult_override,price_child_override,status) values
 ('ff000007-0000-4000-8000-000000000101','ff000004-0000-4000-8000-000000000101',(current_date+10),10,120,60,'open'),
 ('ff000007-0000-4000-8000-000000000102','ff000004-0000-4000-8000-000000000101',(current_date+11),4,null,null,'open'),
 ('ff000007-0000-4000-8000-000000000103','ff000004-0000-4000-8000-000000000101',(current_date+12),3,null,null,'open'),
 ('ff000007-0000-4000-8000-000000000104','ff000004-0000-4000-8000-000000000101',(current_date+13),5,null,null,'closed'),
 ('ff000007-0000-4000-8000-000000000105','ff000004-0000-4000-8000-000000000101',(current_date-1),5,null,null,'open');
insert into public.offers(id,trip_id,label_ar,discount_percent,starts_at,ends_at,is_active) values
 ('ff00000c-0000-4000-8000-000000000101','ff000004-0000-4000-8000-000000000101','Booking test offer',10,now()-interval '1 hour',now()+interval '1 hour',true);
update public.site_settings set value_number=25 where key='booking.deposit_percent';
update public.site_settings set value_number=10 where key='booking.max_requests_per_phone_per_day';

create temporary table tap_booking_result(result jsonb);
insert into tap_booking_result select public.create_booking(
 'ff000004-0000-4000-8000-000000000101','ff000007-0000-4000-8000-000000000101','ff000003-0000-4000-8000-000000000001',
 2,1,1,array['ff000009-0000-4000-8000-000000000101','ff000009-0000-4000-8000-000000000102']::uuid[],
 'Test Customer','01012345678',null,null,'website','en','{"utm_source":"test"}'::jsonb);
select tap.ok((select result->>'ref' ~ '^TWA-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$' from tap_booking_result),'booking ref follows allowed alphabet');
select tap.ok((select (result->>'total')::numeric=342 and (result->>'deposit')::numeric=112.86 from tap_booking_result),'server prices overrides, offer, pickup, extras and free child; trip deposit override wins');
select tap.rows($$select b.id from public.bookings b join tap_booking_result r on b.ref_code=r.result->>'ref' where b.subtotal=380 and b.discount=38 and b.total=342 and b.deposit_amount=112.86 and b.adults=2 and b.children=1 and b.free_children=1$$,1,'persisted exact server-side booking price and free child count');
select tap.rows($$select 1 from public.booking_events e join public.bookings b on b.id=e.booking_id join tap_booking_result r on b.ref_code=r.result->>'ref' where e.event_type='booking_created' and e.to_status='pending'$$,1,'booking created event written');
select tap.rows($$select 1 from public.booking_events e join public.bookings b on b.id=e.booking_id join tap_booking_result r on b.ref_code=r.result->>'ref' where e.event_type='status_change' and e.to_status='pending'$$,0,'no phantom status transition on creation');
select tap.ok((select count(*)=count(distinct result->>'ref') from tap_booking_result),'generated booking references are unique');
select tap.ok((select public.lookup_booking(result->>'ref','01012345678') is not null from tap_booking_result),'lookup returns booking for matching ref and phone');
select tap.ok((select public.lookup_booking(result->>'ref','01112345678') is null from tap_booking_result),'lookup refuses mismatched phone');
select tap.throws($$select public.create_booking('ff000004-0000-4000-8000-000000000101','ff000007-0000-4000-8000-000000000103','ff000003-0000-4000-8000-000000000001',4,0,0,'{}','Test Customer','01012345679',null,null,'website','ar','{}')$$,'P0001','not_enough_seats is rejected');
select tap.throws($$select public.create_booking('ff000004-0000-4000-8000-000000000101','ff000007-0000-4000-8000-000000000104','ff000003-0000-4000-8000-000000000001',1,0,0,'{}','Test Customer','01012345679',null,null,'website','ar','{}')$$,'P0001','closed departure is rejected');
select tap.throws($$select public.create_booking('ff000004-0000-4000-8000-000000000101','ff000007-0000-4000-8000-000000000105','ff000003-0000-4000-8000-000000000001',1,0,0,'{}','Test Customer','01012345679',null,null,'website','ar','{}')$$,'P0001','past departure is rejected');
select tap.throws($$select public.create_booking('ff000004-0000-4000-8000-000000000101','ff000007-0000-4000-8000-000000000102','ff000003-0000-4000-8000-000000000002',1,0,0,'{}','Test Customer','01012345679',null,null,'website','ar','{}')$$,'P0001','pickup not offered is rejected');
select tap.throws($$select public.create_booking('ff000004-0000-4000-8000-000000000101','ff000007-0000-4000-8000-000000000102','ff000003-0000-4000-8000-000000000001',1,0,0,array['ff000009-0000-4000-8000-000000000199']::uuid[],'Test Customer','01012345679',null,null,'website','ar','{}')$$,'P0001','inactive or foreign extra is rejected');

-- Fill exact remaining capacity; the conditional UPDATE makes the departure full.
insert into tap_booking_result select public.create_booking('ff000004-0000-4000-8000-000000000101','ff000007-0000-4000-8000-000000000102','ff000003-0000-4000-8000-000000000001',4,0,0,'{}','Test Customer','01012345680',null,null,'website','ar','{}');
select tap.rows($$select 1 from public.trip_departures where id='ff000007-0000-4000-8000-000000000102' and seats_reserved=4 and status='full'$$,1,'exact-capacity fill sets full');

-- Expiry: reduce to an exact full hold, force the deadline into the past, then run maintenance.
update public.trip_departures set capacity=4,seats_reserved=4,status='full' where id='ff000007-0000-4000-8000-000000000102';
update public.bookings set hold_expires_at=now()-interval '1 minute' where ref_code=(select result->>'ref' from tap_booking_result order by ctid desc limit 1);
select tap.ok(public.expire_booking_holds()>=1,'expiry job cancels stale hold');
select tap.rows($$select 1 from public.trip_departures where id='ff000007-0000-4000-8000-000000000102' and seats_reserved=0 and status='open'$$,1,'expiry releases seats and reopens full departure');
select tap.rows($$select 1 from public.booking_events e join tap_booking_result r on e.booking_id=(select id from public.bookings where ref_code=r.result->>'ref' order by created_at desc limit 1) where e.event_type='note' and e.note='Automatically cancelled: booking hold expired'$$,1,'expiry logs separate append-only note');
select tap.rows($$select 1 from public.booking_events e join tap_booking_result r on e.booking_id=(select id from public.bookings where ref_code=r.result->>'ref' order by created_at desc limit 1) where e.event_type='status_change' and e.to_status='cancelled'$$,1,'expiry logs the cancellation status transition');

-- Completion job follows Cairo-local departure end date.
update public.trip_departures set departure_date=current_date-2,end_date=current_date-1 where id='ff000007-0000-4000-8000-000000000101';
update public.bookings set status='confirmed',hold_expires_at=null where ref_code=(select result->>'ref' from tap_booking_result order by ctid limit 1);
select tap.ok(public.complete_past_bookings()>=1,'completion job completes confirmed past trip');
select tap.rows($$select 1 from public.booking_events e join public.bookings b on b.id=e.booking_id join tap_booking_result r on b.ref_code=r.result->>'ref' where e.event_type='note' and e.note='Automatically completed: trip end date passed'$$,1,'completion job logs automatic note');

-- Daily phone limit is checked against Cairo calendar day.
update public.site_settings set value_number=1 where key='booking.max_requests_per_phone_per_day';
select public.create_booking('ff000004-0000-4000-8000-000000000101','ff000007-0000-4000-8000-000000000103','ff000003-0000-4000-8000-000000000001',1,0,0,'{}','Rate Test','01512345678',null,null,'website','ar','{}');
select tap.throws($$select public.create_booking('ff000004-0000-4000-8000-000000000101','ff000007-0000-4000-8000-000000000103','ff000003-0000-4000-8000-000000000001',1,0,0,'{}','Rate Test','01512345678',null,null,'website','ar','{}')$$,'P0001','same-phone daily request limit applies');

select tap.ok(not has_function_privilege('anon','public.create_booking(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb)','execute'),'anon cannot execute create_booking');
select tap.ok(not has_function_privilege('authenticated','public.create_booking(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb)','execute'),'authenticated cannot execute create_booking');
select tap.ok(not has_function_privilege('anon','public.lookup_booking(text,text)','execute'),'anon cannot execute lookup_booking');
select tap.ok(not has_function_privilege('authenticated','public.lookup_booking(text,text)','execute'),'authenticated cannot execute lookup_booking');
select tap.ok(not has_function_privilege('anon','public.expire_booking_holds()','execute'),'anon cannot execute expire_booking_holds');
select tap.ok(not has_function_privilege('authenticated','public.expire_booking_holds()','execute'),'authenticated cannot execute expire_booking_holds');
select tap.ok(not has_function_privilege('anon','public.complete_past_bookings()','execute'),'anon cannot execute complete_past_bookings');
select tap.ok(not has_function_privilege('authenticated','public.complete_past_bookings()','execute'),'authenticated cannot execute complete_past_bookings');
select tap.ok(not has_function_privilege('anon','public.create_inquiry(text,text,text,text,text,integer,date,uuid,text,text)','execute'),'anon cannot execute create_inquiry');
select tap.ok(not has_function_privilege('authenticated','public.create_inquiry(text,text,text,text,text,integer,date,uuid,text,text)','execute'),'authenticated cannot execute create_inquiry');

set local role anon;
select tap.throws($$select 1 from public.bookings$$,'42501','anon cannot read bookings');
select tap.throws($$select 1 from public.inquiries$$,'42501','anon cannot read inquiries');
reset role;
set local role authenticated;
select tap.rows($$select 1 from public.bookings$$,0,'authenticated cannot read bookings without staff profile');
select tap.rows($$select 1 from public.inquiries$$,0,'authenticated cannot read inquiries without owner profile');
reset role;

rollback;
