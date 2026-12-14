-- Phase B catalog and offers owner access, constraints, and departure RPC checks.
\set ON_ERROR_STOP on
begin;
\ir _helpers.sql
\ir _fixtures.sql

select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select tap.throws($$insert into public.destinations (slug,name_ar) values ('phase-b-blocked','blocked')$$,'42501','staff cannot create destinations');
select tap.throws($$insert into public.offers (trip_id,label_ar,discount_percent,starts_at,ends_at) values ('ff000004-0000-4000-8000-000000000001','blocked',10,now(),now()+interval '1 day')$$,'42501','staff cannot create offers');
select tap.rows($$select id from public.admin_create_departures('ff000004-0000-4000-8000-000000000001',array['2027-01-04'::date,'2027-01-05'::date],8,null,null,null)$$,2,'staff creates distinct departures through the RPC');
select tap.rows($$select id from public.admin_create_departures('ff000004-0000-4000-8000-000000000001',array['2027-01-04'::date,'2027-01-05'::date],8,null,null,null)$$,0,'existing trip-date departures are skipped');
select tap.throws($$update public.trip_departures set capacity=1 where id='ff000007-0000-4000-8000-000000000001'$$,'P0001','capacity cannot fall below reserved seats');
select tap.throws($$select public.admin_set_departure_status('ff000007-0000-4000-8000-000000000001','cancelled')$$,'P0001','departure with active booking cannot be cancelled');
reset role;
select tap.set_claims('00000000-0000-4000-8000-0000000000a1');
set local role authenticated;
insert into public.destinations (id,slug,name_ar,name_en,cover_image_url,cover_image_alt_ar,is_coastal,sort_order,is_active) values ('ff000001-0000-4000-8000-000000000091','phase-b-destination','وجهة اختبار','Test destination','/destinations/test.webp','بديل الصورة',false,5,true);
update public.destinations set name_en='Updated destination' where id='ff000001-0000-4000-8000-000000000091';
select tap.rows($$select 1 from public.destinations where id='ff000001-0000-4000-8000-000000000091' and name_en='Updated destination'$$,1,'owner can create and update bilingual destinations');
insert into public.trip_types (id,slug,name_ar,name_en,icon) values ('ff000002-0000-4000-8000-000000000091','phase-b-type','نوع اختبار','Test type','sun');
insert into public.pickup_points (id,name_ar,city_ar,map_url) values ('ff000003-0000-4000-8000-000000000091','نقطة اختبار','القاهرة','https://maps.example.test/place');
select tap.throws($$insert into public.pickup_points (name_ar,city_ar,map_url) values ('bad map','city','http://maps.example.test')$$,'23514','pickup map URL must use HTTPS');
insert into public.offers (id,trip_id,label_ar,label_en,discount_percent,starts_at,ends_at,is_active) values ('ff00000c-0000-4000-8000-000000000091','ff000004-0000-4000-8000-000000000001','عرض اختبار','Test offer',15,now()+interval '1 day',now()+interval '2 days',true);
update public.offers set discount_percent=20 where id='ff00000c-0000-4000-8000-000000000091';
select tap.rows($$select 1 from public.offers where id='ff00000c-0000-4000-8000-000000000091' and discount_percent=20$$,1,'owner can create and update time-bound offers');
select tap.throws($$update public.offers set ends_at=starts_at where id='ff00000c-0000-4000-8000-000000000091'$$,'23514','offer end must follow start');
rollback;
