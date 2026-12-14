"use server";

import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import { createAdminSessionClient } from "@/lib/supabase/admin-session";

const source = z.enum(["facebook", "whatsapp", "manual"]);
const reviewInput = z.object({
  id: z.string().uuid().optional(),
  trip_id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  rating: z.coerce.number().int().min(1).max(5),
  comment_source_locale: z.enum(["ar", "en"]),
  comment: z.string().trim().min(1).max(3000),
  source,
  photos: z.array(z.string().max(500)).default([]),
  is_approved: z.boolean().default(false),
}).superRefine((input, context) => {
  const prefix = `trips/${input.trip_id}/reviews/`;
  if (input.photos.some((path) => !path.startsWith(prefix))) context.addIssue({ code: "custom", message: "invalid_request", path: ["photos"] });
});

function reviewValues(input: z.infer<typeof reviewInput>) {
  return { trip_id: input.trip_id, name: input.name, rating: input.rating, comment_source_locale: input.comment_source_locale, comment_ar: input.comment_source_locale === "ar" ? input.comment : null, comment_en: input.comment_source_locale === "en" ? input.comment : null, source: input.source, photos: input.photos, is_approved: input.is_approved };
}

export const createReview = adminAction({ schema: reviewInput, role: "staff", paths: ["/admin/reviews"], publicPaths: ["/", "/trips"], handler: async (input) => {
  const db = await createAdminSessionClient();
  const { data, error } = await db.from("reviews").insert(reviewValues(input)).select("id").single();
  if (error) throw error;
  return data;
} });
export const updateReview = adminAction({ schema: reviewInput.safeExtend({ id: z.string().uuid() }), role: "staff", paths: ["/admin/reviews"], publicPaths: ["/", "/trips"], handler: async (input) => {
  const db = await createAdminSessionClient();
  const { data, error } = await db.from("reviews").update(reviewValues(input)).eq("id", input.id).select("id").single();
  if (error) throw error;
  return data;
} });
export const setReviewApproval = adminAction({ schema: z.object({ id: z.string().uuid(), approved: z.boolean() }), role: "staff", paths: ["/admin/reviews"], publicPaths: ["/", "/trips"], handler: async (input) => {
  const db = await createAdminSessionClient();
  const { error } = await db.from("reviews").update({ is_approved: input.approved }).eq("id", input.id);
  if (error) throw error;
  return input;
} });
export const deleteReview = adminAction({ schema: z.object({ id: z.string().uuid() }), role: "staff", paths: ["/admin/reviews"], publicPaths: ["/", "/trips"], handler: async (input) => {
  const db = await createAdminSessionClient();
  const { error } = await db.from("reviews").delete().eq("id", input.id);
  if (error) throw error;
  return input;
} });
