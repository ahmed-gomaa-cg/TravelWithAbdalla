import { lstat, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  content_pages, content_sections, content_items, navigation_items, message_templates,
} from "../supabase/seed/demo-data.mjs";

export const OUTPUT_PATH = "supabase-setup/production-content-baseline.sql";
export const PROJECT_REF = "wvcuegumvlwbsxwhzxqz";
export const GUARDED_TABLES = ["navigation_items", "content_pages", "content_sections", "content_items"];
export const TARGET_TABLES = ["message_templates", ...GUARDED_TABLES];
export const SCHEMA_ROUTINES = [
  "public._admin_create_booking_internal(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb,boolean)",
  "public.admin_record_payment(uuid,numeric,text,text,text,text,text)",
  "public.expire_booking_holds()",
  "public.complete_past_bookings()",
];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = { content_pages, content_sections, content_items, navigation_items, message_templates };
const PAGE_KEYS = ["home", "about", "groups", "contact", "policy-cancellation", "policy-privacy", "policy-terms"];
const PUBLIC_PAGES = new Set(["home", "groups", "contact"]);
const FORBIDDEN_TEXT = /تجريبي|تجريبية|التجريبية|[Ss]ample|DEMO/u;
const COLUMNS = {
  message_templates: ["id", "key", "channel", "label_ar", "label_en", "body_ar", "body_en", "placeholders", "sort_order", "is_active", "is_demo"],
  navigation_items: ["id", "placement", "parent_id", "label_ar", "label_en", "href", "sort_order", "is_visible", "open_in_new_tab", "is_demo"],
  content_pages: ["id", "page_key", "title_ar", "title_en", "seo_title_ar", "seo_title_en", "seo_description_ar", "seo_description_en", "og_media_id", "is_published", "is_demo"],
  content_sections: ["id", "page_id", "section_key", "kind", "eyebrow_ar", "eyebrow_en", "title_ar", "title_en", "body_ar", "body_en", "cta_label_ar", "cta_label_en", "cta_url", "media_id", "sort_order", "is_visible", "is_demo"],
  content_items: ["id", "section_id", "icon_key", "title_ar", "title_en", "body_ar", "body_en", "url", "sort_order", "is_visible", "is_demo"],
};

export function forbiddenTextFields(row) {
  return Object.entries(row)
    .filter(([key, value]) => /_(ar|en)$/.test(key) && typeof value === "string" && FORBIDDEN_TEXT.test(value))
    .map(([key]) => key);
}

export function sqlLiteral(value) {
  if (value === null) return "NULL";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) return `array[${value.map(sqlLiteral).join(", ")}]::text[]`;
  if (typeof value !== "string" || value.includes("\0")) throw new Error("Unsupported SQL literal.");
  const escaped = value.replaceAll("'", "''");
  if (/[\\\n\r\t]/.test(value) || value.includes("\b") || value.includes("\f")) {
    return `E'${escaped.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\r", "\\r").replaceAll("\t", "\\t").replaceAll("\b", "\\b").replaceAll("\f", "\\f")}'`;
  }
  return `'${escaped}'`;
}

