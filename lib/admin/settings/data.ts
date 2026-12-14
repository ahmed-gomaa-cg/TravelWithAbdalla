import "server-only";
import { demoRows, getAdminSource, liveQuery } from "@/lib/admin/source";
import type { SiteSettingRow } from "@/lib/content/settings";

export type MediaOption = { id: string; label: string };
export type TemplateRow = {
  id: string;
  key: string;
  channel: "whatsapp" | "email";
  label_ar: string;
  body_ar: string;
  body_en: string | null;
  is_active: boolean;
  sort_order: number;
};

type MediaRow = { id: string; kind: string; external_url: string | null; alt_ar: string | null };

export async function loadSettingRows(): Promise<SiteSettingRow[]> {
  const source = await getAdminSource();
  if (source.mode === "demo") return [...demoRows<SiteSettingRow>(source, "site_settings")];
  const { data, error } = await liveQuery(source, "site_settings").select("key,value_text,value_ar,value_en,value_number,value_boolean,value_media_id");
  if (error) throw error;
  return (data ?? []) as SiteSettingRow[];
}

export async function loadMediaOptions(): Promise<MediaOption[]> {
  const source = await getAdminSource();
  let rows: MediaRow[];
  if (source.mode === "demo") {
    rows = [...demoRows<MediaRow>(source, "media_assets")];
  } else {
    const { data, error } = await liveQuery(source, "media_assets").select("id,kind,external_url,alt_ar").order("created_at", { ascending: false });
    if (error) throw error;
    rows = (data ?? []) as MediaRow[];
  }
  return rows.filter((row) => row.kind === "image" || row.kind === "logo").map((row) => ({ id: row.id, label: row.alt_ar || row.external_url || row.id }));
}

export async function loadTemplateRows(): Promise<TemplateRow[]> {
  const source = await getAdminSource();
  let rows: TemplateRow[];
  if (source.mode === "demo") {
    rows = [...demoRows<TemplateRow>(source, "message_templates")];
  } else {
    const { data, error } = await liveQuery(source, "message_templates").select("id,key,channel,label_ar,body_ar,body_en,is_active,sort_order");
    if (error) throw error;
    rows = (data ?? []) as TemplateRow[];
  }
  return rows.sort((a, b) => a.sort_order - b.sort_order);
}
