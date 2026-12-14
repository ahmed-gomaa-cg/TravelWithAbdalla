import { getAdminTranslations } from "@/lib/admin/messages";
import { requireOwner } from "@/lib/admin/auth";
import { readAdminTableOrdered } from "@/lib/admin/content/data";
import { contentLabels } from "@/lib/admin/content/messages";
import { PageHeader, DataTable, StatusBadge } from "@/components/admin/ui";
import { NavigationEditor, ReorderControl } from "@/components/admin/content/ContentForms";

// Table rows are validated by the server actions.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export default async function NavigationPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  await requireOwner(); const t = await getAdminTranslations("Admin.content"); const labels = contentLabels(t); const rows = await readAdminTableOrdered<Row>("navigation_items"); const query = await searchParams; const selected = rows.find((row) => row.id === query.edit);
  return <><PageHeader title={t("navigation")} description={t("description")} /><div className="grid min-w-0 gap-6"><DataTable rows={rows} getKey={(row) => String(row.id)} columns={[{ key: "label", label: labels.titleField, render: (row) => <a className="underline" href={`?edit=${row.id}`}>{row.label_ar}</a> }, { key: "placement", label: labels.placement, render: (row) => labels[row.placement === "header" ? "header" : row.placement === "footer_links" ? "footerLinks" : "footerPolicies"] }, { key: "status", label: labels.status, render: (row) => <StatusBadge label={row.is_visible ? labels.visible : labels.hidden} tone={row.is_visible ? "success" : "neutral"}/> }, { key: "order", label: labels.order, render: (row) => <ReorderControl labels={labels} table="navigation_items" ids={rows.map((item) => String(item.id))} index={rows.findIndex((item) => item.id === row.id)} /> }]} /><NavigationEditor labels={labels} initial={selected} rows={rows}/></div></>;
}
