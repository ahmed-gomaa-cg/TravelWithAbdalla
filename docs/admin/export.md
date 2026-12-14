# Admin export utilities

The pure export modules are safe to import from a route handler or server action. They have no framework imports and use only Node's built-in `node:zlib`.

## Passenger manifest XLSX

Shape bookings with `manifestSheets`, then pass the result to `buildXlsx`. All visible labels are supplied by the caller so the Arabic dashboard owns its wording.

```ts
import { buildXlsx } from "@/lib/admin/export/xlsx";
import { manifestSheets } from "@/lib/admin/export/manifest";

const workbook = buildXlsx({
 title: labels.manifestTitle,
 creator: "Travel with Abdallah",
 sheets: manifestSheets({ rows: bookings, metadata: {
  tripName: departure.trip_name,
  date: departure.date,
  departureId: departure.id,
  generatedAt: new Date().toISOString(),
 }, labels }),
});

const filename = "كشف الركاب.xlsx";
return new Response(workbook, {
 headers: {
  "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "Content-Disposition": `attachment; filename="manifest.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`,
 },
});
```

`manifestPrintModel({ rows, metadata })` produces the same pickup groups, traveller counts, derived `remaining = total - paid`, subtotals, and grand totals for a driver/supervisor print component. `manifestSheets` emits a right-to-left manifest sheet and a second metadata sheet.

`buildXlsx` writes numbers as numeric cells. `money` uses `#,##0.00`; `date` is deliberately ISO-8601 text, avoiding timezone shifts for departure dates. Text beginning with `=`, `+`, `-`, or `@` is prefixed as literal text, never written as a formula. Worksheet names are sanitized and restricted to 31 characters.

## CSV

```ts
import { buildCsv } from "@/lib/admin/export/csv";

const csv = buildCsv({ columns, rows });
return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8" } });
```

CSV includes a UTF-8 BOM for Excel, RFC 4180 quotes and CRLF endings. Potential spreadsheet formulas are prefixed with an apostrophe.

## Reports

`monthBuckets` groups booking metrics by the `Africa/Cairo` calendar month, `percentage` handles zero denominators, and `monthlyReportSheet` returns an `XlsxSheet` ready for `buildXlsx`.

## Print to PDF

Render `manifestPrintModel` in an RTL A4 page in the browser (`dir="rtl"` and print CSS), then call `window.print()`. The supervisor or driver chooses **Save as PDF** in the system print dialog. This is intentionally not a server-side PDF export: reliable Arabic shaping and bidirectional layout in a server PDF renderer require dedicated font and shaping dependencies, which this dependency-free project does not include.
