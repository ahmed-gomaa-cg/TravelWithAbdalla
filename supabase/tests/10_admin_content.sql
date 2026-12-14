-- Content module contract: bounded kinds, URL constraints, and reference indexes.
\set ON_ERROR_STOP on
begin;
\ir _helpers.sql
\ir _fixtures.sql

select tap.ok(to_regclass('public.blog_posts_status_date_idx') is not null, 'blog moderation index exists');
select tap.ok(to_regclass('public.content_sections_media_idx') is not null, 'section media reference index exists');
select tap.ok(to_regclass('public.site_settings_media_idx') is not null, 'settings media reference index exists');
select tap.throws($$insert into public.content_sections (page_id, section_key, kind, cta_url) values ('ff00000f-0000-4000-8000-000000000001', 'bad-url', 'text', 'javascript:alert(1)')$$, '23514', 'section URL constraint rejects script URLs');
select tap.throws($$insert into public.navigation_items (placement, label_ar, href) values ('header', 'x', '//evil.example')$$, '23514', 'navigation URL constraint rejects protocol-relative URLs');
select tap.throws($$insert into public.blog_posts (slug, title_ar, body_ar, cover_image_url) values ('bad-cover', 'x', 'x', 'javascript:alert(1)')$$, '23514', 'blog cover constraint rejects script URLs');

-- Anonymous visitors cannot write any content table.
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select tap.throws($$insert into public.content_pages (page_key, title_ar) values ('tap-anon-page', 'x')$$, '42501', 'anon cannot insert content pages');
select tap.throws($$delete from public.blog_posts where id = 'ff00000e-0000-4000-8000-000000000001'$$, '42501', 'anon cannot delete blog posts');
reset role;

-- Staff can read public content but cannot mutate owner-only content tables.
select tap.set_claims('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select tap.affected($$update public.blog_posts set title_ar = 'staff edit' where id = 'ff00000e-0000-4000-8000-000000000001'$$, 0, 'staff cannot update blog posts');
select tap.affected($$update public.content_pages set title_ar = 'staff edit' where id = 'ff00000f-0000-4000-8000-000000000001'$$, 0, 'staff cannot update content pages');
select tap.affected($$delete from public.navigation_items where id = 'ff000011-0000-4000-8000-000000000001'$$, 0, 'staff cannot delete navigation items');
reset role;

-- Owners have write access to each principal content surface.
select tap.set_claims('00000000-0000-4000-8000-0000000000a1');
set local role authenticated;
select tap.affected($$update public.blog_posts set title_ar = 'owner edit' where id = 'ff00000e-0000-4000-8000-000000000001'$$, 1, 'owner can update blog posts');
select tap.affected($$update public.content_pages set title_ar = 'owner edit' where id = 'ff00000f-0000-4000-8000-000000000001'$$, 1, 'owner can update content pages');
select tap.affected($$update public.navigation_items set label_ar = 'owner edit' where id = 'ff000011-0000-4000-8000-000000000001'$$, 1, 'owner can update navigation items');
reset role;

rollback;
