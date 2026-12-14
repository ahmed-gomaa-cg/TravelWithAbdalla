-- =============================================================================
-- Migration 7 of 8: privileges and Row Level Security.
--
-- Security model (summary; full matrix in README.md):
--   anon (visitors)      : read PUBLISHED / ACTIVE content only. No access at all to bookings,
--                          booking_events, payments, inquiries, profiles, message_templates,
--                          or the reviews table (approved reviews come from public_reviews).
--                          NO insert/update/delete anywhere: bookings, inquiries and payments
--                          are created server-side with the service role (step 3).
--   authenticated        : a signed-in Auth user is NOT automatically staff. Staff/owner powers
--                          require an active row in public.profiles (public.is_staff() / is_owner()).
--   staff                : trips + trip children, bookings, payments (operational recording),
--                          reviews. Read-only: destinations, trip types, pickup points, settings,
--                          message templates, offers.
--   owner                : everything above plus settings, users (profiles), content, navigation,
--                          templates, offers, destinations/types/pickup points, inquiries.
--   service_role         : bypasses RLS (Supabase default). Server-side code only.
--
-- Payments note: staff can read/record payment ROWS because passenger lists and the booking
-- workflow need paid/remaining amounts. Financial REPORTS (revenue, totals) are an owner-only
-- feature enforced in the application layer in step 4; this database does not claim to hide
-- individual payment rows from staff.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Visibility helper: is this trip publicly visible (trip, destination AND type all active)?
-- SECURITY INVOKER on purpose (no privilege escalation): it runs with the caller's rights, so
-- RLS on trips/destinations/trip_types also applies. The explicit joins keep the rule correct
-- when it is evaluated by the owner of a view (public_reviews).
-- ---------------------------------------------------------------------------
create or replace function public.is_public_trip(p_trip_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.trips t
    join public.destinations d on d.id = t.destination_id
    join public.trip_types tt on tt.id = t.type_id
    where t.id = p_trip_id
      and t.is_active
      and d.is_active
      and tt.is_active
  )
$$;

