import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, resolve } from "node:path";
import { inflateRawSync } from "node:zlib";
import ts from "typescript";
import { buildXlsx } from "../lib/admin/export/xlsx.ts";
import { buildCsv } from "../lib/admin/export/csv.ts";
import { manifestPrintModel, manifestSheets } from "../lib/admin/export/manifest.ts";
import { cairoMonthKey, cairoMonthLabel, monthBuckets, monthlyReportSheet, percentage } from "../lib/admin/export/reports.ts";

const decoder = new TextDecoder();
const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, "..");

function loadModule(relativePath) {
 const cache = new Map();
 function load(path) {
  const filename = resolve(root, path);
  if (cache.has(filename)) return cache.get(filename);
  const compiled = { exports: {} };
  cache.set(filename, compiled.exports);
  const code = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const localRequire = (name) => {
   if (name.startsWith(".")) {
    const target = resolve(dirname(filename), name);
    return extname(target) === ".json" ? JSON.parse(readFileSync(target, "utf8")) : load(extname(target) ? target : `${target}.ts`);
   }
   return require(name);
  };
  new Function("require", "module", "exports", code)(localRequire, compiled, compiled.exports);
  cache.set(filename, compiled.exports);
  return compiled.exports;
 }
 return load(relativePath);
}

const { manifestDownload } = loadModule("lib/admin/manifest/export.ts");

function assertWorksheetSchemaOrder(sheet) {
 const childNames = ["dimension", "sheetViews", "sheetFormatPr", "cols", "sheetData"];
 const positions = childNames.map((name) => sheet.indexOf(`<${name}`));
 assert.ok(positions.every((position) => position >= 0), "expected worksheet children exist");
 assert.deepEqual(positions, [...positions].sort((left, right) => left - right), `worksheet children follow OOXML order: ${childNames.join(", ")}`);
}

function u16(bytes, offset) { return bytes[offset] | (bytes[offset + 1] << 8); }
function u32(bytes, offset) { return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0; }
function crc32(bytes) {
 let crc = 0xffffffff;
 for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
 return (crc ^ 0xffffffff) >>> 0;
}

/** Minimal ZIP reader used to independently check the writer's central directory. */
function readZip(bytes) {
 let end = -1;
 for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 65557); index -= 1) if (u32(bytes, index) === 0x06054b50) { end = index; break; }
 assert.notEqual(end, -1, "end of central directory exists");
 const count = u16(bytes, end + 10); let offset = u32(bytes, end + 16); const files = new Map();
 for (let index = 0; index < count; index += 1) {
  assert.equal(u32(bytes, offset), 0x02014b50, "central directory signature");
  const method = u16(bytes, offset + 10), crc = u32(bytes, offset + 16), compressedSize = u32(bytes, offset + 20), nameLength = u16(bytes, offset + 28), extraLength = u16(bytes, offset + 30), commentLength = u16(bytes, offset + 32), localOffset = u32(bytes, offset + 42);
  const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
  assert.equal(u32(bytes, localOffset), 0x04034b50, `local signature for ${name}`);
  const localNameLength = u16(bytes, localOffset + 26), localExtraLength = u16(bytes, localOffset + 28), payload = bytes.subarray(localOffset + 30 + localNameLength + localExtraLength, localOffset + 30 + localNameLength + localExtraLength + compressedSize);
  const body = method === 8 ? new Uint8Array(inflateRawSync(payload)) : payload;
  assert.equal(crc32(body), crc, `CRC32 for ${name}`);
  files.set(name, decoder.decode(body)); offset += 46 + nameLength + extraLength + commentLength;
 }
 return files;
}

