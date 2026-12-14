import Link from "next/link";
import copy from "@/messages/admin/reports.json";
import { DataTable, EmptyState } from "@/components/admin/ui";
import { formatMoney, formatNumber } from "@/lib/i18n/format";
import type { ReportData } from "@/lib/admin/reports";

const money = (value: number) => formatMoney(value, "ar", copy.currency);
const month = (value: string) => new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", month: "long", year: "numeric" }).format(new Date(`${value.slice(0, 7)}-01T12:00:00Z`));
function BarChart({ title, rows, value }: { title: string; rows: { label: string; amount: number }[]; value: (amount: number) => string }) {
  const max = Math.max(...rows.map((row) => row.amount), 1);
  return <section className="rounded-(--radius-card) border border-line bg-white p-4"><h2 className="mb-4 text-lg font-semibold text-navy">{title}</h2><ul className="grid gap-3">{rows.map((row) => <li key={row.label} className="grid gap-1"><div className="flex justify-between gap-3"><span>{row.label}</span><span>{value(row.amount)}</span></div><div className="h-3 overflow-hidden rounded bg-slate-100" role="img" aria-label={`${row.label}: ${value(row.amount)}`}><div className="h-full rounded bg-teal" style={{ width: `${Math.max((row.amount / max) * 100, row.amount ? 2 : 0)}%` }} /></div></li>)}</ul></section>;
}

export function ReportDashboard({ data, from, to }: { data: ReportData; from: string; to: string }) {
  const exportHref = `/admin/reports/export?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  return <div className="grid gap-6">{data.monthly.length ? <><div className="flex justify-start"><Link className="inline-flex min-h-11 items-center rounded border border-teal px-4 text-teal" href={exportHref}>{copy.export}</Link></div><DataTable columns={[{ key: "month", label: copy.month, render: (row) => month(row.month) }, { key: "bookings", label: copy.bookings, render: (row) => formatNumber(row.bookings, "ar") }, { key: "revenue", label: copy.revenue, render: (row) => money(row.revenue) }, { key: "paid", label: copy.paid, render: (row) => money(row.paid) }, { key: "remaining", label: copy.remaining, render: (row) => money(row.remaining) }, { key: "cancellation", label: copy.cancellationRate, render: (row) => `${formatNumber(row.cancellation_rate, "ar")}${copy.percent}` }]} rows={data.monthly} getKey={(row) => row.month} /><div className="grid gap-4 lg:grid-cols-2"><BarChart title={copy.topTrips} rows={data.topTrips.map((row) => ({ label: row.trip_name, amount: row.bookings }))} value={(amount) => formatNumber(amount, "ar")} /><BarChart title={copy.sources} rows={data.sources.map((row) => ({ label: row.source, amount: row.bookings }))} value={(amount) => formatNumber(amount, "ar")} /></div><section className="grid gap-3 rounded-(--radius-card) border border-line bg-white p-4"><h2 className="text-lg font-semibold text-navy">{copy.topTrips}</h2>{data.topTrips.map((row) => <div key={row.trip_id} className="flex flex-wrap justify-between gap-2 border-b border-line py-2 last:border-0"><span>{row.trip_name}</span><span>{formatNumber(row.travellers, "ar")} {copy.travellers} · {money(row.revenue)}</span></div>)}</section></> : <EmptyState title={copy.noData} body={copy.noData} />}</div>;
}
