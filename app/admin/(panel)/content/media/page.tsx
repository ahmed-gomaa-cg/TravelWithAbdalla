import { getAdminTranslations } from "@/lib/admin/messages";
import { requireOwner } from "@/lib/admin/auth";
import { readAdminTable } from "@/lib/admin/content/data";
import { contentLabels } from "@/lib/admin/content/messages";
import { PageHeader } from "@/components/admin/ui";
import { MediaCard, MediaEditor } from "@/components/admin/content/ContentForms";

// Table rows are validated by the server actions.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export default async function MediaPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  await requireOwner(); const t = await getAdminTranslations("Admin.content"); const labels = contentLabels(t); const rows = await readAdminTable<Row>("media_assets"); const query = await searchParams; const selected = rows.find((row) => row.id === query.edit);
  return <><PageHeader title={t("media")} description={t("description")} /><div className="grid min-w-0 gap-6"><section className="grid min-w-0 gap-3 overflow-hidden sm:grid-cols-2 lg:grid-cols-3">{rows.map((row) => <a key={row.id} href={`?edit=${row.id}`}><MediaCard labels={labels} row={row}/></a>)}</section><MediaEditor labels={labels} initial={selected}/></div></>;
}
