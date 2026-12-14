// Renders supabase/seed.sql and TRANSLATIONS_TO_REVIEW.md from supabase/seed/demo-data.mjs
// and messages/*.json. Pure functions (no file writes) so tests can compare output with the
// committed files.
import { readFileSync } from "node:fs";
import { seedTables } from "../supabase/seed/demo-data.mjs";

const root = new URL("../", import.meta.url);

function sqlString(value) {
  if (value.includes("\\") || value.includes("\0")) {
    throw new Error(`Seed string contains an unsupported character: ${JSON.stringify(value)}`);
  }
  return `'${value.replaceAll("'", "''")}'`;
}

export function sqlLiteral(value) {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Seed number is not finite");
    return String(value);
  }
  if (typeof value === "string") return sqlString(value);
  if (Array.isArray(value)) {
    return value.length === 0 ? "'{}'::text[]" : `array[${value.map(sqlString).join(", ")}]::text[]`;
  }
  throw new Error(`Unsupported seed value: ${JSON.stringify(value)}`);
}

export function renderSeedSql() {
  const lines = [
    "-- =============================================================================",
    "-- Travel with Abdallah - DEMO SEED DATA (generated file: do not edit by hand)",
    "-- Source: supabase/seed/demo-data.mjs  |  Regenerate with: npm run seed:generate",
    "--",
    "-- Safe to run more than once: every insert is `on conflict do nothing`, so it never",
    "-- overwrites or deletes rows the owner has edited, and it never touches users, profiles,",
    "-- bookings, payments or reviews. Rows use fixed UUIDs and are flagged is_demo = true",
    "-- (see supabase/demo-reset.sql to remove them).",
    "--",
    "-- Everything here is illustrative: no real bookings, customers, phone numbers, e-mails,",
    "-- reviews or account ids. Contact settings stay NULL until the owner fills them in.",
    "-- Apply AFTER all 8 migrations.",
    "-- =============================================================================",
    "",
    "begin;",
    "",
  ];

  for (const { table, rows } of seedTables) {
    if (rows.length === 0) continue;
    const columns = Object.keys(rows[0]);
    for (const row of rows) {
      const keys = Object.keys(row);
      if (keys.length !== columns.length || keys.some((key, i) => key !== columns[i])) {
        throw new Error(`Rows of ${table} do not share the same columns (${row.id ?? row.key})`);
      }
    }
    lines.push(`-- ${table} (${rows.length})`);
    lines.push(`insert into public.${table} (${columns.join(", ")}) values`);
    lines.push(rows.map((row) => `  (${columns.map((column) => sqlLiteral(row[column])).join(", ")})`).join(",\n"));
    lines.push("on conflict do nothing;");
    lines.push("");
  }

  lines.push("commit;", "");
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// TRANSLATIONS_TO_REVIEW.md
// ---------------------------------------------------------------------------
function flatten(object, prefix = "") {
  const out = [];
  for (const [key, value] of Object.entries(object)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object") out.push(...flatten(value, path));
    else out.push([path, String(value)]);
  }
  return out;
}

const cell = (value) => String(value).replaceAll("|", "\\|").replaceAll("\r", "").replaceAll("\n", "<br>");
const show = (value) => (Array.isArray(value) ? value.join("; ") : value);

const tableFlags = {
  trips: "language, owner-facts",
  trip_images: "language",
  trip_itinerary_items: "language, owner-facts",
  trip_extras: "language, owner-facts",
  pickup_points: "language, owner-facts",
  content_sections: "language",
  message_templates: "language, tone (customer-facing)",
  media_assets: "language",
};

function rowName(table, row) {
  return row.slug ?? row.key ?? row.page_key ?? row.section_key ?? row.id;
}

export function renderTranslationsReview() {
  const messagesAr = JSON.parse(readFileSync(new URL("messages/ar.json", root), "utf8"));
  const messagesEn = JSON.parse(readFileSync(new URL("messages/en.json", root), "utf8"));
  const arFlat = new Map(flatten(messagesAr));

  const sections = [];
  let total = 0;

  // 1. UI messages
  const messageRows = flatten(messagesEn).map(([key, en]) => `| \`messages/en.json\` \`${key}\` | ${cell(en)} | ${cell(arFlat.get(key) ?? "")} | language | [ ] |`);
  total += messageRows.length;
  sections.push(["UI messages (`messages/en.json`)", messageRows]);

  // 2. Seed content
  const titles = {
    media_assets: "Media alt text", destinations: "Destinations", trip_types: "Trip types", pickup_points: "Pickup points",
    trips: "Trips", trip_images: "Trip image alt text", trip_itinerary_items: "Trip itinerary", trip_extras: "Trip extras",
    faq_categories: "FAQ categories", faqs: "FAQs", content_pages: "Content pages", content_sections: "Content sections",
    content_items: "Content items", navigation_items: "Navigation", message_templates: "Message templates",
    site_settings: "Site settings (labels, help text, default values)",
  };
  for (const { table, rows } of seedTables) {
    const out = [];
    for (const row of rows) {
      for (const key of Object.keys(row)) {
        if (!key.endsWith("_en")) continue;
        const value = row[key];
        if (value === null || value === undefined || (Array.isArray(value) && value.length === 0)) continue;
        const arValue = row[`${key.slice(0, -3)}_ar`];
        let flags = tableFlags[table] ?? "language";
        if (table === "content_sections" && String(rowName(table, row)) === "body") flags = "language, legal (policy draft)";
        out.push(`| \`${table}[${rowName(table, row)}].${key}\` | ${cell(show(value))} | ${cell(show(arValue ?? ""))} | ${flags} | [ ] |`);
      }
    }
    if (out.length > 0) {
      total += out.length;
      sections.push([`${titles[table] ?? table} (\`${table}\`)`, out]);
    }
  }

  const lines = [
    "# English texts to review",
    "",
    "<!-- Generated file: edit supabase/seed/demo-data.mjs or messages/en.json, then run `npm run seed:generate`. -->",
    "",
    "The agent wrote every English text below (natural English, not word for word). The site owner, or someone fluent in English, must review them before launch (spec section 10). Arabic is the source language; the Arabic copy was also written by the agent and should be checked by the owner.",
    "",
    `Total English values listed: **${total}**.`,
    "",
    "Review flags:",
    "",
    "- `language`: check wording, tone and spelling.",
    "- `owner-facts`: the text states facts (inclusions, times, places, durations). Confirm they are true for the real trip; they are demo examples today.",
    "- `legal`: policy wording that needs the owner's real policy and a legal check.",
    "- `tone (customer-facing)`: message sent to customers; confirm it sounds like the company.",
    "",
    "Not listed: language names (`العربية`, `English`) are written in their own language on purpose, and brand names are proper nouns. Developer-facing documentation (README, SQL comments) is not site copy.",
    "",
  ];
  for (const [title, rows] of sections) {
    lines.push(`## ${title}`, "", "| Key | English | Arabic source | Flags | Reviewed |", "| --- | --- | --- | --- | --- |", ...rows, "");
  }
  return lines.join("\n");
}
