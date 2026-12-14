"use server";
import "server-only";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { adminAction } from "@/lib/admin/action";
import { createAdminSessionClient } from "@/lib/supabase/admin-session";
import { uploadAdminImage } from "@/lib/admin/media-actions";
import { safeUrl } from "@/lib/public/catalog";
import { getSettingDefinition, validatorFor } from "@/lib/content/settings";
import { wouldCreateNavigationCycle } from "@/lib/admin/content/validation";

const plain = (max = 10000) => z.string().trim().max(max).refine((value) => !/[<>]/.test(value), "plain text only");
const url = z.string().trim().nullable().refine((value) => value === null || safeUrl(value) !== null, "invalid url");
const id = z.string().min(1).max(100);
const sort = z.number().int().min(0).max(100000);
const uuidOrId = z.string().min(1).max(100);
const publicPaths = ["/", "/about", "/groups", "/contact", "/policies/cancellation", "/policies/privacy", "/policies/terms"];
const allPublicPaths = [...publicPaths, "/blog", "/faq"];
const contentKinds = ["hero", "trip_list", "type_list", "destination_list", "reviews", "post_list", "feature_list", "text", "cta", "photo_list"] as const;

const postSchema = z.object({
  id: id.nullable(), slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), title_ar: plain(300).min(1), title_en: plain(300).nullable(),
  excerpt_ar: plain(2000).nullable(), excerpt_en: plain(2000).nullable(), body_ar: plain(50000), body_en: plain(50000).nullable(),
  cover_image_url: url, cover_image_alt_ar: plain(500).nullable(), cover_image_alt_en: plain(500).nullable(),
  destination_id: uuidOrId.nullable(), trip_id: uuidOrId.nullable(), seo_title_ar: plain(300).nullable(), seo_title_en: plain(300).nullable(),
  seo_description_ar: plain(1000).nullable(), seo_description_en: plain(1000).nullable(), is_published: z.boolean(), published_at: z.string().datetime().nullable(),
});
const categorySchema = z.object({ id: id.nullable(), slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), name_ar: plain(300).min(1), name_en: plain(300).nullable(), sort_order: sort, is_active: z.boolean() });
const faqSchema = z.object({ id: id.nullable(), category_id: uuidOrId.nullable(), trip_type_id: uuidOrId.nullable(), question_ar: plain(1000).min(1), question_en: plain(1000).nullable(), answer_ar: plain(10000).min(1), answer_en: plain(10000).nullable(), sort_order: sort, is_active: z.boolean() });
const pageSchema = z.object({ id: id, title_ar: plain(300).min(1), title_en: plain(300).nullable(), seo_title_ar: plain(300).nullable(), seo_title_en: plain(300).nullable(), seo_description_ar: plain(1000).nullable(), seo_description_en: plain(1000).nullable(), og_media_id: uuidOrId.nullable(), is_published: z.boolean() });
const sectionSchema = z.object({
  id: id.nullable(), page_id: id, section_key: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), kind: z.enum(contentKinds),
  eyebrow_ar: plain(1000).nullable(), eyebrow_en: plain(1000).nullable(), title_ar: plain(1000).nullable(), title_en: plain(1000).nullable(),
  body_ar: plain(20000).nullable(), body_en: plain(20000).nullable(), cta_label_ar: plain(500).nullable(), cta_label_en: plain(500).nullable(),
  cta_url: url, media_id: uuidOrId.nullable(), sort_order: sort, is_visible: z.boolean(),
});
const itemSchema = z.object({ id: id.nullable(), section_id: id, icon_key: z.string().trim().max(100).nullable(), title_ar: plain(1000).min(1), title_en: plain(1000).nullable(), body_ar: plain(10000).nullable(), body_en: plain(10000).nullable(), url, sort_order: sort, is_visible: z.boolean() });
const navigationSchema = z.object({ id: id.nullable(), placement: z.enum(["header", "footer_links", "footer_policies"]), parent_id: id.nullable(), label_ar: plain(300).min(1), label_en: plain(300).nullable(), href: z.string().trim().refine((value) => safeUrl(value) !== null, "invalid url"), sort_order: sort, is_visible: z.boolean(), open_in_new_tab: z.boolean() });
const announcementSchema = z.object({ enabled: z.boolean(), text: z.object({ ar: plain(2000).nullable(), en: plain(2000).nullable() }), link_url: url });
const mediaSchema = z.object({ id: id.nullable(), kind: z.enum(["image", "logo", "video"]), external_url: z.string().trim().refine((value) => safeUrl(value) !== null, "invalid url"), alt_ar: plain(500).nullable(), alt_en: plain(500).nullable(), is_decorative: z.boolean(), is_illustrative: z.boolean(), credit: plain(500).nullable(), is_public: z.boolean() });
const imageUploadSchema = z.object({ file: z.instanceof(File), prefix: z.enum(["blog", "media"]) });

