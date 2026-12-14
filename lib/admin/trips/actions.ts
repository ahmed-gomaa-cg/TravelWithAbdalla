"use server";
import "server-only";
import { revalidatePath } from "next/cache";
import { createAdminSessionClient } from "../../supabase/admin-session";
import { adminAction } from "../action";
import { uploadAdminImage } from "../media-actions";
import tripsMessages from "../../../messages/admin/trips.json";
import { publicPathsForTrip } from "./model";
import {
  activeSchema,
  extrasSchema,
  imageDeleteSchema,
  imageUploadSchema,
  imagesSchema,
  itinerarySchema,
  pickupsSchema,
  tripIdSchema,
  tripSchema,
} from "./schemas";

const adminPaths = ["/admin/trips"];
const publicPaths = ["/", "/trips", "/en/trips", "/day-use", "/en/day-use", "/yachts", "/en/yachts", "/packages", "/en/packages", "/sightseeing", "/en/sightseeing"];

type Db = Awaited<ReturnType<typeof createAdminSessionClient>>;
type ChildRow = { id?: string };

async function revalidateTrip(db: Db, trip: { slug: string; type_id: string; destination_id: string }) {
  const [typeResult, destinationResult] = await Promise.all([
    db.from("trip_types").select("slug").eq("id", trip.type_id).maybeSingle(),
    db.from("destinations").select("slug").eq("id", trip.destination_id).maybeSingle(),
  ]);
  if (typeResult.error) throw typeResult.error;
  if (destinationResult.error) throw destinationResult.error;
  for (const path of publicPathsForTrip(trip.slug, typeResult.data?.slug, destinationResult.data?.slug)) revalidatePath(path);
}

async function syncChildRows<T extends ChildRow>(
  db: Db,
  table: string,
  tripId: string,
  items: readonly T[],
  values: (item: T, sortOrder: number) => Record<string, unknown>,
) {
  const currentResult = await db.from(table).select("id").eq("trip_id", tripId);
  if (currentResult.error) throw currentResult.error;
  const requested = new Set(items.flatMap((item) => item.id ? [item.id] : []));
  const removed = (currentResult.data ?? []).map((row) => row.id as string).filter((id) => !requested.has(id));
  if (removed.length) {
    const deleted = await db.from(table).delete().eq("trip_id", tripId).in("id", removed);
    if (deleted.error) throw deleted.error;
  }
  for (const [index, item] of items.entries()) {
    const row = { trip_id: tripId, sort_order: index, ...values(item, index) };
    if (item.id) {
      const updated = await db.from(table).update(row).eq("id", item.id).eq("trip_id", tripId);
      if (updated.error) throw updated.error;
    } else {
      const inserted = await db.from(table).insert(row);
      if (inserted.error) throw inserted.error;
    }
  }
}

export const saveTrip = adminAction({
  schema: tripSchema,
  role: "staff",
  paths: adminPaths,
  publicPaths,
  handler: async (input) => {
    const db = await createAdminSessionClient();
    const { id, ...values } = input;
    let previous: { slug: string; type_id: string; destination_id: string } | null = null;
    if (id) {
      const previousResult = await db.from("trips").select("slug,type_id,destination_id").eq("id", id).single();
      if (previousResult.error) throw previousResult.error;
      previous = previousResult.data;
    }
    const result = id
      ? await db.from("trips").update(values).eq("id", id).select("id,slug,type_id,destination_id").single()
      : await db.from("trips").insert(values).select("id,slug,type_id,destination_id").single();
    if (result.error) throw result.error;
    if (previous) await revalidateTrip(db, previous);
    await revalidateTrip(db, result.data);
    return { id: result.data.id as string };
  },
});

export const saveItinerary = adminAction({
  schema: itinerarySchema,
  role: "staff",
  paths: adminPaths,
  publicPaths,
  handler: async ({ trip_id, items }) => {
    const db = await createAdminSessionClient();
    await syncChildRows(db, "trip_itinerary_items", trip_id, items, (item) => ({
      day_number: item.day_number,
      start_time: item.start_time,
      title_ar: item.title_ar,
      title_en: item.title_en,
      description_ar: item.description_ar,
      description_en: item.description_en,
    }));
    return true;
  },
});

export const savePickups = adminAction({
  schema: pickupsSchema,
  role: "staff",
  paths: adminPaths,
  publicPaths,
  handler: async ({ trip_id, items }) => {
    const db = await createAdminSessionClient();
    await syncChildRows(db, "trip_pickups", trip_id, items, (item) => ({
      pickup_point_id: item.pickup_point_id,
      departure_time: item.departure_time,
      extra_price: item.extra_price,
    }));
    return true;
  },
});

export const saveExtras = adminAction({
  schema: extrasSchema,
  role: "staff",
  paths: adminPaths,
  publicPaths,
  handler: async ({ trip_id, items }) => {
    const db = await createAdminSessionClient();
    await syncChildRows(db, "trip_extras", trip_id, items, (item) => ({
      name_ar: item.name_ar,
      name_en: item.name_en,
      price: item.price,
      per_person: item.per_person,
      is_active: item.is_active,
    }));
    return true;
  },
});

