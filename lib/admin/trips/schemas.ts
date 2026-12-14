import { z } from "zod";

const uuid = z.string().uuid();
const nullableText = z.string().trim().max(8000).nullable();
const nullableShortText = z.string().trim().max(300).nullable();
const list = z.array(z.string().trim().min(1).max(500)).max(50);
const money = z.number().finite().min(0).max(10_000_000);

export const tripSchema = z.object({
  id: uuid.optional(),
  slug: z.string().trim().min(2).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  type_id: uuid,
  destination_id: uuid,
  title_ar: z.string().trim().min(1).max(300),
  title_en: nullableShortText,
  summary_ar: nullableText,
  summary_en: nullableText,
  description_ar: nullableText,
  description_en: nullableText,
  duration_days: z.number().int().min(1).max(365),
  duration_label_ar: nullableShortText,
  duration_label_en: nullableShortText,
  price_adult: money,
  price_child: money,
  child_free_under_age: z.number().int().min(0).max(17),
  deposit_percent: z.number().finite().min(0).max(100).nullable(),
  includes_ar: list,
  includes_en: list,
  excludes_ar: list,
  excludes_en: list,
  what_to_bring_ar: list,
  what_to_bring_en: list,
  cancellation_note_ar: nullableText,
  cancellation_note_en: nullableText,
  seo_title_ar: nullableShortText,
  seo_title_en: nullableShortText,
  seo_description_ar: nullableText,
  seo_description_en: nullableText,
  is_featured: z.boolean(),
  is_active: z.boolean(),
});

export const tripIdSchema = z.object({ id: uuid });
export const activeSchema = z.object({ id: uuid, is_active: z.boolean() });

export const itinerarySchema = z.object({
  trip_id: uuid,
  items: z.array(z.object({
    id: uuid.optional(),
    day_number: z.number().int().min(1).max(365),
    start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
    title_ar: z.string().trim().min(1).max(300),
    title_en: nullableShortText,
    description_ar: nullableText,
    description_en: nullableText,
  })).max(200),
});

export const pickupsSchema = z.object({
  trip_id: uuid,
  items: z.array(z.object({
    id: uuid.optional(),
    pickup_point_id: uuid,
    departure_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
    extra_price: money,
  })).max(100).superRefine((items, context) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (seen.has(item.pickup_point_id)) context.addIssue({ code: "custom", path: [index, "pickup_point_id"] });
      seen.add(item.pickup_point_id);
    });
  }),
});

export const extrasSchema = z.object({
  trip_id: uuid,
  items: z.array(z.object({
    id: uuid.optional(),
    name_ar: z.string().trim().min(1).max(300),
    name_en: nullableShortText,
    price: money,
    per_person: z.boolean(),
    is_active: z.boolean(),
  })).max(100),
});

export const imagesSchema = z.object({
  trip_id: uuid,
  items: z.array(z.object({
    id: uuid,
    url: z.string().url(),
    alt_ar: z.string().trim().min(1).max(500),
    alt_en: nullableShortText,
    is_illustrative: z.boolean(),
    sort_order: z.number().int().min(0),
    is_cover: z.boolean(),
  })).max(50).superRefine((items, context) => {
    if (items.filter((item) => item.is_cover).length > 1) context.addIssue({ code: "custom", path: ["is_cover"] });
  }),
});

export const imageUploadSchema = z.object({
  trip_id: uuid,
  file: z.instanceof(File).refine((file) => file.size > 0),
  alt_ar: z.string().trim().min(1).max(500),
  alt_en: nullableShortText,
  is_illustrative: z.boolean(),
  is_cover: z.boolean(),
  sort_order: z.number().int().min(0).max(1000),
});

export const imageDeleteSchema = z.object({ id: uuid, trip_id: uuid });
