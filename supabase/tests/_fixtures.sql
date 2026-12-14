-- Fixtures for the SQL security tests. Included inside each test's transaction (rolled back).
-- Run as the connecting superuser-like role (postgres). All rows use the "tap-" prefix and fixed
-- UUIDs so they cannot collide with the demo seed or real data.
--
-- Test users (rows in auth.users are created only inside the rolled-back transaction):
--   ...00a1 = owner, ...00a2 = staff, ...00a3 = signed-in user WITHOUT a profile.

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'tap-owner@example.invalid'),
  ('00000000-0000-4000-8000-0000000000a2', 'tap-staff@example.invalid'),
  ('00000000-0000-4000-8000-0000000000a3', 'tap-nobody@example.invalid');

insert into public.profiles (id, role, display_name) values
  ('00000000-0000-4000-8000-0000000000a1', 'owner', 'tap owner'),
  ('00000000-0000-4000-8000-0000000000a2', 'staff', 'tap staff');

-- Make the last-owner guard test deterministic: deactivate any real owners inside this transaction.
update public.profiles set is_active = false
where role = 'owner' and id <> '00000000-0000-4000-8000-0000000000a1';

insert into public.destinations (id, slug, name_ar, is_active) values
  ('ff000001-0000-4000-8000-000000000001', 'tap-dest-active', 'tap destination', true),
  ('ff000001-0000-4000-8000-000000000002', 'tap-dest-inactive', 'tap inactive destination', false);

insert into public.trip_types (id, slug, name_ar, is_active) values
  ('ff000002-0000-4000-8000-000000000001', 'tap-type-active', 'tap type', true),
  ('ff000002-0000-4000-8000-000000000002', 'tap-type-inactive', 'tap inactive type', false);

insert into public.pickup_points (id, name_ar, city_ar, is_active) values
  ('ff000003-0000-4000-8000-000000000001', 'tap pickup offered', 'tap city', true),
  ('ff000003-0000-4000-8000-000000000002', 'tap pickup not offered', 'tap city', true);

insert into public.trips (id, slug, type_id, destination_id, title_ar, price_adult, price_child, is_active) values
  ('ff000004-0000-4000-8000-000000000001', 'tap-active-trip', 'ff000002-0000-4000-8000-000000000001', 'ff000001-0000-4000-8000-000000000001', 'tap trip', 100, 50, true),
  ('ff000004-0000-4000-8000-000000000002', 'tap-inactive-trip', 'ff000002-0000-4000-8000-000000000001', 'ff000001-0000-4000-8000-000000000001', 'tap inactive trip', 100, 50, false),
  ('ff000004-0000-4000-8000-000000000003', 'tap-trip-inactive-destination', 'ff000002-0000-4000-8000-000000000001', 'ff000001-0000-4000-8000-000000000002', 'tap trip in inactive destination', 100, 50, true),
  ('ff000004-0000-4000-8000-000000000004', 'tap-trip-inactive-type', 'ff000002-0000-4000-8000-000000000002', 'ff000001-0000-4000-8000-000000000001', 'tap trip with inactive type', 100, 50, true);

insert into public.trip_images (id, trip_id, url, alt_ar, is_cover) values
  ('ff000005-0000-4000-8000-000000000001', 'ff000004-0000-4000-8000-000000000001', 'https://example.invalid/a.jpg', 'tap alt', true),
  ('ff000005-0000-4000-8000-000000000002', 'ff000004-0000-4000-8000-000000000002', 'https://example.invalid/b.jpg', 'tap alt', true),
  ('ff000005-0000-4000-8000-000000000003', 'ff000004-0000-4000-8000-000000000003', 'https://example.invalid/c.jpg', 'tap alt', true);

insert into public.trip_pickups (id, trip_id, pickup_point_id) values
  ('ff000006-0000-4000-8000-000000000001', 'ff000004-0000-4000-8000-000000000001', 'ff000003-0000-4000-8000-000000000001');

insert into public.trip_departures (id, trip_id, departure_date, capacity, seats_reserved, status) values
  ('ff000007-0000-4000-8000-000000000001', 'ff000004-0000-4000-8000-000000000001', '2026-12-01', 10, 2, 'open'),
  ('ff000007-0000-4000-8000-000000000002', 'ff000004-0000-4000-8000-000000000001', '2026-12-02', 10, 0, 'closed'),
  ('ff000007-0000-4000-8000-000000000003', 'ff000004-0000-4000-8000-000000000002', '2026-12-03', 10, 0, 'open');

insert into public.bookings
  (id, ref_code, trip_id, departure_id, pickup_id, adults, children, subtotal, discount, total, deposit_amount,
   customer_name, customer_phone)
values
  ('ff000008-0000-4000-8000-000000000001', 'TWA-7K3M9Q', 'ff000004-0000-4000-8000-000000000001',
   'ff000007-0000-4000-8000-000000000001', 'ff000003-0000-4000-8000-000000000001', 2, 0, 200, 0, 200, 50,
   'tap customer', '01012345678');

insert into public.payments (id, booking_id, amount, method, status) values
  ('ff000009-0000-4000-8000-000000000001', 'ff000008-0000-4000-8000-000000000001', 50, 'cash', 'confirmed');

