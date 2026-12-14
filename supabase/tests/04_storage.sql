-- SQL security test 4: storage buckets and policies. Requires the Supabase storage schema.
-- Rolled back at the end. Objects are inserted directly into storage.objects as fixtures (metadata
-- rows only; no files). Deletes are not tested because Supabase blocks direct SQL deletes in storage.
\set ON_ERROR_STOP on
begin;
\ir _helpers.sql
\ir _fixtures.sql

select tap.ok((select public from storage.buckets where id = 'public-media') is true, 'public-media bucket is public');
select tap.ok((select public from storage.buckets where id = 'payment-receipts') is false, 'payment-receipts bucket is private');

insert into storage.objects (bucket_id, name) values
  ('payment-receipts', 'tap-booking/receipt.pdf'),
  ('public-media', 'trips/tap-trip/photo.jpg');

-- Visitors: cannot list or read either bucket through the API tables.
select tap.set_claims('00000000-0000-4000-8000-0000000000a3');
set local role anon;
select tap.rows($$select 1 from storage.objects where bucket_id = 'payment-receipts'$$, 0, 'anon cannot list receipts');
select tap.rows($$select 1 from storage.objects where bucket_id = 'public-media'$$, 0, 'anon cannot list public-media (objects are fetched by public URL only)');
select tap.throws($$insert into storage.objects (bucket_id, name) values ('public-media', 'trips/anon.jpg')$$, '42501', 'anon cannot upload');
reset role;

-- Signed-in user without a profile.
select tap.set_claims('00000000-0000-4000-8000-0000000000a3');
set local role authenticated;
select tap.rows($$select 1 from storage.objects where bucket_id = 'payment-receipts'$$, 0, 'non-staff user cannot read receipts');
select tap.throws($$insert into storage.objects (bucket_id, name) values ('payment-receipts', 'tap-booking/forged.pdf')$$, '42501', 'non-staff user cannot upload receipts');
select tap.throws($$insert into storage.objects (bucket_id, name) values ('public-media', 'trips/forged.jpg')$$, '42501', 'non-staff user cannot upload trip media');
reset role;

-- Staff.
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select tap.rows($$select 1 from storage.objects where bucket_id = 'payment-receipts' and name = 'tap-booking/receipt.pdf'$$, 1, 'staff can read receipts');
select tap.affected($$insert into storage.objects (bucket_id, name) values ('payment-receipts', 'tap-booking/staff-upload.pdf')$$, 1, 'staff can upload receipts');
select tap.affected($$insert into storage.objects (bucket_id, name) values ('public-media', 'trips/tap-trip/staff.jpg')$$, 1, 'staff can upload trip photos');
select tap.throws($$insert into storage.objects (bucket_id, name) values ('public-media', 'brand/staff.png')$$, '42501', 'staff cannot upload outside the trips folder');
select tap.affected($$update storage.objects set name = 'tap-booking/renamed.pdf' where bucket_id = 'payment-receipts' and name = 'tap-booking/receipt.pdf'$$, 0, 'staff cannot rename receipt metadata');
reset role;

-- Owner.
select tap.set_claims('00000000-0000-4000-8000-0000000000a1');
set local role authenticated;
select tap.affected($$insert into storage.objects (bucket_id, name) values ('public-media', 'brand/owner.png')$$, 1, 'owner can upload brand media');
select tap.affected($$update storage.objects set name = 'tap-booking/renamed.pdf' where bucket_id = 'payment-receipts' and name = 'tap-booking/receipt.pdf'$$, 1, 'owner can rename receipt metadata');
reset role;

rollback;
