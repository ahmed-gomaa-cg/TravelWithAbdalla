import { getAdminTranslations } from "@/lib/admin/messages";
import { requireOwner } from "@/lib/admin/auth";
import { readAdminTable } from "@/lib/admin/content/data";
import { PageHeader, DataTable, StatusBadge } from "@/components/admin/ui";
import { BlogEditor } from "@/components/admin/content/ContentForms";
import { contentLabels } from "@/lib/admin/content/messages";
import { formatCairoDateTime } from "@/lib/i18n/format";

// Table rows are validated by the server actions.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export default async function BlogPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  await requireOwner();
  const t = await getAdminTranslations("Admin.content");
  const labels = contentLabels(t);
  const [posts, destinations, trips] = await Promise.all([readAdminTable<Row>("blog_posts"), readAdminTable<Row>("destinations"), readAdminTable<Row>("trips")]);
  const editId = (await searchParams).edit;
  const selected = editId ? posts.find((post) => post.id === editId) : undefined;
  return <><PageHeader title={t("blog")} description={t("description")} /><div className="grid min-w-0 gap-6"><section className="min-w-0 overflow-hidden"><DataTable rows={posts} getKey={(row) => String(row.id)} columns={[{ key: "title", label: labels.titleField, render: (row) => <a className="underline" href={`?edit=${row.id}`}>{row.title_ar}</a> }, { key: "status", label: labels.status, render: (row) => <StatusBadge label={!row.is_published ? labels.draft : row.published_at && Date.parse(String(row.published_at)) > Date.now() ? labels.scheduled : labels.published} tone={!row.is_published ? "neutral" : row.published_at && Date.parse(String(row.published_at)) > Date.now() ? "warning" : "success"}/> }, { key: "date", label: labels.publishAt, render: (row) => row.published_at ? formatCairoDateTime(row.published_at, "ar") : "—" }]} /></section><section><h2 className="mb-3 text-xl font-semibold">{selected ? labels.edit : labels.newPost}</h2><BlogEditor labels={labels} initial={selected} destinations={destinations} trips={trips}/></section></div></>;
}