const labels = {
 ref: "المرجع", customerName: "العميل", phone: "الهاتف", pickupName: "نقطة التجمع", pickupTime: "الوقت", adults: "بالغون", children: "أطفال", freeChildren: "أطفال مجاناً", travellers: "المسافرون", total: "الإجمالي", paid: "المدفوع", remaining: "المتبقي", status: "الحالة", notes: "ملاحظات", pickupSubtotal: "إجمالي نقطة التجمع", grandTotal: "الإجمالي العام", tripName: "الرحلة", date: "التاريخ", departureId: "رقم المغادرة", generatedAt: "وقت التصدير", manifestSheet: "كشف الركاب", informationSheet: "معلومات الرحلة",
};
const metadata = { tripName: "رحلة تجريبية إلى الإسكندرية", date: "2026-04-12", departureId: "dep-1", generatedAt: "2026-04-01T10:00:00+02:00" };
const rows = [
 { ref: "BK-1", customer_name: "عميل تجريبي ١", phone: "01000000001", pickup_name: "مدينة نصر", pickup_time: "06:30", adults: 2, children: 1, free_children: 0, total: 1500, paid: 1000, remaining: 999, status: "confirmed", notes: "& < > \" '" },
 { ref: "BK-2", customer_name: "عميل تجريبي ٢", phone: "01000000002", pickup_name: "مدينة نصر", pickup_time: "06:30", adults: 1, children: 0, free_children: 1, total: 800, paid: 800, remaining: 0, status: "confirmed", notes: "" },
 { ref: "BK-3", customer_name: "عميل تجريبي ٣", phone: "01000000003", pickup_name: "المعادي", pickup_time: "07:00", adults: 1, children: 2, free_children: 0, total: 1200, paid: 200, remaining: 1000, status: "pending", notes: "" },
];

test("XLSX is a CRC-valid Office Open XML package with RTL, styles and safe values", () => {
 const workbook = buildXlsx({ title: "اختبار", creator: "Travel with Abdallah", sheets: [{ name: "[كشف]:*?\\/ ركاب طويل جداً جداً جداً جداً", rightToLeft: true, columns: [
  { header: "الاسم", key: "name", width: 24, type: "text" }, { header: "المبلغ", key: "amount", type: "money" }, { header: "التاريخ", key: "date", type: "date" },
 ], rows: [{ name: "عميل & < > \" ' \u0001", amount: 1250.5, date: "2026-04-12" }, { name: "=HYPERLINK(\"https://bad\")", amount: 2, date: "" }] }] });
 const files = readZip(workbook);
 for (const part of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]) assert.ok(files.has(part), `${part} exists`);
 assert.match(files.get("[Content_Types].xml"), /spreadsheetml\.worksheet\+xml/);
 assert.match(files.get("xl/workbook.xml"), /sheet name="كشف/);
 const sheet = files.get("xl/worksheets/sheet1.xml");
 assertWorksheetSchemaOrder(sheet);
 assert.match(sheet, /rightToLeft="1"/); assert.match(sheet, /<pane ySplit="1"/); assert.match(sheet, /<c r="A1" t="inlineStr" s="1"/);
 assert.match(sheet, /<c r="B2" s="2"><v>1250\.5<\/v><\/c>/); assert.match(sheet, /عميل &amp; &lt; &gt; &quot; &apos; /);
 assert.match(sheet, /&apos;=HYPERLINK/); assert.doesNotMatch(sheet, /<f>/);
 const sheetName = /<sheet name="([^"]+)"/.exec(files.get("xl/workbook.xml"))?.[1] ?? "";
 assert.doesNotMatch(sheetName, /[\[\]:*?\\/]/); assert.ok(sheetName.length <= 31);
});

test("CSV has a UTF-8 BOM, RFC 4180 quoting, CRLF and formula protection", () => {
 const bytes = buildCsv({ columns: [{ header: "الاسم", key: "name" }, { header: "ملاحظات", key: "note" }], rows: [{ name: "عميل تجريبي ١", note: "قال \"نعم\", ثم ذهب\nبسطر جديد" }, { name: "=2+2", note: "plain" }] });
 const csv = decoder.decode(bytes);
 assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]); assert.ok(csv.startsWith("الاسم,ملاحظات\r\n")); assert.match(csv, /"قال ""نعم"", ثم ذهب\r\nبسطر جديد"\r\n/); assert.match(csv, /'=2\+2,plain\r\n$/); assert.doesNotMatch(csv.replace(/\r\n/g, ""), /\n/);
});

test("manifest groups pickups, derives remaining and produces subtotal/grand total sheets", () => {
 const model = manifestPrintModel({ rows, metadata });
 assert.equal(model.groups.length, 2); assert.deepEqual(model.groups.map((group) => group.totals.travellers), [5, 3]);
 assert.deepEqual(model.totals, { travellers: 8, total: 3500, paid: 2000, remaining: 1500 });
 assert.equal(model.groups[0].rows[0].remaining, 500, "remaining is total minus paid, not stale input");
 const sheets = manifestSheets({ rows, metadata, labels });
 assert.equal(sheets.length, 2); assert.equal(sheets[0].rows.length, 5); assert.equal(sheets[0].totals.remaining, 1500);
  assert.equal(sheets[0].rows[0].pickupTime, "6:30 صباحًا"); assert.equal(sheets[0].rows[2].pickupTime, "6:30 صباحًا");
  assert.match(String(sheets[1].rows[3].value), /صباحًا/);
 const empty = manifestPrintModel({ rows: [], metadata: { ...metadata, tripName: "ن".repeat(500) } });
 assert.deepEqual(empty.totals, { travellers: 0, total: 0, paid: 0, remaining: 0 }); assert.equal(empty.metadata.tripName.length, 500);
});

