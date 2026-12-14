import { deflateRawSync } from "node:zlib";

export type XlsxColumnType = "text" | "number" | "money" | "date";

export type XlsxColumn = {
 header: string;
 key: string;
 width?: number;
 type: XlsxColumnType;
};

export type XlsxSheet = {
 name: string;
 rightToLeft?: boolean;
 columns: XlsxColumn[];
 rows: Record<string, unknown>[];
 /** Values keyed by column key. Written as a bold final row when supplied. */
 totals?: Record<string, unknown>;
};

export type XlsxOptions = {
 sheets: XlsxSheet[];
 title?: string;
 creator?: string;
};

const encoder = new TextEncoder();
const DOS_EPOCH_DATE = 0x0021;
const DOS_EPOCH_TIME = 0;

/**
 * Removes XML 1.0-disallowed control characters and escapes text for XML.
 * Invalid lone UTF-16 surrogates are replaced with U+FFFD by TextEncoder.
 */
export function escapeXml(value: unknown): string {
 return String(value ?? "")
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&apos;");
}

/** Prefixes potentially executable spreadsheet text with an apostrophe. */
export function protectFormulaText(value: string): string {
 return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

/** Returns a valid, non-empty Excel worksheet name. */
export function sanitizeSheetName(name: string, fallback = "Sheet"): string {
 const cleaned = String(name ?? "").replace(/[\[\]:*?\\/]/g, " ").trim();
 return (cleaned || fallback).slice(0, 31);
}

function uniqueSheetNames(sheets: XlsxSheet[]): string[] {
 const used = new Set<string>();
 return sheets.map((sheet, index) => {
  const base = sanitizeSheetName(sheet.name, `Sheet${index + 1}`);
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate.toLocaleLowerCase())) {
   const label = ` (${suffix++})`;
   candidate = `${base.slice(0, 31 - label.length)}${label}`;
  }
  used.add(candidate.toLocaleLowerCase());
  return candidate;
 });
}

function columnName(index: number): string {
 let value = index + 1;
 let name = "";
 while (value > 0) {
  const remainder = (value - 1) % 26;
  name = String.fromCharCode(65 + remainder) + name;
  value = Math.floor((value - 1) / 26);
 }
 return name;
}

function numericValue(value: unknown): number | undefined {
 if (typeof value === "number" && Number.isFinite(value)) return value;
 if (typeof value === "string" && value.trim() !== "") {
  const parsed = Number(value);
  if (Number.isFinite(parsed)) return parsed;
 }
 return undefined;
}

function cellXml(reference: string, value: unknown, type: XlsxColumnType, style: number): string {
 const numeric = type === "number" || type === "money" ? numericValue(value) : undefined;
 if (numeric !== undefined) return `<c r="${reference}"${style ? ` s="${style}"` : ""}><v>${numeric}</v></c>`;
 const text = protectFormulaText(String(value ?? ""));
 const preserve = /^\s|\s$/.test(text) ? ' xml:space="preserve"' : "";
 return `<c r="${reference}" t="inlineStr"${style ? ` s="${style}"` : ""}><is><t${preserve}>${escapeXml(text)}</t></is></c>`;
}