-- A navigation child is public only when its entire ancestor chain is visible. Reading the
-- table from its own policy would recurse, so this narrowly scoped DEFINER returns a boolean
-- only. Cycles have no root and are never public; the path array bounds recursion safely.
create or replace function public.is_public_navigation(p_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive ancestors as (
    select n.id, n.parent_id, n.is_visible, array[n.id] as path
    from public.navigation_items n where n.id = p_item_id
    union all
    select p.id, p.parent_id, p.is_visible, a.path || p.id
    from public.navigation_items p join ancestors a on p.id = a.parent_id
    where not p.id = any(a.path)
  )
  select coalesce(bool_and(a.is_visible) and bool_or(a.parent_id is null), false)
  from ancestors a
$$;

-- ---------------------------------------------------------------------------
-- 1. Start closed: remove every default grant Supabase gave to anon/authenticated.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Enable RLS on every table (a table without policies is invisible to clients).
-- ---------------------------------------------------------------------------
alter table public.destinations enable row level security;
alter table public.trip_types enable row level security;
alter table public.pickup_points enable row level security;
alter table public.trips enable row level security;
alter table public.trip_images enable row level security;
alter table public.trip_itinerary_items enable row level security;
alter table public.trip_pickups enable row level security;
alter table public.trip_departures enable row level security;
alter table public.trip_extras enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_events enable row level security;
alter table public.payments enable row level security;
alter table public.reviews enable row level security;
alter table public.inquiries enable row level security;
alter table public.media_assets enable row level security;
alter table public.faq_categories enable row level security;
alter table public.faqs enable row level security;
alter table public.blog_posts enable row level security;
alter table public.offers enable row level security;
alter table public.site_settings enable row level security;
alter table public.message_templates enable row level security;
alter table public.content_pages enable row level security;
alter table public.content_sections enable row level security;
alter table public.content_items enable row level security;
alter table public.navigation_items enable row level security;
alter table public.profiles enable row level security;

-- ---------------------------------------------------------------------------
-- 3. Function privileges (role helpers are for signed-in users only).
-- ---------------------------------------------------------------------------
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_public_trip(uuid) to anon, authenticated;
grant execute on function public.is_public_navigation(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Table privileges. RLS policies below decide WHICH rows; these decide WHAT verbs.
-- ---------------------------------------------------------------------------
-- Public content: readable by visitors (rows filtered by policies below).
grant select on
  public.destinations, public.trip_types, public.pickup_points, public.trips, public.trip_images,
  public.trip_itinerary_items, public.trip_pickups, public.trip_departures, public.trip_extras,
  public.faq_categories, public.faqs, public.blog_posts, public.offers, public.site_settings,
  public.media_assets, public.content_pages, public.content_sections, public.content_items,
  public.navigation_items
to anon, authenticated;

-- Signed-in staff/owner sessions may write; non-staff users are stopped by RLS.
grant insert, update, delete on
  public.destinations, public.trip_types, public.pickup_points, public.trips, public.trip_images,
  public.trip_itinerary_items, public.trip_pickups, public.trip_departures, public.trip_extras,
  public.faq_categories, public.faqs, public.blog_posts, public.offers, public.site_settings,
  public.media_assets, public.content_pages, public.content_sections, public.content_items,
  public.navigation_items
to authenticated;

grant select, insert, update, delete on public.message_templates to authenticated;
grant select, insert, update, delete on public.reviews to authenticated;
grant select, insert, update, delete on public.inquiries to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
-- Bookings and payments can never be deleted by a client session; the audit log is read-only.
grant select, insert, update on public.bookings to authenticated;
grant select, insert, update on public.payments to authenticated;
grant select on public.booking_events to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Policies: public catalog (visitors + any signed-in user see the same public rows).
--    Child tables require the parent trip, its destination and its type to be active.
-- ---------------------------------------------------------------------------
create policy destinations_public_read on public.destinations
  for select to anon, authenticated using (is_active);

create policy trip_types_public_read on public.trip_types
  for select to anon, authenticated using (is_active);

create policy pickup_points_public_read on public.pickup_points
  for select to anon, authenticated using (is_active);

-- trips cannot call is_public_trip() here (it reads trips, which would recurse), so the rule is inline.
create policy trips_public_read on public.trips
  for select to anon, authenticated
  using (
    is_active
    and exists (select 1 from public.destinations d where d.id = trips.destination_id and d.is_active)
    and exists (select 1 from public.trip_types tt where tt.id = trips.type_id and tt.is_active)
  );

create policy trip_images_public_read on public.trip_images
  for select to anon, authenticated using (public.is_public_trip(trip_id));

create policy trip_itinerary_items_public_read on public.trip_itinerary_items
  for select to anon, authenticated using (public.is_public_trip(trip_id));

create policy trip_pickups_public_read on public.trip_pickups
  for select to anon, authenticated
  using (
    public.is_public_trip(trip_id)
    and exists (select 1 from public.pickup_points pp where pp.id = trip_pickups.pickup_point_id and pp.is_active)
  );

-- Visitors see open and full departures (full shows "sold out"); closed/cancelled stay hidden.
create policy trip_departures_public_read on public.trip_departures
  for select to anon, authenticated
  using (status in ('open', 'full') and public.is_public_trip(trip_id));

create policy trip_extras_public_read on public.trip_extras
  for select to anon, authenticated using (is_active and public.is_public_trip(trip_id));

-- Offers are time-bound: visible only while running.
create policy offers_public_read on public.offers
  for select to anon, authenticated
  using (is_active and starts_at <= now() and ends_at > now() and public.is_public_trip(trip_id));

-- ---------------------------------------------------------------------------
-- 6. Policies: public content and settings.
-- ---------------------------------------------------------------------------
create policy faq_categories_public_read on public.faq_categories
  for select to anon, authenticated using (is_active);

create policy faqs_public_read on public.faqs
  for select to anon, authenticated
  using (
    is_active
    and (category_id is null or exists (select 1 from public.faq_categories c where c.id = faqs.category_id and c.is_active))
    and (trip_type_id is null or exists (select 1 from public.trip_types tt where tt.id = faqs.trip_type_id and tt.is_active))
  );

create policy blog_posts_public_read on public.blog_posts
  for select to anon, authenticated using (is_published and published_at <= now());

create policy site_settings_public_read on public.site_settings
  for select to anon, authenticated using (is_public);

create policy media_assets_public_read on public.media_assets
  for select to anon, authenticated using (is_public);

create policy content_pages_public_read on public.content_pages
  for select to anon, authenticated using (is_published);

create policy content_sections_public_read on public.content_sections
  for select to anon, authenticated
  using (
    is_visible
    and exists (select 1 from public.content_pages p where p.id = content_sections.page_id and p.is_published)
  );

create policy content_items_public_read on public.content_items
  for select to anon, authenticated
  using (
    is_visible
    and exists (
      select 1
      from public.content_sections s
      join public.content_pages p on p.id = s.page_id
      where s.id = content_items.section_id and s.is_visible and p.is_published
    )
  );

create policy navigation_items_public_read on public.navigation_items
  for select to anon, authenticated using (public.is_public_navigation(id));

-- ---------------------------------------------------------------------------
-- 7. Policies: staff + owner. is_staff() = owner or staff; is_owner() = owner only.
-- ---------------------------------------------------------------------------
-- Trips and everything that hangs off a trip: staff may manage (spec section 7).
create policy trips_staff_all on public.trips
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy trip_images_staff_all on public.trip_images
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy trip_itinerary_items_staff_all on public.trip_itinerary_items
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy trip_pickups_staff_all on public.trip_pickups
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy trip_departures_staff_all on public.trip_departures
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy trip_extras_staff_all on public.trip_extras
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Staff can READ lookup data and settings they need, including inactive rows and private settings.
create policy destinations_staff_read on public.destinations
  for select to authenticated using (public.is_staff());
create policy trip_types_staff_read on public.trip_types
  for select to authenticated using (public.is_staff());
create policy pickup_points_staff_read on public.pickup_points
  for select to authenticated using (public.is_staff());
create policy offers_staff_read on public.offers
  for select to authenticated using (public.is_staff());
create policy site_settings_staff_read on public.site_settings
  for select to authenticated using (public.is_staff());
create policy message_templates_staff_read on public.message_templates
  for select to authenticated using (public.is_staff());

-- Bookings: staff read, create (manual bookings), update (status, notes). Never delete.
create policy bookings_staff_select on public.bookings
  for select to authenticated using (public.is_staff());
create policy bookings_staff_insert on public.bookings
  for insert to authenticated with check (public.is_staff());
create policy bookings_staff_update on public.bookings
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

-- Payments: staff record and correct payments for the booking workflow. Never delete.
create policy payments_staff_select on public.payments
  for select to authenticated using (public.is_staff());
create policy payments_staff_insert on public.payments
  for insert to authenticated with check (public.is_staff());
create policy payments_staff_update on public.payments
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

-- Audit log: staff can read; NOBODY has an insert/update/delete policy (triggers write it).
create policy booking_events_staff_select on public.booking_events
  for select to authenticated using (public.is_staff());

-- Reviews: staff moderate (approve/hide, add imported reviews).
create policy reviews_staff_all on public.reviews
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Owner-only management.
create policy destinations_owner_write on public.destinations
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy trip_types_owner_write on public.trip_types
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy pickup_points_owner_write on public.pickup_points
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy offers_owner_write on public.offers
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy faq_categories_owner_write on public.faq_categories
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy faqs_owner_write on public.faqs
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy blog_posts_owner_all on public.blog_posts
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy site_settings_owner_write on public.site_settings
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy message_templates_owner_write on public.message_templates
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy media_assets_owner_all on public.media_assets
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy content_pages_owner_all on public.content_pages
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy content_sections_owner_all on public.content_sections
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy content_items_owner_all on public.content_items
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy navigation_items_owner_all on public.navigation_items
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy inquiries_owner_all on public.inquiries
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- Profiles: a user may read only their own profile; only an owner manages profiles.
-- Staff have NO insert/update/delete policy, so nobody can promote themselves.
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_owner_all on public.profiles
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- ---------------------------------------------------------------------------
-- 8. Public reviews view: approved reviews of publicly visible trips, SAFE columns only.
-- booking_id, source and updated_at are deliberately not exposed. The view runs with its owner's
-- rights (so it can read the otherwise-hidden reviews table) and is protected by security_barrier
-- plus the explicit WHERE clause. It is the ONLY way visitors read reviews.
-- ---------------------------------------------------------------------------
create or replace view public.public_reviews
with (security_barrier = true)
as
select
  r.id,
  r.trip_id,
  r.name,
  r.rating,
  r.comment_source_locale,
  r.comment_ar,
  r.comment_en,
  r.photos,
  r.created_at
from public.reviews r
where r.is_approved
  and public.is_public_trip(r.trip_id);

comment on view public.public_reviews is 'Public-safe projection of reviews. Does not expose booking_id or any booking data.';

revoke all on public.public_reviews from public, anon, authenticated;
grant select on public.public_reviews to anon, authenticated;
