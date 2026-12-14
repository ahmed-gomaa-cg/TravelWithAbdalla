import { formatCairoDateTime, formatTime } from "../../i18n/format.ts";
import type { XlsxSheet } from "./xlsx.ts";

export type ManifestRow = {
 ref: string;
 customer_name: string;
 phone: string;
 pickup_name: string | null;
 pickup_time: string | null;
 adults: number;
 children: number;
 free_children: number;
 total: number;
 paid: number;
 remaining?: number;
 status: string;
 notes: string | null;
};

export type ManifestLabels = {
 ref: string;
 customerName: string;
 phone: string;
 pickupName: string;
 pickupTime: string;
 adults: string;
 children: string;
 freeChildren: string;
 travellers: string;
 total: string;
 paid: string;
 remaining: string;
 status: string;
 notes: string;
 pickupSubtotal: string;
 grandTotal: string;
 tripName: string;
 date: string;
 departureId: string;
 generatedAt: string;
 /** Optional worksheet names; when omitted, localized column labels are used. */
 manifestSheet?: string;
 informationSheet?: string;
 metadataLabel?: string;
 metadataValue?: string;
};

export type ManifestMetadata = {
 tripName: string;
 date: string;
 departureId: string;
 generatedAt: string;
};

export type ManifestTotals = {
 travellers: number;
 total: number;
 paid: number;
 remaining: number;
};

export type ManifestPrintRow = ManifestRow & {
 travellers: number;
 remaining: number;
};

export type ManifestPickupGroup = {
 pickupName: string;
 pickupTime: string;
 rows: ManifestPrintRow[];
 totals: ManifestTotals;
};

export type ManifestPrintModel = {
 metadata: ManifestMetadata;
 groups: ManifestPickupGroup[];
 totals: ManifestTotals;
};

function amount(value: unknown): number {
 const number = typeof value === "number" ? value : Number(value);
 return Number.isFinite(number) ? number : 0;
}

function asPrintRow(row: ManifestRow): ManifestPrintRow {
 const total = amount(row.total);
 const paid = amount(row.paid);
 return {
  ...row,
  adults: amount(row.adults),
  children: amount(row.children),
  free_children: amount(row.free_children),
  total,
  paid,
  // Always derive this at export time so stale database values cannot leak into a manifest.
  remaining: total - paid,
  travellers: amount(row.adults) + amount(row.children) + amount(row.free_children),
 };
}

function totalsFor(rows: ManifestPrintRow[]): ManifestTotals {
 return rows.reduce<ManifestTotals>((totals, row) => ({
  travellers: totals.travellers + row.travellers,
  total: totals.total + row.total,
  paid: totals.paid + row.paid,
  remaining: totals.remaining + row.remaining,
 }), { travellers: 0, total: 0, paid: 0, remaining: 0 });
}

/** Groups manifest rows in their supplied order for an RTL A4 print page. */
export function manifestPrintModel(input: { rows: ManifestRow[]; metadata: ManifestMetadata }): ManifestPrintModel {
 const groups = new Map<string, ManifestPickupGroup>();
 for (const sourceRow of input.rows) {
  const row = asPrintRow(sourceRow);
  const pickupName = row.pickup_name?.trim() || "";
  const pickupTime = row.pickup_time?.trim() || "";
  const key = `${pickupName}\u0000${pickupTime}`;
  const group = groups.get(key) ?? { pickupName, pickupTime, rows: [], totals: { travellers: 0, total: 0, paid: 0, remaining: 0 } };
  group.rows.push(row);
  group.totals = totalsFor(group.rows);
  groups.set(key, group);
 }
 const grouped = [...groups.values()];
 return { metadata: input.metadata, groups: grouped, totals: totalsFor(grouped.flatMap((group) => group.rows)) };
}

/**
 * Shapes a grouped passenger manifest and its metadata into XLSX sheets.
 * The first sheet intentionally has one subtotal row after each pickup group.
 */
export function manifestSheets(input: { rows: ManifestRow[]; metadata: ManifestMetadata; labels: ManifestLabels }): XlsxSheet[] {
 const model = manifestPrintModel(input);
 const { labels } = input;
 const rows: Record<string, unknown>[] = [];
 for (const group of model.groups) {
  for (const row of group.rows) rows.push({
   ref: row.ref,
   customerName: row.customer_name,
   phone: row.phone,
   pickupName: row.pickup_name ?? "",
   pickupTime: row.pickup_time ? formatTime(row.pickup_time, "ar") : "",
   adults: row.adults,
   children: row.children,
   freeChildren: row.free_children,
   travellers: row.travellers,
   total: row.total,
   paid: row.paid,
   remaining: row.remaining,
   status: row.status,
   notes: row.notes ?? "",
  });
  rows.push({
   ref: labels.pickupSubtotal,
   pickupName: group.pickupName,
   pickupTime: group.pickupTime ? formatTime(group.pickupTime, "ar") : "",
   travellers: group.totals.travellers,
   total: group.totals.total,
   paid: group.totals.paid,
   remaining: group.totals.remaining,
  });
 }
 return [
  {
   name: labels.manifestSheet ?? labels.ref,
   rightToLeft: true,
   columns: [
    { header: labels.ref, key: "ref", width: 15, type: "text" },
    { header: labels.customerName, key: "customerName", width: 24, type: "text" },
    { header: labels.phone, key: "phone", width: 18, type: "text" },
    { header: labels.pickupName, key: "pickupName", width: 22, type: "text" },
    { header: labels.pickupTime, key: "pickupTime", width: 14, type: "text" },
    { header: labels.adults, key: "adults", width: 10, type: "number" },
    { header: labels.children, key: "children", width: 10, type: "number" },
    { header: labels.freeChildren, key: "freeChildren", width: 14, type: "number" },
    { header: labels.travellers, key: "travellers", width: 12, type: "number" },
    { header: labels.total, key: "total", width: 14, type: "money" },
    { header: labels.paid, key: "paid", width: 14, type: "money" },
    { header: labels.remaining, key: "remaining", width: 14, type: "money" },
    { header: labels.status, key: "status", width: 14, type: "text" },
    { header: labels.notes, key: "notes", width: 28, type: "text" },
   ],
   rows,
   totals: {
    ref: labels.grandTotal,
    travellers: model.totals.travellers,
    total: model.totals.total,
    paid: model.totals.paid,
    remaining: model.totals.remaining,
   },
  },
  {
   name: labels.informationSheet ?? labels.tripName,
   rightToLeft: true,
   columns: [
    { header: labels.metadataLabel ?? "", key: "label", width: 22, type: "text" },
    { header: labels.metadataValue ?? "", key: "value", width: 42, type: "text" },
   ],
   rows: [
    { label: labels.tripName, value: input.metadata.tripName },
    { label: labels.date, value: input.metadata.date },
    { label: labels.departureId, value: input.metadata.departureId },
    { label: labels.generatedAt, value: formatCairoDateTime(input.metadata.generatedAt, "ar") },
   ],
  },
 ];
}
