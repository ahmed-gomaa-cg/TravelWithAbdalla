import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createAdminSessionClient } from "../supabase/admin-session";
import { requireStaff, type AppRole } from "./auth";
import { destinations, trip_types, pickup_points, trips, trip_images, trip_itinerary_items, trip_pickups, trip_departures, trip_extras, faq_categories, faqs, content_pages, content_sections, content_items, navigation_items, media_assets, site_settings, message_templates } from "../../supabase/seed/demo-data.mjs";
import { demoBookings, demoPayments, demoReviews, demoInquiries } from "./demo/fixtures";

export type AdminTables = Record<string, readonly unknown[]>;
export type AdminSource = { mode: "live"; db: SupabaseClient; user: User; role: AppRole } | { mode: "demo"; tables: AdminTables; role: AppRole };
const demoTables: AdminTables = {
  destinations, trip_types, pickup_points, trips, trip_images, trip_itinerary_items, trip_pickups,
  trip_departures, trip_extras, faq_categories, faqs, content_pages, content_sections, content_items,
  navigation_items, media_assets, site_settings, message_templates, bookings: demoBookings, payments: demoPayments,
  reviews: demoReviews, inquiries: demoInquiries,
};
export function demoRows<T = unknown>(source: Extract<AdminSource, { mode: "demo" }>, table: string): readonly T[] { return (source.tables[table] ?? []) as readonly T[]; }
export function liveQuery(source: Extract<AdminSource, { mode: "live" }>, table: string) { return source.db.from(table); }
export async function getAdminSource(): Promise<AdminSource> {
  const identity = await requireStaff();
  if (identity.mode === "demo") return { mode: "demo", tables: demoTables, role: identity.role };
  const db = await createAdminSessionClient();
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user || user.id !== identity.user.id) throw new Error("Admin session is no longer valid");
  return { mode: "live", db, user, role: identity.role };
}
