-- Content module hardening: indexes used by owner moderation and reference checks.
-- All content writes remain owner-only through the policies in the access migration.
create index if not exists blog_posts_status_date_idx on public.blog_posts (is_published, published_at desc);
create index if not exists content_pages_public_idx on public.content_pages (is_published, page_key);
create index if not exists content_sections_media_idx on public.content_sections (media_id) where media_id is not null;
create index if not exists content_pages_og_media_idx on public.content_pages (og_media_id) where og_media_id is not null;
create index if not exists site_settings_media_idx on public.site_settings (value_media_id) where value_media_id is not null;
