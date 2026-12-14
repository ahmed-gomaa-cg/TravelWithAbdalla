-- OPTIONAL, MANUAL: remove only the demo dataset, in one transaction.
-- Use the Supabase SQL editor after reviewing the rows. An edited demo row is still demo:
-- clear its is_demo flag (and those of the children you keep) before adopting it as real data.
-- Any non-demo dependent row stops the ENTIRE reset rather than being cascade-deleted or
-- having its foreign key silently cleared. Users, financial data, inquiries, settings and
-- media assets are never deleted. This script is not an application endpoint.

begin;

-- Prevent concurrent writes between the dependency checks and the deletes.
lock table public.trips, public.trip_images, public.trip_itinerary_items, public.trip_pickups,
  public.trip_departures, public.trip_extras, public.bookings, public.reviews, public.inquiries,
  public.offers, public.destinations, public.trip_types, public.pickup_points, public.blog_posts,
  public.faqs, public.faq_categories, public.content_pages, public.content_sections,
  public.content_items, public.navigation_items, public.message_templates, public.site_settings
in share row exclusive mode;

do $$
begin
  if exists (select 1 from public.reviews r join public.trips t on t.id = r.trip_id where t.is_demo)
     or exists (select 1 from public.bookings b join public.trips t on t.id = b.trip_id where t.is_demo)
     or exists (select 1 from public.inquiries i join public.trips t on t.id = i.trip_id where t.is_demo) then
    raise exception 'Reset stopped: bookings, reviews or inquiries reference demo trips.';
  end if;

  if exists (
    select 1 from public.trip_images c join public.trips p on p.id = c.trip_id where p.is_demo and not c.is_demo
    union all
    select 1 from public.trip_itinerary_items c join public.trips p on p.id = c.trip_id where p.is_demo and not c.is_demo
    union all
    select 1 from public.trip_pickups c join public.trips p on p.id = c.trip_id where p.is_demo and not c.is_demo
    union all
    select 1 from public.trip_departures c join public.trips p on p.id = c.trip_id where p.is_demo and not c.is_demo
    union all
    select 1 from public.trip_extras c join public.trips p on p.id = c.trip_id where p.is_demo and not c.is_demo
    union all
    select 1 from public.offers c join public.trips p on p.id = c.trip_id where p.is_demo and not c.is_demo
    union all
    select 1 from public.content_sections c join public.content_pages p on p.id = c.page_id where p.is_demo and not c.is_demo
    union all
    select 1 from public.content_items c join public.content_sections s on s.id = c.section_id
      join public.content_pages p on p.id = s.page_id where (s.is_demo or p.is_demo) and not c.is_demo
    union all
    select 1 from public.navigation_items c join public.navigation_items p on p.id = c.parent_id where p.is_demo and not c.is_demo
    union all
    select 1 from public.blog_posts c left join public.trips t on t.id = c.trip_id
      left join public.destinations d on d.id = c.destination_id where not c.is_demo and (t.is_demo or d.is_demo)
    union all
    select 1 from public.faqs c left join public.faq_categories f on f.id = c.category_id
      left join public.trip_types t on t.id = c.trip_type_id where not c.is_demo and (f.is_demo or t.is_demo)
  ) then
    raise exception 'Reset stopped: non-demo rows depend on demo data. Adopt or reassign the parent records first.';
  end if;
end;
$$;

-- Delete explicitly marked children first. Remaining RESTRICT foreign keys also fail closed.
delete from public.navigation_items where is_demo;
delete from public.message_templates where is_demo;
delete from public.faqs where is_demo;
delete from public.faq_categories where is_demo;
delete from public.content_items where is_demo;
delete from public.content_sections where is_demo;
delete from public.content_pages where is_demo;
delete from public.blog_posts where is_demo;
delete from public.offers where is_demo;
delete from public.trip_images where is_demo;
delete from public.trip_itinerary_items where is_demo;
delete from public.trip_pickups where is_demo;
delete from public.trip_departures where is_demo;
delete from public.trip_extras where is_demo;
delete from public.trips where is_demo;
delete from public.destinations where is_demo;
delete from public.trip_types where is_demo;
delete from public.pickup_points where is_demo;

update public.site_settings set value_boolean = false where key = 'system.demo_data';
commit;
