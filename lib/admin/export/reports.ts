import type { XlsxSheet } from "./xlsx.ts";

export type MonthlyReportRow = {
 date: string | Date;
 bookings: number;
 cancelled: number;
 revenue: number;
 paid: number;
 remaining?: number;
};

export type MonthlyReportLabels = {
 month: string;
 bookings: string;
 cancelled: string;
 cancellationRate: string;
 revenue: string;
 paid: string;
 remaining: string;
 sheetName?: string;
};

export type MonthBucket = Omit<MonthlyReportRow, "date"> & { month: string; remaining: number };

function asDate(value: string | Date): Date | undefined {
 const date = value instanceof Date ? value : new Date(value);
 return Number.isNaN(date.valueOf()) ? undefined : date;
}

function numeric(value: unknown): number {
 const parsed = typeof value === "number" ? value : Number(value);
 return Number.isFinite(parsed) ? parsed : 0;
}

/** Returns an ISO month key calculated in the Africa/Cairo timezone. */
export function cairoMonthKey(value: string | Date): string | undefined {
 const date = asDate(value);
 if (!date) return undefined;
 const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit" }).formatToParts(date);
 const year = parts.find((part) => part.type === "year")?.value;
 const month = parts.find((part) => part.type === "month")?.value;
 return year && month ? `${year}-${month}` : undefined;
}

/** Human-readable Cairo month label, e.g. "مارس 2026" for Arabic. */
export function cairoMonthLabel(month: string, locale = "ar-EG-u-nu-latn"): string {
 const match = /^(\d{4})-(\d{2})$/.exec(month);
 if (!match) return month;
 return new Intl.DateTimeFormat(locale, { timeZone: "Africa/Cairo", month: "long", year: "numeric" }).format(new Date(`${match[1]}-${match[2]}-01T12:00:00Z`));
}

/** A safe percentage helper: zero denominator returns zero. */
export function percentage(numerator: number, denominator: number): number {
 return denominator === 0 || !Number.isFinite(numerator) || !Number.isFinite(denominator) ? 0 : (numerator / denominator) * 100;
}

/** Buckets booking metrics by Cairo calendar month, retaining chronological order. */
export function monthBuckets(rows: MonthlyReportRow[]): MonthBucket[] {
 const buckets = new Map<string, MonthBucket>();
 for (const row of rows) {
  const month = cairoMonthKey(row.date);
  if (!month) continue;
  const bucket = buckets.get(month) ?? { month, bookings: 0, cancelled: 0, revenue: 0, paid: 0, remaining: 0 };
  bucket.bookings += numeric(row.bookings);
  bucket.cancelled += numeric(row.cancelled);
  bucket.revenue += numeric(row.revenue);
  bucket.paid += numeric(row.paid);
  bucket.remaining += row.remaining === undefined ? numeric(row.revenue) - numeric(row.paid) : numeric(row.remaining);
  buckets.set(month, bucket);
 }
 return [...buckets.values()].sort((left, right) => left.month.localeCompare(right.month));
}

/** Shapes monthly buckets for buildXlsx; cancellation rate is a numeric percentage. */
export function monthlyReportSheet(input: { rows: MonthlyReportRow[]; labels: MonthlyReportLabels; locale?: string }): XlsxSheet {
 const buckets = monthBuckets(input.rows);
 return {
  name: input.labels.sheetName ?? input.labels.month,
  columns: [
   { header: input.labels.month, key: "month", width: 18, type: "text" },
   { header: input.labels.bookings, key: "bookings", width: 13, type: "number" },
   { header: input.labels.cancelled, key: "cancelled", width: 13, type: "number" },
   { header: input.labels.cancellationRate, key: "cancellationRate", width: 18, type: "number" },
   { header: input.labels.revenue, key: "revenue", width: 15, type: "money" },
   { header: input.labels.paid, key: "paid", width: 15, type: "money" },
   { header: input.labels.remaining, key: "remaining", width: 15, type: "money" },
  ],
  rows: buckets.map((bucket) => ({
   ...bucket,
   month: cairoMonthLabel(bucket.month, input.locale),
   cancellationRate: percentage(bucket.cancelled, bucket.bookings),
  })),
  totals: {
   month: "",
   bookings: buckets.reduce((total, bucket) => total + bucket.bookings, 0),
   cancelled: buckets.reduce((total, bucket) => total + bucket.cancelled, 0),
   revenue: buckets.reduce((total, bucket) => total + bucket.revenue, 0),
   paid: buckets.reduce((total, bucket) => total + bucket.paid, 0),
   remaining: buckets.reduce((total, bucket) => total + bucket.remaining, 0),
  },
 };
}
