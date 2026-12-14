-- SQL security test 1: what an anonymous visitor (the browser anon key) can and cannot do.
-- Requires a Supabase-style database (anon/authenticated roles, auth + storage schemas) with all 8
-- migrations applied. Runs inside a transaction that is ROLLED BACK. See README "Live database tests".
\set ON_ERROR_STOP on
begin;
\ir _helpers.sql
\ir _fixtures.sql

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;

-- Public catalog: only active, fully-active chains are visible.
select tap.rows($$select 1 from public.trips where slug = 'tap-active-trip'$$, 1, 'anon sees an active trip');
select tap.rows($$select 1 from public.trips where slug = 'tap-inactive-trip'$$, 0, 'anon cannot see an inactive trip');
select tap.rows($$select 1 from public.trips where slug = 'tap-trip-inactive-destination'$$, 0, 'anon cannot see a trip whose destination is inactive');
select tap.rows($$select 1 from public.trips where slug = 'tap-trip-inactive-type'$$, 0, 'anon cannot see a trip whose type is inactive');
select tap.rows($$select 1 from public.destinations where slug = 'tap-dest-inactive'$$, 0, 'anon cannot see an inactive destination');
select tap.rows($$select 1 from public.trip_images where id = 'ff000005-0000-4000-8000-000000000001'$$, 1, 'anon sees images of a public trip');
select tap.rows($$select 1 from public.trip_images where id in ('ff000005-0000-4000-8000-000000000002', 'ff000005-0000-4000-8000-000000000003')$$, 0, 'anon cannot see images of hidden trips');
select tap.rows($$select 1 from public.trip_departures where id = 'ff000007-0000-4000-8000-000000000001'$$, 1, 'anon sees an open departure');
select tap.rows($$select 1 from public.trip_departures where id = 'ff000007-0000-4000-8000-000000000002'$$, 0, 'anon cannot see a closed departure');
select tap.rows($$select 1 from public.trip_departures where id = 'ff000007-0000-4000-8000-000000000003'$$, 0, 'anon cannot see departures of an inactive trip');
select tap.rows($$select 1 from public.trip_pickups where id = 'ff000006-0000-4000-8000-000000000001'$$, 1, 'anon sees pickups of a public trip');

-- Time-bound offers, publication rules.
select tap.rows($$select 1 from public.offers where id = 'ff00000c-0000-4000-8000-000000000001'$$, 1, 'anon sees a running offer');
select tap.rows($$select 1 from public.offers where id = 'ff00000c-0000-4000-8000-000000000002'$$, 0, 'anon cannot see an expired offer');
select tap.rows($$select 1 from public.blog_posts where slug = 'tap-published-post'$$, 1, 'anon sees a published post');
select tap.rows($$select 1 from public.blog_posts where slug in ('tap-draft-post', 'tap-future-post')$$, 0, 'anon cannot see draft or future-dated posts');
select tap.rows($$select 1 from public.content_pages where page_key = 'tap-published-page'$$, 1, 'anon sees a published content page');
select tap.rows($$select 1 from public.content_pages where page_key = 'tap-draft-page'$$, 0, 'anon cannot see an unpublished content page');
select tap.rows($$select 1 from public.content_sections where id = 'ff000010-0000-4000-8000-000000000002'$$, 0, 'anon cannot see sections of an unpublished page');
select tap.rows($$select 1 from public.navigation_items where id = 'ff000011-0000-4000-8000-000000000002'$$, 0, 'anon cannot see hidden navigation items');

