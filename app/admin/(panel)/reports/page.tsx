import { DateField, FilterBar, PageHeader } from "@/components/admin/ui";
import { ReportDashboard } from "@/components/admin/reports/report-dashboard";
import { requireOwner } from "@/lib/admin/auth";
import { defaultReportRange, getReportData, reportDate } from "@/lib/admin/reports";
import copy from "@/messages/admin/reports.json";

type Search = Promise<{ from?: string; to?: string }>;

export default async function ReportsPage({ searchParams }: { searchParams: Search }) {
  await requireOwner();
  const query = await searchParams;
  const fallback = defaultReportRange();
  const from = reportDate(query.from, fallback.from);
  const to = reportDate(query.to, fallback.to);
  const data = from <= to ? await getReportData(from, to) : { monthly: [], topTrips: [], sources: [] };
  return <><PageHeader title={copy.title} description={copy.description} /><FilterBar action="/admin/reports"><DateField label={copy.from} name="from" defaultValue={from} /><DateField label={copy.to} name="to" defaultValue={to} /><button className="min-h-11 rounded bg-navy px-4 text-white">{copy.show}</button></FilterBar><ReportDashboard data={data} from={from} to={to} /></>;
}
