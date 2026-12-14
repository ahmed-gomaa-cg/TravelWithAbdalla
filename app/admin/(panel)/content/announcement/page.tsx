import { getAdminTranslations } from "@/lib/admin/messages";
import { requireOwner } from "@/lib/admin/auth";
import { readAdminTable } from "@/lib/admin/content/data";
import { contentLabels } from "@/lib/admin/content/messages";
import { getSettingDefinition, rowToValue, type SiteSettingRow } from "@/lib/content/settings";
import { PageHeader } from "@/components/admin/ui";
import { AnnouncementEditor } from "@/components/admin/content/ContentForms";

export default async function AnnouncementPage() {
  await requireOwner(); const t = await getAdminTranslations("Admin.content"); const labels = contentLabels(t); const rows = await readAdminTable<SiteSettingRow>("site_settings"); const byKey = new Map(rows.map((row) => [row.key, row]));
  const read = (key: string) => { const definition = getSettingDefinition(key); const row = byKey.get(key); return definition && row ? rowToValue(definition, row) : null; };
  return <><PageHeader title={t("announcement")} description={t("description")} /><AnnouncementEditor labels={labels} initial={{ enabled: Boolean(read("announcement.enabled")), text: (read("announcement.text") as { ar: string | null; en: string | null } | null) ?? { ar: null, en: null }, link_url: (read("announcement.link_url") as string | null) ?? null }}/></>;
}
