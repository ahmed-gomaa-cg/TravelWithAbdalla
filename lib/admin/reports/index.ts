import "server-only";

import { getAdminSource } from "@/lib/admin/source";
import { demoBookings } from "@/lib/admin/demo/fixtures";

export type MonthlyRow = { month: string; bookings: number; cancelled: number; revenue: number; paid: number; remaining: number; cancellation_rate: number };
export type TopTripRow = { trip_id: string; trip_name: string; bookings: number; travellers: number; revenue: number };
export type SourceRow = { source: string; bookings: number; revenue: number; paid: number };
export type ReportData = { monthly: MonthlyRow[]; topTrips: TopTripRow[]; sources: SourceRow[] };

function cairoDate(now = new Date()) {
  const pieces = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => pieces.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function monthOffset(monthsAgo: number) {
  const date = new Date(`${cairoDate()}T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - monthsAgo);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function demoReport(from: string, to: string): ReportData {
  const grouped = new Map<string, MonthlyRow>();
  const top = new Map<string, TopTripRow>();
  const sources = new Map<string, SourceRow>();
  for (const [index, booking] of demoBookings.entries()) {
    const month = monthOffset(index % 6);
    if (month < `${from.slice(0, 7)}-01` || month > `${to.slice(0, 7)}-01`) continue;
    const current = grouped.get(month) ?? { month, bookings: 0, cancelled: 0, revenue: 0, paid: 0, remaining: 0, cancellation_rate: 0 };
    current.bookings += 1;
    current.cancelled += booking.status === "cancelled" ? 1 : 0;
    if (booking.status !== "cancelled") { current.revenue += booking.total; current.paid += booking.paid_amount; current.remaining += booking.total - booking.paid_amount; }
    grouped.set(month, current);
    const trip = top.get(booking.trip_title) ?? { trip_id: `demo-trip-${index}`, trip_name: booking.trip_title, bookings: 0, travellers: 0, revenue: 0 };
    trip.bookings += 1;
    trip.travellers += 2;
    trip.revenue += booking.status === "cancelled" ? 0 : booking.total;
    top.set(booking.trip_title, trip);
    const sourceName = (["website", "whatsapp", "phone", "facebook"] as const)[index % 4];
    const source = sources.get(sourceName) ?? { source: sourceName, bookings: 0, revenue: 0, paid: 0 };
    source.bookings += 1;
    source.revenue += booking.status === "cancelled" ? 0 : booking.total;
    source.paid += booking.paid_amount;
    sources.set(sourceName, source);
  }
  const monthly = [...grouped.values()].sort((left, right) => left.month.localeCompare(right.month)).map((row) => ({ ...row, cancellation_rate: row.bookings ? (row.cancelled * 100) / row.bookings : 0 }));
  return { monthly, topTrips: [...top.values()].sort((left, right) => right.bookings - left.bookings).slice(0, 10), sources: [...sources.values()].sort((left, right) => right.bookings - left.bookings) };
}

export function defaultReportRange() {
  const to = cairoDate();
  const start = new Date(`${to}T12:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() - 5);
  return { from: start.toISOString().slice(0, 10), to };
}

export function reportDate(value: string | undefined, fallback: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value ?? "") ? value! : fallback;
}

export async function getReportData(from: string, to: string): Promise<ReportData> {
  const source = await getAdminSource();
  if (source.role !== "owner") throw new Error("forbidden");
  if (source.mode === "demo") return demoReport(from, to);
  const [monthly, topTrips, sources] = await Promise.all([
    source.db.rpc("admin_report_monthly", { p_from: from, p_to: to }),
    source.db.rpc("admin_report_top_trips", { p_from: from, p_to: to, p_limit: 10 }),
    source.db.rpc("admin_report_sources", { p_from: from, p_to: to }),
  ]);
  if (monthly.error) throw monthly.error;
  if (topTrips.error) throw topTrips.error;
  if (sources.error) throw sources.error;
  return { monthly: monthly.data as MonthlyRow[], topTrips: topTrips.data as TopTripRow[], sources: sources.data as SourceRow[] };
}