insert into public.reviews (id, booking_id, trip_id, name, rating, comment_source_locale, comment_ar, is_approved) values
  ('ff00000a-0000-4000-8000-000000000001', 'ff000008-0000-4000-8000-000000000001', 'ff000004-0000-4000-8000-000000000001', 'tap reviewer', 5, 'ar', 'tap approved comment', true),
  ('ff00000a-0000-4000-8000-000000000002', null, 'ff000004-0000-4000-8000-000000000001', 'tap reviewer 2', 4, 'ar', 'tap pending comment', false),
  ('ff00000a-0000-4000-8000-000000000003', null, 'ff000004-0000-4000-8000-000000000002', 'tap reviewer 3', 4, 'ar', 'approved but trip inactive', true);

insert into public.inquiries (id, kind, name, phone) values
  ('ff00000b-0000-4000-8000-000000000001', 'contact', 'tap inquirer', '01112345678');

insert into public.offers (id, trip_id, label_ar, discount_percent, starts_at, ends_at, is_active) values
  ('ff00000c-0000-4000-8000-000000000001', 'ff000004-0000-4000-8000-000000000001', 'tap running offer', 10, now() - interval '1 day', now() + interval '1 day', true),
  ('ff00000c-0000-4000-8000-000000000002', 'ff000004-0000-4000-8000-000000000001', 'tap expired offer', 10, now() - interval '3 day', now() - interval '2 day', true);

insert into public.site_settings (key, group_key, value_type, value_text, is_public, label_ar) values
  ('tap.public_setting', 'tap', 'text', 'public value', true, 'tap public'),
  ('tap.private_setting', 'tap', 'text', 'private value', false, 'tap private');

insert into public.message_templates (id, key, label_ar, body_ar) values
  ('ff00000d-0000-4000-8000-000000000001', 'tap.template', 'tap template', 'tap body');

insert into public.blog_posts (id, slug, title_ar, is_published, published_at) values
  ('ff00000e-0000-4000-8000-000000000001', 'tap-published-post', 'tap post', true, now() - interval '1 day'),
  ('ff00000e-0000-4000-8000-000000000002', 'tap-draft-post', 'tap draft', false, null),
  ('ff00000e-0000-4000-8000-000000000003', 'tap-future-post', 'tap future', true, now() + interval '1 day');

insert into public.content_pages (id, page_key, title_ar, is_published) values
  ('ff00000f-0000-4000-8000-000000000001', 'tap-published-page', 'tap page', true),
  ('ff00000f-0000-4000-8000-000000000002', 'tap-draft-page', 'tap draft page', false);

insert into public.content_sections (id, page_id, section_key, kind, title_ar) values
  ('ff000010-0000-4000-8000-000000000001', 'ff00000f-0000-4000-8000-000000000001', 'main', 'text', 'tap section'),
  ('ff000010-0000-4000-8000-000000000002', 'ff00000f-0000-4000-8000-000000000002', 'main', 'text', 'tap draft section');

insert into public.navigation_items (id, placement, label_ar, href, is_visible) values
  ('ff000011-0000-4000-8000-000000000001', 'header', 'tap visible link', '/tap-visible', true),
  ('ff000011-0000-4000-8000-000000000002', 'header', 'tap hidden link', '/tap-hidden', false);

insert into public.navigation_items (id, placement, parent_id, label_ar, href) values
  ('ff000011-0000-4000-8000-000000000003', 'header', 'ff000011-0000-4000-8000-000000000001', 'tap visible child', '/tap-child'),
  ('ff000011-0000-4000-8000-000000000004', 'header', 'ff000011-0000-4000-8000-000000000002', 'tap hidden-parent child', '/tap-hidden-child');

insert into public.trip_images (id, trip_id, url, alt_ar) values
  ('ff000005-0000-4000-8000-000000000004', 'ff000004-0000-4000-8000-000000000004', 'https://example.invalid/type-hidden.jpg', 'tap alt');
insert into public.reviews (id, trip_id, name, rating, comment_ar, is_approved) values
  ('ff00000a-0000-4000-8000-000000000004', 'ff000004-0000-4000-8000-000000000004', 'tap hidden type review', 5, 'tap comment', true);

insert into public.faq_categories (id, slug, name_ar, is_active) values
  ('ff000012-0000-4000-8000-000000000001', 'tap-inactive-category', 'tap category', false);
insert into public.faqs (id, category_id, trip_type_id, question_ar, answer_ar) values
  ('ff000013-0000-4000-8000-000000000001', 'ff000012-0000-4000-8000-000000000001', null, 'tap hidden category', 'tap answer'),
  ('ff000013-0000-4000-8000-000000000002', null, 'ff000002-0000-4000-8000-000000000002', 'tap hidden type', 'tap answer');
insert into public.content_items (id, section_id, title_ar) values
  ('ff000014-0000-4000-8000-000000000001', 'ff000010-0000-4000-8000-000000000001', 'tap public item'),
  ('ff000014-0000-4000-8000-000000000002', 'ff000010-0000-4000-8000-000000000002', 'tap draft-page item');
insert into public.media_assets (id, external_url, alt_ar, is_public) values
  ('ff000015-0000-4000-8000-000000000001', 'https://example.invalid/public.jpg', 'tap public media', true),
  ('ff000015-0000-4000-8000-000000000002', 'https://example.invalid/private.jpg', 'tap private media', false);
