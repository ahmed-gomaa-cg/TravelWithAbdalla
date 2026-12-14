-- =============================================================================
-- Migration 4 of 8: owner-editable content, settings and templates.
--
-- Spec section 6 lists blog_posts, faqs, offers and site_settings. The human owner also
-- requires that everything routine (page text, branding, navigation, announcement, contact
-- details, deposit %, seat-hold hours, WhatsApp templates, feature visibility) is editable
-- by the site owner, so this file extends the spec MINIMALLY with:
--   media_assets, faq_categories, message_templates, content_pages / content_sections /
--   content_items, navigation_items
-- and makes site_settings a typed key/value table (see lib/content/settings-registry.json).
-- This is intentionally not a generic page builder: no HTML, JavaScript or CSS is stored.
-- Technical secrets (API keys, service credentials) are NEVER stored here; they stay in env.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- media_assets (logos and content images referenced by settings / pages)
-- ---------------------------------------------------------------------------
create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'image' constraint media_assets_kind_valid check (kind in ('image', 'logo', 'video')),
  -- Exactly one source: a Supabase Storage object, or an external / site-relative URL.
  storage_bucket text,
  storage_path text,
  external_url text constraint media_assets_external_url_format check (external_url is null or external_url ~ '^(https://|/)'),
  alt_ar text,
  alt_en text,
  is_decorative boolean not null default false,
  -- True for stock photos that do not show the real place/trip (must be disclosed in the UI).
  is_illustrative boolean not null default false,
  credit text,
  width integer constraint media_assets_width_positive check (width is null or width > 0),
  height integer constraint media_assets_height_positive check (height is null or height > 0),
  is_public boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint media_assets_single_source check (
    (storage_bucket is not null and storage_path is not null and external_url is null)
    or (storage_bucket is null and storage_path is null and external_url is not null)
  ),
  constraint media_assets_has_alt check (is_decorative or nullif(btrim(alt_ar), '') is not null)
);
comment on table public.media_assets is 'Reusable images (logo, share image, page images). Referenced by site_settings and content pages.';
create trigger media_assets_set_updated_at before update on public.media_assets
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- faq_categories / faqs
-- ---------------------------------------------------------------------------
create table public.faq_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique constraint faq_categories_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_ar text not null constraint faq_categories_name_ar_not_blank check (btrim(name_ar) <> ''),
  name_en text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger faq_categories_set_updated_at before update on public.faq_categories
  for each row execute function public.set_updated_at();

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.faq_categories (id) on delete set null,
  -- Optional: a question that belongs to one trip type landing page (e.g. day use).
  trip_type_id uuid references public.trip_types (id) on delete set null,
  question_ar text not null constraint faqs_question_ar_not_blank check (btrim(question_ar) <> ''),
  question_en text,
  answer_ar text not null constraint faqs_answer_ar_not_blank check (btrim(answer_ar) <> ''),
  answer_en text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index faqs_category_idx on public.faqs (category_id, sort_order);
