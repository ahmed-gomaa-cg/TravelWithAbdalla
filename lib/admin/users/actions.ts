"use server";
import "server-only";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import { requireOwner } from "@/lib/admin/auth";
import { createAdminSessionClient } from "@/lib/supabase/admin-session";
import { inviteStaffUser } from "@/lib/admin/users/invite.server";
import { classifyProfileError, inviteSchema, localizeUserError, userRoles } from "@/lib/admin/users/model";
import copy from "@/messages/admin/users.json";

const rawInvite = adminAction({
  schema: inviteSchema,
  role: "owner",
  paths: ["/admin/users"],
  handler: async (input) => inviteStaffUser(input),
});

const rawRole = adminAction({
  schema: z.object({ id: z.uuid(), role: z.enum(userRoles) }),
  role: "owner",
  paths: ["/admin/users"],
  handler: async ({ id, role }) => {
    const db = await createAdminSessionClient();
    const { data, error } = await db.from("profiles").update({ role }).eq("id", id).select("id,role").single();
    if (error) throw classifyProfileError(error);
    return data;
  },
});

const rawActive = adminAction({
  schema: z.object({ id: z.uuid(), active: z.boolean() }),
  role: "owner",
  paths: ["/admin/users"],
  handler: async ({ id, active }) => {
    const me = await requireOwner();
    if (!active && me.mode === "live" && me.user.id === id) throw { code: "self_deactivate" };
    const db = await createAdminSessionClient();
    const { data, error } = await db.from("profiles").update({ is_active: active }).eq("id", id).select("id,is_active").single();
    if (error) throw classifyProfileError(error);
    return data;
  },
});

export async function inviteUser(input: unknown) {
  return localizeUserError(await rawInvite(input), copy.errors);
}

export async function setUserRole(input: unknown) {
  return localizeUserError(await rawRole(input), copy.errors);
}

export async function setUserActive(input: unknown) {
  return localizeUserError(await rawActive(input), copy.errors);
}