select tap.rows($$select 1 from public.navigation_items where id = 'ff000011-0000-4000-8000-000000000003'$$, 1, 'anon sees a visible navigation child with visible ancestors');
select tap.rows($$select 1 from public.navigation_items where id = 'ff000011-0000-4000-8000-000000000004'$$, 0, 'hidden navigation parent hides its otherwise visible child');
select tap.rows($$select 1 from public.trip_images where id = 'ff000005-0000-4000-8000-000000000004'$$, 0, 'inactive trip type hides child images');
select tap.rows($$select 1 from public.public_reviews where id = 'ff00000a-0000-4000-8000-000000000004'$$, 0, 'inactive trip type hides approved reviews');
select tap.rows($$select 1 from public.faqs where id in ('ff000013-0000-4000-8000-000000000001', 'ff000013-0000-4000-8000-000000000002')$$, 0, 'inactive category or trip type hides FAQs');
select tap.rows($$select 1 from public.content_items where id = 'ff000014-0000-4000-8000-000000000001'$$, 1, 'anon sees a public section item');
select tap.rows($$select 1 from public.content_items where id = 'ff000014-0000-4000-8000-000000000002'$$, 0, 'draft page hides its section items');
select tap.rows($$select 1 from public.media_assets where id = 'ff000015-0000-4000-8000-000000000001'$$, 1, 'anon sees public media metadata');
select tap.rows($$select 1 from public.media_assets where id = 'ff000015-0000-4000-8000-000000000002'$$, 0, 'anon cannot see private media metadata');

-- Settings: only public keys.
select tap.rows($$select 1 from public.site_settings where key = 'tap.public_setting'$$, 1, 'anon reads a public setting');
select tap.rows($$select 1 from public.site_settings where key = 'tap.private_setting'$$, 0, 'anon cannot read a private setting');

-- Reviews: only through the safe view, and booking_id is not exposed.
select tap.rows($$select 1 from public.public_reviews where id = 'ff00000a-0000-4000-8000-000000000001'$$, 1, 'anon reads an approved review through public_reviews');
select tap.rows($$select 1 from public.public_reviews where id in ('ff00000a-0000-4000-8000-000000000002', 'ff00000a-0000-4000-8000-000000000003')$$, 0, 'anon cannot read unapproved reviews or reviews of hidden trips');
select tap.throws($$select booking_id from public.public_reviews$$, '42703', 'public_reviews has no booking_id column');
select tap.throws($$select 1 from public.reviews$$, '42501', 'anon cannot read the reviews table directly');

-- Private tables: no access at all.
select tap.throws($$select 1 from public.bookings$$, '42501', 'anon cannot read bookings');
select tap.throws($$select 1 from public.booking_events$$, '42501', 'anon cannot read booking_events');
select tap.throws($$select 1 from public.payments$$, '42501', 'anon cannot read payments');
select tap.throws($$select 1 from public.inquiries$$, '42501', 'anon cannot read inquiries');
select tap.throws($$select 1 from public.profiles$$, '42501', 'anon cannot read profiles');
select tap.throws($$select 1 from public.message_templates$$, '42501', 'anon cannot read message templates');

-- No browser writes.
select tap.throws($$insert into public.bookings (ref_code, trip_id, departure_id, subtotal, total, customer_name, customer_phone) values ('TWA-AAAAAA', 'ff000004-0000-4000-8000-000000000001', 'ff000007-0000-4000-8000-000000000001', 1, 1, 'x', '01012345678')$$, '42501', 'anon cannot insert bookings');
select tap.throws($$insert into public.inquiries (kind, name, phone) values ('contact', 'x', '01012345678')$$, '42501', 'anon cannot insert inquiries');
select tap.throws($$insert into public.payments (booking_id, amount, method) values ('ff000008-0000-4000-8000-000000000001', 1, 'cash')$$, '42501', 'anon cannot insert payments');
select tap.throws($$insert into public.reviews (trip_id, name, rating, comment_source_locale, comment_ar) values ('ff000004-0000-4000-8000-000000000001', 'x', 5, 'ar', 'x')$$, '42501', 'anon cannot insert reviews');
select tap.throws($$update public.trips set price_adult = 1$$, '42501', 'anon cannot update trips');
select tap.throws($$delete from public.trips$$, '42501', 'anon cannot delete trips');

-- Role helpers are not callable by visitors.
select tap.throws($$select public.is_staff()$$, '42501', 'anon cannot execute is_staff()');
select tap.throws($$select public.is_owner()$$, '42501', 'anon cannot execute is_owner()');
select tap.throws($$select public.current_app_role()$$, '42501', 'anon cannot execute current_app_role()');

reset role;
rollback;