test("report helpers use Africa/Cairo month boundaries and safe percentages", () => {
 assert.equal(cairoMonthKey("2026-03-31T22:30:00Z"), "2026-04"); assert.equal(cairoMonthKey("not-a-date"), undefined); assert.equal(percentage(1, 0), 0); assert.equal(percentage(1, 4), 25); assert.equal(cairoMonthLabel("2026-04"), "أبريل 2026");
 const buckets = monthBuckets([{ date: "2026-03-31T22:30:00Z", bookings: 4, cancelled: 1, revenue: 1000, paid: 600 }, { date: "2026-04-15T12:00:00Z", bookings: 2, cancelled: 0, revenue: 500, paid: 500 }]);
 assert.deepEqual(buckets, [{ month: "2026-04", bookings: 6, cancelled: 1, revenue: 1500, paid: 1100, remaining: 400 }]);
 const sheet = monthlyReportSheet({ rows: buckets.map((bucket) => ({ ...bucket, date: `${bucket.month}-01T12:00:00Z` })), labels: { month: "الشهر", bookings: "الحجوزات", cancelled: "الملغاة", cancellationRate: "نسبة الإلغاء", revenue: "الإيراد", paid: "المدفوع", remaining: "المتبقي" } });
 assert.equal(sheet.rows[0].cancellationRate, 1 / 6 * 100);
});

test("manifest XLSX download response contains nonempty passenger data and valid worksheet order", async () => {
 const response = manifestDownload("xlsx", rows, metadata);
 assert.equal(response.status, 200);
 assert.equal(response.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
 assert.match(response.headers.get("content-disposition"), /^attachment; filename="manifest\.xlsx"; filename\*=UTF-8''/);
 assert.equal(response.headers.get("cache-control"), "private, no-store");
 assert.equal(response.headers.get("x-content-type-options"), "nosniff");
 const workbook = new Uint8Array(await response.arrayBuffer());
 assert.ok(workbook.length > 1_000, "download response is nonempty");
 const files = readZip(workbook);
 const sheet = files.get("xl/worksheets/sheet1.xml");
 const information = files.get("xl/worksheets/sheet2.xml");
 assertWorksheetSchemaOrder(sheet); assertWorksheetSchemaOrder(information);
 assert.match(sheet, /<c r="A2" t="inlineStr"><is><t>BK-1<\/t>/);
 assert.match(sheet, /<c r="C2" t="inlineStr"><is><t>01000000001<\/t>/, "phone remains text");
 assert.match(sheet, /<c r="I2"><v>3<\/v><\/c>/, "passenger count remains numeric");
 assert.match(sheet, /<c r="J2" s="2"><v>1500<\/v><\/c>/, "amount remains numeric");
 assert.match(sheet, /<c r="L2" s="2"><v>500<\/v><\/c>/, "remaining is derived from total minus paid");
 assert.doesNotMatch(sheet, /<v>999<\/v>/, "stale remaining is not exported");
 assert.match(sheet, /<c r="J7" s="4"><v>3500<\/v><\/c>/); assert.match(sheet, /<c r="K7" s="4"><v>2000<\/v><\/c>/); assert.match(sheet, /<c r="L7" s="4"><v>1500<\/v><\/c>/);
 assert.match(sheet, /مؤكد/); assert.match(sheet, /قيد المراجعة/); assert.doesNotMatch(sheet, /<t>(confirmed|pending)<\/t>/);
 assert.match(sheet, /&amp; &lt; &gt; &quot; &apos;/); assert.match(sheet, /rightToLeft="1"/);
 assert.ok(information.includes(metadata.tripName)); assert.ok(information.includes(metadata.date)); assert.ok(information.includes(metadata.departureId));
 const file = resolve(root, "artifacts", "admin-export", "manifest-sample.xlsx");
 await mkdir(dirname(file), { recursive: true });
 await writeFile(file, workbook);
});
