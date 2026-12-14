import { getAdminTranslations } from "@/lib/admin/messages";
import { requireOwner } from "@/lib/admin/auth";
import { readAdminTable } from "@/lib/admin/content/data";
import { contentLabels } from "@/lib/admin/content/messages";
import { PageHeader, DataTable, StatusBadge } from "@/components/admin/ui";
import { PageEditor } from "@/components/admin/content/ContentForms";

// Table rows are validated by the server actions.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export default async function PagesPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireOwner(); const t = await getAdminTranslations("Admin.content"); const labels = contentLabels(t);
  const [pages, sections, items, media] = await Promise.all([readAdminTable<Row>("content_pages"), readAdminTable<Row>("content_sections"), readAdminTable<Row>("content_items"), readAdminTable<Row>("media_assets")]);
  const query = await searchParams; const selected = pages.find((page) => page.page_key === query.page) ?? pages[0]; const selectedSections = sections.filter((section) => section.page_id === selected?.id).sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
  return <><PageHeader title={t("pages")} description={t("description")} /><div className="grid min-w-0 gap-6"><DataTable rows={pages} getKey={(row) => String(row.id)} columns={[{ key: "page", label: labels.page, render: (row) => <a className="underline" href={`?page=${row.page_key}`}>{row.title_ar}</a> }, { key: "status", label: labels.status, render: (row) => <StatusBadge label={row.is_published ? labels.published : labels.draft} tone={row.is_published ? "success" : "warning"}/> }]} />{selected && <PageEditor labels={labels} page={selected} sections={selectedSections} items={items} media={media}/>}</div></>;
}