export const saveImages = adminAction({
  schema: imagesSchema,
  role: "staff",
  paths: adminPaths,
  publicPaths,
  handler: async ({ trip_id, items }) => {
    const db = await createAdminSessionClient();
    const cleared = await db.from("trip_images").update({ is_cover: false }).eq("trip_id", trip_id);
    if (cleared.error) throw cleared.error;
    for (const item of items) {
      const { id, ...values } = item;
      const updated = await db.from("trip_images").update(values).eq("id", id).eq("trip_id", trip_id);
      if (updated.error) throw updated.error;
    }
    return true;
  },
});

const uploadTripImageAction = adminAction({
  schema: imageUploadSchema,
  role: "staff",
  paths: adminPaths,
  publicPaths,
  handler: async (input) => {
    const upload = new FormData();
    upload.set("prefix", `trips/${input.trip_id}`);
    upload.set("file", input.file);
    const uploaded = await uploadAdminImage(upload);
    if (!uploaded.ok) throw { code: "upload_failed" };
    const db = await createAdminSessionClient();
    const url = db.storage.from("public-media").getPublicUrl(uploaded.path).data.publicUrl;
    if (input.is_cover) {
      const cleared = await db.from("trip_images").update({ is_cover: false }).eq("trip_id", input.trip_id);
      if (cleared.error) throw cleared.error;
    }
    const inserted = await db.from("trip_images").insert({
      trip_id: input.trip_id,
      url,
      alt_ar: input.alt_ar,
      alt_en: input.alt_en,
      is_illustrative: input.is_illustrative,
      sort_order: input.sort_order,
      is_cover: input.is_cover,
    }).select("id").single();
    if (inserted.error) throw inserted.error;
    return { id: inserted.data.id as string };
  },
});

export async function uploadTripImage(formData: FormData) {
  const file = formData.get("file");
  return uploadTripImageAction({
    trip_id: String(formData.get("trip_id") ?? ""),
    file,
    alt_ar: String(formData.get("alt_ar") ?? ""),
    alt_en: String(formData.get("alt_en") ?? "").trim() || null,
    is_illustrative: formData.get("is_illustrative") === "true",
    is_cover: formData.get("is_cover") === "true",
    sort_order: Number(formData.get("sort_order")),
  });
}

function storagePath(url: string): string | null {
  try {
    const marker = "/storage/v1/object/public/public-media/";
    const pathname = new URL(url).pathname;
    const index = pathname.indexOf(marker);
    return index < 0 ? null : decodeURIComponent(pathname.slice(index + marker.length));
  } catch {
    return null;
  }
}

export const deleteTripImage = adminAction({
  schema: imageDeleteSchema,
  role: "staff",
  paths: adminPaths,
  publicPaths,
  handler: async ({ id, trip_id }) => {
    const db = await createAdminSessionClient();
    const selected = await db.from("trip_images").select("url").eq("id", id).eq("trip_id", trip_id).single();
    if (selected.error) throw selected.error;
    const deleted = await db.from("trip_images").delete().eq("id", id).eq("trip_id", trip_id);
    if (deleted.error) throw deleted.error;
    const path = storagePath(selected.data.url);
    if (path) await db.storage.from("public-media").remove([path]);
    return true;
  },
});

export const setTripActive = adminAction({
  schema: activeSchema,
  role: "staff",
  paths: adminPaths,
  publicPaths,
  handler: async ({ id, is_active }) => {
    const db = await createAdminSessionClient();
    const updated = await db.from("trips").update({ is_active }).eq("id", id).select("slug,type_id,destination_id").single();
    if (updated.error) throw updated.error;
    await revalidateTrip(db, updated.data);
    return true;
  },
});

export const duplicateTrip = adminAction({
  schema: tripIdSchema,
  role: "staff",
  paths: adminPaths,
  publicPaths,
  handler: async ({ id }) => {
    const db = await createAdminSessionClient();
    const duplicated = await db.rpc("admin_duplicate_trip", { p_trip_id: id });
    if (duplicated.error) throw duplicated.error;
    return { id: duplicated.data as string };
  },
});

const deleteTripAction = adminAction({
  schema: tripIdSchema,
  role: "staff",
  paths: adminPaths,
  publicPaths,
  handler: async ({ id }) => {
    const db = await createAdminSessionClient();
    const tripResult = await db.from("trips").select("slug,type_id,destination_id").eq("id", id).single();
    if (tripResult.error) throw tripResult.error;
    const bookings = await db.from("bookings").select("id", { count: "exact", head: true }).eq("trip_id", id);
    if (bookings.error) throw bookings.error;
    if ((bookings.count ?? 0) > 0) throw { code: "trip_has_bookings" };
    const deleted = await db.from("trips").delete().eq("id", id);
    if (deleted.error) throw deleted.error;
    await revalidateTrip(db, tripResult.data);
    return true;
  },
});

export async function deleteTrip(input: { id: string }) {
  const result = await deleteTripAction(input);
  if (!result.ok && ["trip_has_bookings", "23503"].includes(result.code ?? "")) {
    return { ...result, error: tripsMessages.deleteBookedError };
  }
  return result;
}