async function dbClient() { return createAdminSessionClient(); }
async function saveRow(table: string, input: Record<string, unknown>) {
  const db = await dbClient();
  const { id: rowId, ...values } = input;
  if (rowId) {
    const { data, error } = await db.from(table).update(values).eq("id", rowId).select().single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await db.from(table).insert(values).select().single();
  if (error) throw error;
  return data;
}

export const saveBlogPost = adminAction({ schema: postSchema, role: "owner", paths: ["/admin/content/blog"], publicPaths: ["/blog"], handler: async (input) => saveRow("blog_posts", input) });
export const deleteBlogPost = adminAction({ schema: z.object({ id }), role: "owner", paths: ["/admin/content/blog"], publicPaths: ["/blog"], handler: async ({ id: rowId }) => { const db = await dbClient(); const { error } = await db.from("blog_posts").delete().eq("id", rowId); if (error) throw error; return rowId; } });
export const saveFaqCategory = adminAction({ schema: categorySchema, role: "owner", paths: ["/admin/content/faqs"], publicPaths: ["/faq"], handler: async (input) => saveRow("faq_categories", input) });
export const deleteFaqCategory = adminAction({ schema: z.object({ id }), role: "owner", paths: ["/admin/content/faqs"], publicPaths: ["/faq"], handler: async ({ id: rowId }) => { const db = await dbClient(); const { error } = await db.from("faq_categories").delete().eq("id", rowId); if (error) throw error; return rowId; } });
export const saveFaq = adminAction({ schema: faqSchema, role: "owner", paths: ["/admin/content/faqs"], publicPaths: ["/faq"], handler: async (input) => saveRow("faqs", input) });
export const deleteFaq = adminAction({ schema: z.object({ id }), role: "owner", paths: ["/admin/content/faqs"], publicPaths: ["/faq"], handler: async ({ id: rowId }) => { const db = await dbClient(); const { error } = await db.from("faqs").delete().eq("id", rowId); if (error) throw error; return rowId; } });
export const saveContentPage = adminAction({ schema: pageSchema, role: "owner", paths: ["/admin/content/pages"], publicPaths, handler: async (input) => saveRow("content_pages", input) });
export const saveContentSection = adminAction({ schema: sectionSchema, role: "owner", paths: ["/admin/content/pages"], publicPaths, handler: async (input) => saveRow("content_sections", input) });
export const deleteContentSection = adminAction({ schema: z.object({ id }), role: "owner", paths: ["/admin/content/pages"], publicPaths, handler: async ({ id: rowId }) => { const db = await dbClient(); const { error } = await db.from("content_sections").delete().eq("id", rowId); if (error) throw error; return rowId; } });
export const saveContentItem = adminAction({ schema: itemSchema, role: "owner", paths: ["/admin/content/pages"], publicPaths, handler: async (input) => saveRow("content_items", input) });
export const deleteContentItem = adminAction({ schema: z.object({ id }), role: "owner", paths: ["/admin/content/pages"], publicPaths, handler: async ({ id: rowId }) => { const db = await dbClient(); const { error } = await db.from("content_items").delete().eq("id", rowId); if (error) throw error; return rowId; } });
export const reorderContent = adminAction({ schema: z.object({ table: z.enum(["content_sections", "content_items", "faq_categories", "faqs", "navigation_items"]), ids: z.array(id).min(1).max(200) }), role: "owner", paths: ["/admin/content/pages", "/admin/content/faqs", "/admin/content/navigation"], publicPaths, handler: async ({ table, ids }) => { const db = await dbClient(); for (const [index, rowId] of ids.entries()) { const { error } = await db.from(table).update({ sort_order: (index + 1) * 10 }).eq("id", rowId); if (error) throw error; } return ids; } });

export const saveNavigation = adminAction({ schema: navigationSchema, role: "owner", paths: ["/admin/content/navigation"], publicPaths, handler: async (input) => {
  const db = await dbClient();
  const { data: rows, error: readError } = await db.from("navigation_items").select("id,parent_id,placement");
  if (readError) throw readError;
  const samePlacement = (rows ?? []).filter((row: { placement: string }) => row.placement === input.placement) as { id: string; parent_id: string | null }[];
  if (input.parent_id && !samePlacement.some((row) => row.id === input.parent_id)) throw { code: "invalid_request" };
  if (wouldCreateNavigationCycle(samePlacement, input.id, input.parent_id)) throw { code: "invalid_request" };
  const saved = await saveRow("navigation_items", input);
  revalidatePath("/", "layout");
  return saved;
} });
export const deleteNavigation = adminAction({ schema: z.object({ id }), role: "owner", paths: ["/admin/content/navigation"], publicPaths, handler: async ({ id: rowId }) => { const db = await dbClient(); const { error } = await db.from("navigation_items").delete().eq("id", rowId); if (error) throw error; return rowId; } });

export const saveAnnouncement = adminAction({ schema: announcementSchema, role: "owner", paths: ["/admin/content/announcement"], publicPaths: allPublicPaths, handler: async (input) => {
  const values = [["announcement.enabled", input.enabled], ["announcement.text", input.text], ["announcement.link_url", input.link_url]] as const;
  const db = await dbClient();
  for (const [key, value] of values) {
    const definition = getSettingDefinition(key);
    if (!definition || !validatorFor(definition).safeParse(value).success) throw { code: "invalid_request" };
    let update: Record<string, unknown>;
    if (definition.type === "boolean") update = { value_boolean: value };
    else if (definition.type === "localized_text") { const text = value as { ar: string | null; en: string | null }; update = { value_ar: text.ar, value_en: text.en }; }
    else update = { value_text: value };
    const { error } = await db.from("site_settings").update(update).eq("key", key);
    if (error) throw error;
  }
  revalidatePath("/", "layout");
  return input;
} });

export const saveMedia = adminAction({ schema: mediaSchema, role: "owner", paths: ["/admin/content/media"], publicPaths: allPublicPaths, handler: async (input) => { const saved = await saveRow("media_assets", input); revalidatePath("/", "layout"); return saved; } });
export const uploadContentImageAction = adminAction({ schema: imageUploadSchema, role: "owner", paths: ["/admin/content/blog", "/admin/content/media"], publicPaths: allPublicPaths, handler: async ({ file, prefix }) => {
  const form = new FormData(); form.set("prefix", prefix); form.set("file", file);
  const uploaded = await uploadAdminImage(form);
  if (!uploaded.ok) throw { code: "invalid_request" };
  const db = await dbClient();
  revalidatePath("/", "layout");
  return { path: uploaded.path, url: db.storage.from("public-media").getPublicUrl(uploaded.path).data.publicUrl };
} });
export async function uploadContentImage(input: { file: File; prefix: "blog" | "media" }) { return uploadContentImageAction(input); }

export const deleteMedia = adminAction({ schema: z.object({ id }), role: "owner", paths: ["/admin/content/media"], publicPaths: allPublicPaths, handler: async ({ id: mediaId }) => {
  const db = await dbClient();
  const { data: media, error: mediaError } = await db.from("media_assets").select("external_url,storage_bucket,storage_path").eq("id", mediaId).single();
  if (mediaError) throw mediaError;
  const externalUrl = media?.external_url as string | null;
  const checks = await Promise.all([
    db.from("site_settings").select("key").eq("value_media_id", mediaId),
    db.from("content_pages").select("id").eq("og_media_id", mediaId),
    db.from("content_sections").select("id").eq("media_id", mediaId),
    db.from("blog_posts").select("id").eq("cover_image_url", externalUrl ?? "__missing_media_url__"),
  ]);
  const failed = checks.find((result) => result.error);
  if (failed?.error) throw failed.error;
  if (checks.some((result) => (result.data ?? []).length > 0)) throw { code: "23503" };
  const { error } = await db.from("media_assets").delete().eq("id", mediaId);
  if (error) throw error;
  if (media?.storage_bucket && media?.storage_path) await db.storage.from(String(media.storage_bucket)).remove([String(media.storage_path)]);
  revalidatePath("/", "layout");
  return mediaId;
} });
