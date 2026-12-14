"use server";
import "server-only";
import { z } from "zod";
import { createAdminSessionClient } from "../../supabase/admin-session";
import { adminAction } from "../action";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const createSchema = z.object({ trip_id: z.string().uuid(), dates: z.array(date).min(1).max(90), capacity: z.number().int().positive(), end_offset_days: z.number().int().min(0).nullable(), price_adult_override: z.number().min(0).nullable(), price_child_override: z.number().min(0).nullable() });
export const createDepartures = adminAction({ schema: createSchema, role: "staff", paths: ["/admin/departures"], publicPaths: ["/trips"], handler: async (input) => { const db = await createAdminSessionClient(); const { data, error } = await db.rpc("admin_create_departures", { p_trip_id: input.trip_id, p_dates: input.dates, p_capacity: input.capacity, p_end_offset_days: input.end_offset_days, p_price_adult_override: input.price_adult_override, p_price_child_override: input.price_child_override }); if (error) throw error; return { created: data?.length ?? 0, skipped: input.dates.length - (data?.length ?? 0) }; } });
const updateSchema = z.object({ id: z.string().uuid(), capacity: z.number().int().positive(), end_date: date.nullable(), price_adult_override: z.number().min(0).nullable(), price_child_override: z.number().min(0).nullable() });
export const updateDeparture = adminAction({ schema: updateSchema, role: "staff", paths: ["/admin/departures"], publicPaths: ["/trips"], handler: async ({ id, ...values }) => { const db = await createAdminSessionClient(); const { error } = await db.from("trip_departures").update(values).eq("id", id); if (error) throw error; const { error: statusError } = await db.rpc("admin_set_departure_status", { p_departure_id: id, p_status: "open" }); if (statusError) throw statusError; return true; } });
const statusSchema = z.object({ id: z.string().uuid(), status: z.enum(["open", "closed", "cancelled"]) });
export const setDepartureStatus = adminAction({ schema: statusSchema, role: "staff", paths: ["/admin/departures"], publicPaths: ["/trips"], handler: async ({ id, status }) => { const db = await createAdminSessionClient(); const { error } = await db.rpc("admin_set_departure_status", { p_departure_id: id, p_status: status }); if (error) throw error; return true; } });
