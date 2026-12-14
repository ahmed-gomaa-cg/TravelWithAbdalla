import { protectFormulaText, type XlsxColumn } from "./xlsx.ts";

export type CsvOptions = {
 columns: Pick<XlsxColumn, "header" | "key">[];
 rows: Record<string, unknown>[];
};

function csvField(value: unknown): string {
 const text = protectFormulaText(String(value ?? "")).replace(/\r\n|\r|\n/g, "\r\n");
 return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Builds Excel-friendly UTF-8 CSV (BOM, CRLF, RFC 4180 escaping). */
export function buildCsv(options: CsvOptions): Uint8Array {
 const lines = [
  options.columns.map((column) => csvField(column.header)).join(","),
  ...options.rows.map((row) => options.columns.map((column) => csvField(row[column.key])).join(",")),
 ];
 return new TextEncoder().encode(`\uFEFF${lines.join("\r\n")}\r\n`);
}