function compareId(left, right) {
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

export function buildArtifacts(source = SOURCE) {
  const excluded = [];
  const adjustments = [];
  const pages = source.content_pages.filter((row) => PAGE_KEYS.includes(row.page_key));
  if (pages.length !== 7 || new Set(pages.map((row) => row.page_key)).size !== 7
      || source.message_templates.length !== 12 || source.navigation_items.length !== 15) {
    throw new Error("Seed inventory changed: review the required 7 pages, 12 templates, and 15 navigation rows.");
  }
  const pageById = new Map(source.content_pages.map((row) => [row.id, row]));
  const sectionById = new Map(source.content_sections.map((row) => [row.id, row]));
  const exclude = (table, row, reason) => excluded.push({ table, id: row.id, reason });
  for (const row of source.content_pages) {
    if (!PAGE_KEYS.includes(row.page_key)) exclude("content_pages", row, "Page outside the baseline scope.");
  }
  const sections = source.content_sections.filter((row) => {
    const page = pageById.get(row.page_id);
    const fields = forbiddenTextFields(row);
    const reasons = [];
    if (!PUBLIC_PAGES.has(page?.page_key)) reasons.push(`Page ${page?.page_key ?? "unknown"}: no about/policy or out-of-scope sections.`);
    if (fields.length) reasons.push(`Forbidden text in ${fields.join(", ")}.`);
    if (reasons.length) exclude("content_sections", row, reasons.join(" "));
    return reasons.length === 0;
  });
  const sectionIds = new Set(sections.map((row) => row.id));
  const items = source.content_items.filter((row) => {
    const section = sectionById.get(row.section_id);
    const fields = forbiddenTextFields(row);
    const reasons = [];
    if (!sectionIds.has(row.section_id)) reasons.push(`Parent section ${section?.section_key ?? "unknown"} excluded or outside scope.`);
    if (fields.length) reasons.push(`Forbidden text in ${fields.join(", ")}.`);
    if (reasons.length) exclude("content_items", row, reasons.join(" "));
    return reasons.length === 0;
  });
  const normalize = (table, rows) => rows.map((sourceRow) => {
    const row = { ...sourceRow, is_demo: false };
    for (const key of ["media_id", "og_media_id"]) {
      if (key in row) {
        if (row[key] !== null) adjustments.push(`${table}/${row.id}: ${key} cleared; no media is inserted.`);
        row[key] = null;
      }
    }
    if (table === "content_pages" && !PUBLIC_PAGES.has(row.page_key)) row.is_published = false;
    const fields = forbiddenTextFields(row);
    if (fields.length) throw new Error(`Refused forbidden emitted text: ${table}/${row.id}: ${fields.join(", ")}.`);
    if (new Set(Object.keys(row)).size !== COLUMNS[table].length
        || COLUMNS[table].some((key) => !(key in row))) throw new Error(`Unexpected seed columns in ${table}/${row.id}.`);
    return row;
  }).sort(compareId);
  const tables = {
    message_templates: normalize("message_templates", source.message_templates),
    navigation_items: normalize("navigation_items", source.navigation_items),
    content_pages: normalize("content_pages", pages),
    content_sections: normalize("content_sections", sections),
    content_items: normalize("content_items", items),
  };
  for (const [table, rows] of Object.entries(tables)) {
    if (!rows.length || new Set(rows.map((row) => row.id)).size !== rows.length) throw new Error(`Empty or duplicate baseline IDs in ${table}.`);
  }
  excluded.sort((a, b) => a.table < b.table ? -1 : a.table > b.table ? 1 : compareId(a, b));
  adjustments.sort();
  const counts = Object.fromEntries(Object.entries(tables).map(([table, rows]) => [table, rows.length]));
  const templateKeys = tables.message_templates.map((row) => row.key);
  const requiredTables = [...TARGET_TABLES, "profiles", "booking_phone_daily_limits"];
  const markerChecks = SCHEMA_ROUTINES.map((signature) => `to_regprocedure(${sqlLiteral(signature)}) IS NULL`).join("\n     OR ");
  const missingTables = requiredTables.map((table) => `    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_class AS c
      JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = ${sqlLiteral(table)} AND c.relkind IN ('r', 'p')
    ) THEN
      RAISE EXCEPTION 'Content-baseline guard refused: required production table is missing: ${table}.' USING ERRCODE = '55000';
    END IF;`).join("\n");
  const emptyChecks = [...GUARDED_TABLES].reverse().map((table) => `  IF EXISTS (SELECT 1 FROM public.${table}) THEN
    RAISE EXCEPTION 'Content-baseline guard refused: public.${table} is not empty; stop, do not edit or rerun.' USING ERRCODE = '55000';
  END IF;`).join("\n");
  const insert = (table) => `-- ${table}: ${counts[table]} source rows; inserted rows are non-demo.
INSERT INTO public.${table} (${COLUMNS[table].join(", ")})
VALUES
${tables[table].map((row) => `  (${COLUMNS[table].map((key) => sqlLiteral(row[key])).join(", ")})`).join(",\n")}${table === "message_templates" ? "\nON CONFLICT (key) DO NOTHING" : ""};`;
  const postflight = TARGET_TABLES.map((table) => `SELECT '${table}'::text AS table_name, count(*)::integer AS row_count,
       count(*) FILTER (WHERE is_demo)::integer AS demo_rows
FROM public.${table}`).join("\nUNION ALL\n");
  const sql = `-- Travel with Abdallah: one-time owner-run structural content baseline.
-- Generated by scripts/prepare-production-content-baseline.mjs; do not edit this SQL.
-- Target Supabase project ref: ${PROJECT_REF}
-- The owner must verify this exact project in the Dashboard; SQL cannot prove project identity.
-- Run the complete file once in the PROD SQL Editor as postgres after reviewing the companion doc.
-- Any refusal means STOP: do not edit guards, remove rows, or rerun. No automatic application.
-- Existing templates (including owner edits, IDs, and flags) are preserved by key, never replaced.
-- No business data, media, settings, accounts, bookings, or draft section text is inserted.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '20s';

DO $content_baseline_guard$
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Content-baseline guard refused: use the postgres SQL Editor role.' USING ERRCODE = '42501';
  END IF;
${missingTables}
  IF ${markerChecks} THEN
    RAISE EXCEPTION 'Content-baseline guard refused: required production schema markers are missing.' USING ERRCODE = '55000';
  END IF;

  -- Serialize baseline attempts and block concurrent edits until commit or refusal.
  LOCK TABLE ${[...TARGET_TABLES, "profiles"].map((table) => `public.${table}`).join(", ")}
    IN SHARE ROW EXCLUSIVE MODE;
  IF (SELECT count(*) FROM public.profiles WHERE role = 'owner' AND is_active) <> 1 THEN
    RAISE EXCEPTION 'Content-baseline guard refused: exactly one active owner is required.' USING ERRCODE = '55000';
  END IF;
${emptyChecks}
END
$content_baseline_guard$;

${TARGET_TABLES.map(insert).join("\n\n")}

COMMIT;

-- READ-ONLY POSTFLIGHT: expected baseline counts are templates >= 12, navigation 15,
-- pages 7, sections ${counts.content_sections}, items ${counts.content_items}; all newly inserted rows have zero demo flags.
-- Existing template rows are preserved, so their flags and total count must be reviewed, not rewritten.
${postflight}
ORDER BY table_name;

-- All 12 required keys must show present = true. No message bodies or account data are exposed.
SELECT required.key, template.id IS NOT NULL AS present
FROM unnest(${sqlLiteral(templateKeys)}) AS required(key)
LEFT JOIN public.message_templates AS template ON template.key = required.key
ORDER BY required.key;
`;
  return { sql, tables, counts, excluded, adjustments };
}

export function parseArguments(argv) {
  if (!argv.length) return "dry-run";
  if (argv.length === 1 && argv[0] === "--write") return "write";
  if (argv.length === 1 && argv[0] === "--check") return "check";
  throw new Error("Usage: node scripts/prepare-production-content-baseline.mjs [--write|--check]");
}

async function readOutput() {
  const directory = path.join(ROOT, "supabase-setup");
  const directoryStat = await lstat(directory);
  if (directoryStat.isSymbolicLink() || !directoryStat.isDirectory()) throw new Error("Unsafe output directory.");
  const file = path.join(ROOT, OUTPUT_PATH);
  try {
    const stat = await lstat(file);
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Unsafe output file.");
    return await readFile(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export async function runCli(argv, { stdout = process.stdout, stderr = process.stderr } = {}) {
  try {
    const mode = parseArguments(argv);
    const artifact = buildArtifacts();
    const existing = await readOutput();
    if (mode === "write") {
      // Exclusive create avoids overwriting an independently created handoff.
      // Differing existing output requires manual overlap review; exact output needs no write.
      if (existing !== null && existing !== artifact.sql) throw new Error("Existing output differs; refusing to overwrite it. Review the overlap manually.");
      if (existing === null) await writeFile(path.join(ROOT, OUTPUT_PATH), artifact.sql, { encoding: "utf8", flag: "wx" });
      stdout.write(`WROTE ${OUTPUT_PATH} (deterministic; existing exact output left unchanged).\n`);
    } else if (mode === "check") {
      if (existing !== artifact.sql) throw new Error(`Generated output missing or stale: ${OUTPUT_PATH}.`);
      stdout.write(`CHECKED ${OUTPUT_PATH}: exact generated output.\n`);
    } else {
      stdout.write("DRY RUN: no files written.\n");
    }
    stdout.write(`COUNTS ${JSON.stringify(artifact.counts)}\n`);
    stdout.write("Templates: insert missing keys only; existing rows remain unchanged.\n");
    for (const row of artifact.excluded) stdout.write(`EXCLUDED ${row.table}/${row.id}: ${row.reason}\n`);
    for (const adjustment of artifact.adjustments) stdout.write(`ADJUSTED ${adjustment}\n`);
    return 0;
  } catch (error) {
    stderr.write(`ERROR: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = await runCli(process.argv.slice(2));
}
