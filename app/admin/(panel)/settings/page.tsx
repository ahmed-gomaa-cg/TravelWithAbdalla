import Link from "next/link";
import { getAdminTranslations } from "@/lib/admin/messages";
import { requireOwner } from "@/lib/admin/auth";
import { loadMediaOptions, loadSettingRows } from "@/lib/admin/settings/data";
import { groupedDefinitions, settingEntry } from "@/lib/admin/settings/model";
import { PageHeader } from "@/components/admin/ui";
import { SettingsEditor, type SettingGroupView } from "@/components/admin/settings/SettingsEditor";

const collapsedByDefault = new Set(["ui_copy", "system"]);

export default async function SettingsPage() {
  await requireOwner();
  const t = await getAdminTranslations("Admin.settings");
  const ui = t.raw("ui") as Record<string, string>;
  const names = t.raw("groups") as Record<string, string>;
  const hints = t.raw("groupHints") as Record<string, string>;
  const [rows, media] = await Promise.all([loadSettingRows(), loadMediaOptions()]);
  const rowByKey = new Map(rows.map((row) => [row.key, row]));
  const groups: SettingGroupView[] = groupedDefinitions().map(({ group, definitions }) => ({
    group,
    name: names[group] ?? group,
    hint: hints[group] ?? "",
    open: !collapsedByDefault.has(group),
    items: definitions.map((definition) => {
      const entry = settingEntry(definition, rowByKey.get(definition.key));
      // The English label and help are not shown in the Arabic-only admin; keep the payload small.
      return { definition: { ...definition, label: { ar: definition.label.ar, en: "" }, help: { ar: definition.help.ar, en: "" } }, value: entry.value, saved: entry.saved };
    }),
  }));
  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        action={<Link href="/admin/settings/templates" className="inline-flex min-h-11 items-center rounded border border-line bg-white px-4">{ui.goTemplates}</Link>}
      />
      <SettingsEditor groups={groups} media={media} ui={ui} />
    </>
  );
}