function sheetXml(sheet: XlsxSheet): string {
 const rows: string[] = [];
 const dimension = `${columnName(0)}1:${columnName(Math.max(sheet.columns.length - 1, 0))}${sheet.rows.length + 1 + (sheet.totals ? 1 : 0)}`;
 const view = `<sheetViews><sheetView workbookViewId="0"${sheet.rightToLeft ? ' rightToLeft="1"' : ""}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView></sheetViews>`;
 const columns = sheet.columns.map((column, index) => {
  const width = Number.isFinite(column.width) ? Math.max(1, Number(column.width)) : 16;
  return `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`;
 }).join("");
 const headerCells = sheet.columns.map((column, index) => cellXml(`${columnName(index)}1`, column.header, "text", 1)).join("");
 rows.push(`<row r="1">${headerCells}</row>`);
 for (const [rowIndex, row] of sheet.rows.entries()) {
  const cells = sheet.columns.map((column, index) => cellXml(`${columnName(index)}${rowIndex + 2}`, row[column.key], column.type, column.type === "money" ? 2 : 0)).join("");
  rows.push(`<row r="${rowIndex + 2}">${cells}</row>`);
 }
 if (sheet.totals) {
  const rowNumber = sheet.rows.length + 2;
  const cells = sheet.columns.map((column, index) => cellXml(`${columnName(index)}${rowNumber}`, sheet.totals?.[column.key], column.type, column.type === "money" ? 4 : 3)).join("");
  rows.push(`<row r="${rowNumber}">${cells}</row>`);
 }
 return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="${dimension}"/>${view}<sheetFormatPr defaultRowHeight="15"/><cols>${columns}</cols><sheetData>${rows.join("")}</sheetData></worksheet>`;
}

function crc32(bytes: Uint8Array): number {
 let crc = 0xffffffff;
 for (const byte of bytes) {
  crc ^= byte;
  for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
 }
 return (crc ^ 0xffffffff) >>> 0;
}

function u16(value: number): Uint8Array {
 return Uint8Array.of(value & 0xff, (value >>> 8) & 0xff);
}

function u32(value: number): Uint8Array {
 return Uint8Array.of(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff);
}

function concat(parts: Uint8Array[]): Uint8Array {
 const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
 let offset = 0;
 for (const part of parts) {
  output.set(part, offset);
  offset += part.length;
 }
 return output;
}

type ZipEntry = { name: string; bytes: Uint8Array };

function zip(entries: ZipEntry[]): Uint8Array {
 const localParts: Uint8Array[] = [];
 const centralParts: Uint8Array[] = [];
 let offset = 0;
 for (const entry of entries) {
  const name = encoder.encode(entry.name);
  const compressed = new Uint8Array(deflateRawSync(entry.bytes));
  const crc = crc32(entry.bytes);
  const local = concat([u32(0x04034b50), u16(20), u16(0x0800), u16(8), u16(DOS_EPOCH_TIME), u16(DOS_EPOCH_DATE), u32(crc), u32(compressed.length), u32(entry.bytes.length), u16(name.length), u16(0), name, compressed]);
  localParts.push(local);
  centralParts.push(concat([u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(8), u16(DOS_EPOCH_TIME), u16(DOS_EPOCH_DATE), u32(crc), u32(compressed.length), u32(entry.bytes.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name]));
  offset += local.length;
 }
 const central = concat(centralParts);
 const end = concat([u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(central.length), u32(offset), u16(0)]);
 return concat([...localParts, central, end]);
}

/**
 * Builds a minimal XLSX package without external dependencies. Dates deliberately
 * remain ISO-8601 inline text so timezone-free values cannot be shifted by Excel.
 */
export function buildXlsx(options: XlsxOptions): Uint8Array {
 if (!options.sheets.length) throw new Error("buildXlsx requires at least one sheet");
 const names = uniqueSheetNames(options.sheets);
 const sheetOverrides = options.sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("");
 const workbookSheets = options.sheets.map((sheet, index) => `<sheet name="${escapeXml(names[index])}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("");
 const workbookRelationships = options.sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join("");
 const entries: ZipEntry[] = [
  { name: "[Content_Types].xml", bytes: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${sheetOverrides}</Types>`) },
  { name: "_rels/.rels", bytes: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`) },
  { name: "docProps/core.xml", bytes: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escapeXml(options.title ?? "")}</dc:title><dc:creator>${escapeXml(options.creator ?? "")}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">1980-01-01T00:00:00Z</dcterms:created></cp:coreProperties>`) },
  { name: "xl/workbook.xml", bytes: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${workbookSheets}</sheets></workbook>`) },
  { name: "xl/_rels/workbook.xml.rels", bytes: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${workbookRelationships}<Relationship Id="rId${options.sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
  { name: "xl/styles.xml", bytes: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#\,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`) },
 ];
 options.sheets.forEach((sheet, index) => entries.push({ name: `xl/worksheets/sheet${index + 1}.xml`, bytes: encoder.encode(sheetXml(sheet)) }));
 return zip(entries);
}
