import { blog_posts } from "../../../supabase/seed/demo-data.mjs";

export type DemoContentPost = {
  id: string;
  slug: string;
  title_ar: string;
  title_en: string | null;
  excerpt_ar: string | null;
  excerpt_en: string | null;
  body_ar: string;
  body_en: string | null;
  cover_image_url: string | null;
  cover_image_alt_ar: string | null;
  cover_image_alt_en: string | null;
  destination_id: string | null;
  trip_id: string | null;
  seo_title_ar: string | null;
  seo_title_en: string | null;
  seo_description_ar: string | null;
  seo_description_en: string | null;
  is_published: boolean;
  published_at: string | null;
};

export const demoBlogPosts = blog_posts as DemoContentPost[];
