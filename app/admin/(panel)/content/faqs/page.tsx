import { getAdminTranslations } from "@/lib/admin/messages";
import { requireOwner } from "@/lib/admin/auth";
import { readAdminTable, readAdminTableOrdered } from "@/lib/admin/content/data";
import { contentLabels } from "@/lib/admin/content/messages";
import { PageHeader, DataTable, StatusBadge } from "@/components/admin/ui";
import { CategoryEditor, FaqEditor, ReorderControl } from "@/components/admin/content/ContentForms";

// Table rows are validated by the server actions.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export default async function FaqPage({ searchParams }: { searchParams: Promise<{ edit?: string; category?: string }> }) {
  await requireOwner();
  const t = await getAdminTranslations("Admin.content"); const labels = contentLabels(t);
  const [categories, faqs, tripTypes] = await Promise.all([readAdminTableOrdered<Row>("faq_categories"), readAdminTableOrdered<Row>("faqs"), readAdminTable<Row>("trip_types")]);
  const query = await searchParams; const selectedFaq = query.edit ? faqs.find((row) => row.id === query.edit) : undefined; const selectedCategory = query.category ? categories.find((row) => row.id === query.category) : undefined;
  return <><PageHeader title={t("faqs")} description={t("description")} /><div className="grid min-w-0 gap-6"><section className="min-w-0 overflow-hidden"><h2 className="mb-3 text-xl font-semibold">{labels.categories}</h2><DataTable rows={categories} getKey={(row) => String(row.id)} columns={[{ key: "name", label: labels.category, render: (row) => <a className="underline" href={`?category=${row.id}`}>{row.name_ar}</a> }, { key: "active", label: labels.status, render: (row) => <StatusBadge label={row.is_active ? labels.active : labels.inactive} tone={row.is_active ? "success" : "neutral"}/> }, { key: "order", label: labels.order, render: (row) => <>{row.sort_order}<ReorderControl labels={labels} table="faq_categories" ids={categories.map((item) => String(item.id))} index={categories.findIndex((item) => item.id === row.id)} /></> }]} /><div className="mt-4"><CategoryEditor labels={labels} initial={selectedCategory}/></div></section><section><h2 className="mb-3 text-xl font-semibold">{labels.questions}</h2><DataTable rows={faqs} getKey={(row) => String(row.id)} columns={[{ key: "question", label: labels.question, render: (row) => <a className="underline" href={`?edit=${row.id}`}>{row.question_ar}</a> }, { key: "active", label: labels.status, render: (row) => <StatusBadge label={row.is_active ? labels.active : labels.inactive} tone={row.is_active ? "success" : "neutral"}/> }, { key: "order", label: labels.order, render: (row) => <>{row.sort_order}<ReorderControl labels={labels} table="faqs" ids={faqs.map((item) => String(item.id))} index={faqs.findIndex((item) => item.id === row.id)} /></> }]} /><div className="mt-4"><FaqEditor labels={labels} initial={selectedFaq} categories={categories} tripTypes={tripTypes}/></div></section></div></>;
}