create index faqs_trip_type_idx on public.faqs (trip_type_id);
create trigger faqs_set_updated_at before update on public.faqs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- blog_posts
-- ---------------------------------------------------------------------------
create table public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique constraint blog_posts_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title_ar text not null constraint blog_posts_title_ar_not_blank check (btrim(title_ar) <> ''),
  title_en text,
  excerpt_ar text,
  excerpt_en text,
  -- Plain text; a blank line starts a new paragraph. No HTML is stored.
  body_ar text not null default '',
  body_en text,
  cover_image_url text constraint blog_posts_cover_url_format check (cover_image_url is null or cover_image_url ~ '^(https://|/)'),
  cover_image_alt_ar text,
  cover_image_alt_en text,
  destination_id uuid references public.destinations (id) on delete set null,
  trip_id uuid references public.trips (id) on delete set null,
  seo_title_ar text,
  seo_title_en text,
  seo_description_ar text,
  seo_description_en text,
  is_published boolean not null default false,
  published_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint blog_posts_published_has_date check (not is_published or published_at is not null),
  constraint blog_posts_cover_has_alt check (cover_image_url is null or nullif(btrim(cover_image_alt_ar), '') is not null)
);
create index blog_posts_published_idx on public.blog_posts (is_published, published_at desc);
create trigger blog_posts_set_updated_at before update on public.blog_posts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- offers (time-bound discounts on a trip)
-- ---------------------------------------------------------------------------
create table public.offers (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  label_ar text not null constraint offers_label_ar_not_blank check (btrim(label_ar) <> ''),
  label_en text,
  discount_percent numeric(5, 2) not null constraint offers_discount_range check (discount_percent between 0 and 100),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint offers_period_valid check (ends_at > starts_at)
);
create index offers_trip_idx on public.offers (trip_id);
create index offers_period_idx on public.offers (is_active, starts_at, ends_at);
create trigger offers_set_updated_at before update on public.offers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- site_settings (typed key/value; one row per setting)
-- ---------------------------------------------------------------------------
-- value_type decides which value_* column is used (the others must be NULL). For number/boolean,
-- NULL uses the built-in default. NULL text/media explicitly clears the value; an empty English
-- part falls back to Arabic. Delete a row to restore its full built-in default.
-- ui_copy.* uses localized_text for bounded owner overrides over messages/*.json (plain text only).
-- is_public = true rows are readable by visitors (e.g. contact details, deposit %);
-- private rows (payment details, notification email) are staff/owner only.
create table public.site_settings (
  key text primary key
    constraint site_settings_key_format check (key ~ '^[a-z0-9_]+(\.[a-z0-9_]+)+$'),
  group_key text not null constraint site_settings_group_format check (group_key ~ '^[a-z0-9_]+$'),
  value_type text not null
    constraint site_settings_value_type_valid check (value_type in ('text', 'localized_text', 'number', 'boolean', 'media')),
  value_text text,
  value_ar text,
  value_en text,
  value_number numeric,
  value_boolean boolean,
  value_media_id uuid references public.media_assets (id) on delete set null,
  is_public boolean not null default false,
  label_ar text not null,
  label_en text,
  help_ar text,
  help_en text,
  sort_order integer not null default 0,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint site_settings_value_matches_type check (
    (value_type = 'text'
      and value_ar is null and value_en is null and value_number is null and value_boolean is null and value_media_id is null)
    or (value_type = 'localized_text'
      and value_text is null and value_number is null and value_boolean is null and value_media_id is null)
    or (value_type = 'number'
      and value_text is null and value_ar is null and value_en is null and value_boolean is null and value_media_id is null)
    or (value_type = 'boolean'
      and value_text is null and value_ar is null and value_en is null and value_number is null and value_media_id is null)
    or (value_type = 'media'
      and value_text is null and value_ar is null and value_en is null and value_number is null and value_boolean is null)
  )
);
comment on table public.site_settings is 'Owner-editable settings: contact, social, deposit %, seat-hold hours, announcement, feature visibility, branding. Secrets do NOT belong here.';
create index site_settings_group_idx on public.site_settings (group_key, sort_order);
create trigger site_settings_set_updated_at before update on public.site_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- message_templates (WhatsApp now, email later; Arabic + English bodies)
-- ---------------------------------------------------------------------------
create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  key text not null unique constraint message_templates_key_format check (key ~ '^[a-z0-9_]+(\.[a-z0-9_]+)+$'),
  channel text not null default 'whatsapp' constraint message_templates_channel_valid check (channel in ('whatsapp', 'email')),
  label_ar text not null,
  label_en text,
  body_ar text not null constraint message_templates_body_ar_not_blank check (btrim(body_ar) <> ''),
  body_en text,
  -- Placeholder names this template may use, written {name} in the body (validated in the app).
  placeholders text[] not null default '{}',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.message_templates is 'Owner-editable message texts (spec sections 5 and 7). Staff/owner read; owner edits.';
create trigger message_templates_set_updated_at before update on public.message_templates
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- content_pages -> content_sections -> content_items (bounded, not a page builder)
-- ---------------------------------------------------------------------------
create table public.content_pages (
  id uuid primary key default gen_random_uuid(),
  page_key text not null unique constraint content_pages_key_format check (page_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title_ar text not null constraint content_pages_title_ar_not_blank check (btrim(title_ar) <> ''),
  title_en text,
  seo_title_ar text,
  seo_title_en text,
  seo_description_ar text,
  seo_description_en text,
  og_media_id uuid references public.media_assets (id) on delete set null,
  is_published boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.content_pages is 'Owner-editable pages: home, about, groups, contact, policies. page_key is stable; titles and text are editable.';
create trigger content_pages_set_updated_at before update on public.content_pages
  for each row execute function public.set_updated_at();

create table public.content_sections (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.content_pages (id) on delete cascade,
  section_key text not null constraint content_sections_key_format check (section_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- Names which fixed front-end component renders the section (a developer-level choice).
  kind text not null constraint content_sections_kind_format check (kind ~ '^[a-z][a-z0-9_]*$'),
  eyebrow_ar text,
  eyebrow_en text,
  title_ar text,
  title_en text,
  -- Plain text; a blank line starts a new paragraph. No HTML is stored.
  body_ar text,
  body_en text,
  cta_label_ar text,
  cta_label_en text,
  cta_url text constraint content_sections_cta_url_format check (cta_url is null or cta_url ~ '^(/([^/].*)?|https://.+)$'),
  media_id uuid references public.media_assets (id) on delete set null,
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint content_sections_page_key_unique unique (page_id, section_key),
  constraint content_sections_cta_has_label check (cta_url is null or nullif(btrim(cta_label_ar), '') is not null)
);
create index content_sections_page_idx on public.content_sections (page_id, sort_order);
create trigger content_sections_set_updated_at before update on public.content_sections
  for each row execute function public.set_updated_at();

create table public.content_items (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.content_sections (id) on delete cascade,
  icon_key text,
  title_ar text not null constraint content_items_title_ar_not_blank check (btrim(title_ar) <> ''),
  title_en text,
  body_ar text,
  body_en text,
  url text constraint content_items_url_format check (url is null or url ~ '^(/([^/].*)?|https://.+)$'),
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index content_items_section_idx on public.content_items (section_id, sort_order);
create trigger content_items_set_updated_at before update on public.content_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- navigation_items (header / footer links: label, order, visibility)
-- ---------------------------------------------------------------------------
create table public.navigation_items (
  id uuid primary key default gen_random_uuid(),
  -- Where the link is rendered. Placements are layout slots in code; the links inside are data.
  placement text not null constraint navigation_items_placement_valid check (placement in ('header', 'footer_links', 'footer_policies')),
  parent_id uuid,
  label_ar text not null constraint navigation_items_label_ar_not_blank check (btrim(label_ar) <> ''),
  label_en text,
  -- Site path (starts with a single "/", without the /en prefix) or an https URL.
  href text not null constraint navigation_items_href_format check (href ~ '^(/([^/].*)?|https://.+)$'),
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  open_in_new_tab boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint navigation_items_not_own_parent check (parent_id is null or parent_id <> id),
  constraint navigation_items_id_placement_unique unique (id, placement),
  constraint navigation_items_parent_same_placement
    foreign key (parent_id, placement) references public.navigation_items (id, placement) on delete cascade
);
create index navigation_items_placement_idx on public.navigation_items (placement, sort_order);
create trigger navigation_items_set_updated_at before update on public.navigation_items
  for each row execute function public.set_updated_at();
