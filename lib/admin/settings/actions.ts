"use server";
import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import { requireOwner } from "@/lib/admin/auth";
import { createAdminSessionClient } from "@/lib/supabase/admin-session";
import { getSettingDefinition } from "@/lib/content/settings";
import { isManagedSetting, sameValue, settingRow, validateSave } from "@/lib/admin/settings/model";
import { checkTemplateBody, isKnownTemplateKey } from "@/lib/admin/settings/templates-model";

const invalid = () => ({ code: "invalid_request" });
/** Every public page, both locales and the shared layout, so a change shows up everywhere at once. */
const refreshPublicSite = () => revalidatePath("/", "layout");

function managedDefinition(key: string) {
  const definition = getSettingDefinition(key);
  if (!definition || !isManagedSetting(definition)) throw invalid();
  return definition;
}

export const saveSetting = adminAction({
  schema: z.object({ key: z.string().min(3).max(100), value: z.unknown() }),
  role: "owner",
  paths: ["/admin/settings"],
  publicPaths: ["/", "/en"],
  handler: async ({ key, value }) => {
    const definition = managedDefinition(key);
    const checked = validateSave(definition, value);
    if (!checked.ok) throw invalid();
    const identity = await requireOwner();
    const db = await createAdminSessionClient();
    const { error } = await db.from("site_settings").upsert(settingRow(definition, checked.value, identity.mode === "live" ? identity.user.id : null), { onConflict: "key" });
    if (error) throw error;
    refreshPublicSite();
    return { key, value: checked.value, saved: !sameValue(checked.value, definition.defaultValue) };
  },
});

export const resetSetting = adminAction({
  schema: z.object({ key: z.string().min(3).max(100) }),
  role: "owner",
  paths: ["/admin/settings"],
  publicPaths: ["/", "/en"],
  handler: async ({ key }) => {
    const definition = managedDefinition(key);
    const db = await createAdminSessionClient();
    const { error } = await db.from("site_settings").delete().eq("key", key);
    if (error) throw error;
    refreshPublicSite();
    return { key, value: definition.defaultValue };
  },
});

export const saveTemplate = adminAction({
  schema: z.object({ key: z.string().min(3).max(100), body_ar: z.string().max(10000), body_en: z.string().max(10000).nullable(), is_active: z.boolean() }),
  role: "owner",
  paths: ["/admin/settings/templates", "/admin/bookings"],
  handler: async ({ key, body_ar, body_en, is_active }) => {
    if (!isKnownTemplateKey(key)) throw invalid();
    if (checkTemplateBody(key, body_ar, true).length || (body_en !== null && checkTemplateBody(key, body_en, false).length)) throw invalid();
    const db = await createAdminSessionClient();
    const { data, error } = await db.from("message_templates").update({ body_ar: body_ar.trim(), body_en: body_en?.trim() || null, is_active }).eq("key", key).select("key").single();
    if (error) throw error;
    return data;
  },
});
