import { buildXlsx } from "@/lib/admin/export/xlsx";
import { monthlyReportSheet } from "@/lib/admin/export/reports";
import { requireOwner } from "@/lib/admin/auth";
import { defaultReportRange, getReportData, reportDate } from "@/lib/admin/reports";
import copy from "@/messages/admin/reports.json";

export async function GET(request: Request) {
  await requireOwner();
  const url = new URL(request.url);
  const fallback = defaultReportRange();
  const from = reportDate(url.searchParams.get("from") ?? undefined, fallback.from);
  const to = reportDate(url.searchParams.get("to") ?? undefined, fallback.to);
  const data = from <= to ? await getReportData(from, to) : { monthly: [], topTrips: [], sources: [] };
  const workbook = buildXlsx({
    title: copy.title,
    creator: "Travel with Abdallah",
    sheets: [
      { ...monthlyReportSheet({ rows: data.monthly.map((row) => ({ date: row.month, bookings: row.bookings, cancelled: row.cancelled, revenue: row.revenue, paid: row.paid, remaining: row.remaining })), labels: { month: copy.month, bookings: copy.bookings, cancelled: copy.cancelled, cancellationRate: copy.cancellationRate, revenue: copy.revenue, paid: copy.paid, remaining: copy.remaining, sheetName: copy.monthlySheet }, locale: "ar-EG-u-nu-latn" }), rightToLeft: true },
      { name: copy.topTrips, rightToLeft: true, columns: [{ header: copy.trip, key: "trip", type: "text" }, { header: copy.bookings, key: "bookings", type: "number" }, { header: copy.travellers, key: "travellers", type: "number" }, { header: copy.revenue, key: "revenue", type: "money" }], rows: data.topTrips.map((row) => ({ trip: row.trip_name, bookings: row.bookings, travellers: row.travellers, revenue: row.revenue })) },
      { name: copy.sources, rightToLeft: true, columns: [{ header: copy.source, key: "source", type: "text" }, { header: copy.bookings, key: "bookings", type: "number" }, { header: copy.revenue, key: "revenue", type: "money" }, { header: copy.paid, key: "paid", type: "money" }], rows: data.sources },
    ],
  });
  const body = workbook.buffer.slice(workbook.byteOffset, workbook.byteOffset + workbook.byteLength) as ArrayBuffer;
  return new Response(body, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="report.xlsx"; filename*=UTF-8''${encodeURIComponent(copy.fileName)}`, "Cache-Control": "private, no-store" } });
}
