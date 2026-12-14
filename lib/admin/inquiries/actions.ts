"use server";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import { createAdminSessionClient } from "@/lib/supabase/admin-session";

export const updateInquiry = adminAction({ schema: z.object({ id: z.string().uuid(), status: z.enum(["new", "contacted", "closed"]), admin_notes: z.string().trim().max(3000).nullable() }), role: "owner", paths: ["/admin/inquiries"], handler: async (input) => { const db = await createAdminSessionClient(); const { data, error } = await db.from("inquiries").update({ status: input.status, admin_notes: input.admin_notes || null }).eq("id", input.id).select("id").single(); if (error) throw error; return data; } });
