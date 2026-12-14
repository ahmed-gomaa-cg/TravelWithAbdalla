import Link from "next/link";
import { getAdminTranslations } from "@/lib/admin/messages";
import { requireOwner } from "@/lib/admin/auth";
import { loadTemplateRows } from "@/lib/admin/settings/data";
import { isKnownTemplateKey } from "@/lib/admin/settings/templates-model";
import { EmptyState, PageHeader } from "@/components/admin/ui";
import { TemplatesEditor, type TemplateItem } from "@/components/admin/settings/TemplatesEditor";

export default async function TemplatesPage() {
  await requireOwner();
  const t = await getAdminTranslations("Admin.settings");
  const ui = t.raw("templatesUi") as Record<string, string>;
  const rows = await loadTemplateRows();
  const items: TemplateItem[] = rows.map((row) => ({
    key: row.key,
    channel: row.channel,
    label: row.label_ar,
    bodyAr: row.body_ar,
    bodyEn: row.body_en ?? "",
    active: row.is_active,
    editable: isKnownTemplateKey(row.key),
  }));
  return (
    <>
      <PageHeader
        title={t("templates")}
        description={t("templatesDescription")}
        action={<Link href="/admin/settings" className="inline-flex min-h-11 items-center rounded border border-line bg-white px-4">{t("title")}</Link>}
      />
      {items.length === 0 ? (
        <EmptyState title={t("templates")} body={ui.empty} />
      ) : (
        <TemplatesEditor items={items} ui={ui} names={t.raw("placeholderNames") as Record<string, string>} samplesAr={t.raw("samplesAr") as Record<string, string>} samplesEn={t.raw("samplesEn") as Record<string, string>} />
      )}
    </>
  );
}
