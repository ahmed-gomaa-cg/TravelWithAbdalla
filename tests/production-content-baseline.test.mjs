import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import * as seed from "../supabase/seed/demo-data.mjs";
import { visibleSqlStatements } from "../scripts/prepare-production-schema.mjs";
import {
  OUTPUT_PATH, TARGET_TABLES, GUARDED_TABLES, SCHEMA_ROUTINES,
  buildArtifacts, forbiddenTextFields, parseArguments, runCli, sqlLiteral,
} from "../scripts/prepare-production-content-baseline.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifact = buildArtifacts();
const baseline = await readFile(path.join(root, OUTPUT_PATH), "utf8");
const schema = await readFile(path.join(root, "supabase-setup/production-schema.sql"), "utf8");
const ownerId = "11111111-1111-4111-8111-111111111111";
const metadataStub = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create schema storage;
create schema extensions;
create table auth.users(id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text);
create function storage.foldername(text) returns text[] language sql immutable as $$
  select string_to_array($1, '/')
$$;
grant usage on schema storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
grant select on storage.buckets to anon, authenticated, service_role;
alter table storage.objects enable row level security;
`;

async function addOwner(db, id = ownerId, active = true) {
  await db.query("insert into auth.users(id, email) values ($1, 'owner@example.invalid')", [id]);
  await db.query("insert into public.profiles(id, role, display_name, is_active) values ($1, 'owner', 'Owner fixture', $2)", [id, active]);
}

async function fixture(owners = 1) {
  const db = new PGlite();
  try {
    await db.exec(metadataStub);
    // Apply the untouched checked-in bundle, including its three migration-owned templates.
    await db.exec(schema);
    if (owners >= 1) await addOwner(db);
    if (owners >= 2) await addOwner(db, "22222222-2222-4222-8222-222222222222");
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

async function rows(db, table) {
  return (await db.query(`select to_jsonb(t)::text as row from ${table} as t order by to_jsonb(t)::text`)).rows;
}

async function snapshot(db) {
  const inventory = await db.query(`
    select n.nspname as schema_name, c.relname as table_name
    from pg_catalog.pg_class as c join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
    where n.nspname in ('public', 'auth', 'storage') and c.relkind in ('r', 'p')
    order by n.nspname, c.relname
  `);
  const result = {};
  for (const { schema_name, table_name } of inventory.rows) {
    const table = `${schema_name}.${table_name}`;
    result[table] = await rows(db, table);
  }
  return result;
}

async function refusedWithoutChanges(db, pattern) {
  const before = await snapshot(db);
  await assert.rejects(db.exec(baseline), pattern);
  await db.exec("ROLLBACK;");
  assert.deepEqual(await snapshot(db), before);
}

async function insertRow(db, table, row) {
  await db.exec(`insert into public.${table} (${Object.keys(row).join(", ")}) values (${Object.values(row).map(sqlLiteral).join(", ")});`);
}

function collector() {
  let output = "";
  return { write(chunk) { output += String(chunk); }, value() { return output; } };
}

test("baseline generator is deterministic, import-safe, and reuses final seed objects without mutating them", async () => {
  const before = JSON.stringify(seed.seedTables);
  const second = buildArtifacts();
  assert.equal(second.sql, baseline);
  assert.equal(artifact.sql, second.sql);
  assert.deepEqual(second.counts, { message_templates: 12, navigation_items: 15, content_pages: 7, content_sections: 9, content_items: 6 });
  assert.equal(JSON.stringify(seed.seedTables), before);
  assert.equal(second.excluded.length, 11);
  assert.equal(second.tables.content_sections.find((row) => row.section_key === "hero").title_en, "Your invitation to discover Egypt");
  assert.ok(second.tables.navigation_items.some((row) => row.href === "/destinations"));
  assert.ok(second.tables.content_sections.every((row) => row.media_id === null));
  assert.ok(second.tables.content_pages.every((row) => row.og_media_id === null));
  assert.ok(second.tables.content_sections.every((row) => row.page_id !== seed.content_pages.find((page) => page.page_key === "contact").id));
  for (const [table, expected] of Object.entries(second.tables)) {
    for (const row of expected) {
      const original = seed[table].find((candidate) => candidate.id === row.id);
      const normalized = { ...original, is_demo: false };
      if ("media_id" in normalized) normalized.media_id = null;
      if ("og_media_id" in normalized) normalized.og_media_id = null;
      if (table === "content_pages" && row.page_key === "about") normalized.is_published = false;
      assert.deepEqual(row, normalized);
      assert.deepEqual(forbiddenTextFields(row), []);
    }
  }
  const stdout = collector();
  const write = process.stdout.write;
  process.stdout.write = stdout.write.bind(stdout);
  try {
    await import("../scripts/prepare-production-content-baseline.mjs?import-safety");
  } finally {
    process.stdout.write = write;
  }
  assert.equal(stdout.value(), "");
});

test("forbidden words exclude section/item rows and fail closed for any would-be-emitted text", () => {
  for (const word of ["تجريبي", "تجريبية", "التجريبية", "Sample", "sample", "DEMO"]) {
    const source = structuredClone({
      content_pages: seed.content_pages, content_sections: seed.content_sections,
      content_items: seed.content_items, navigation_items: seed.navigation_items, message_templates: seed.message_templates,
    });
    source.content_sections[0].title_ar = word;
    source.content_items[0].body_en = word;
    const result = buildArtifacts(source);
    assert.ok(result.excluded.some((row) => row.id === source.content_sections[0].id && /Forbidden text/.test(row.reason)));
    assert.ok(result.excluded.some((row) => row.id === source.content_items[0].id && /Forbidden text/.test(row.reason)));
    source.message_templates[0].body_en = word;
    assert.throws(() => buildArtifacts(source), /Refused forbidden emitted text/);
    source.message_templates[0] = seed.message_templates[0];
    source.navigation_items[0].label_en = word;
    assert.throws(() => buildArtifacts(source), /Refused forbidden emitted text/);
    source.navigation_items[0] = seed.navigation_items[0];
    source.content_pages[0].seo_description_ar = word;
    assert.throws(() => buildArtifacts(source), /Refused forbidden emitted text/);
  }
  assert.deepEqual(forbiddenTextFields({ body_en: "demo" }), [], "DEMO is explicitly case-sensitive");
});

test("SQL literal escaping round-trips quotes, newlines, backslashes and placeholder arrays", async () => {
  const db = new PGlite();
  try {
    for (const value of ["I'd like to book", "سطر\nسطر", "a\\b'c\r\n\t\b\f", "'); DROP TABLE x; --", "Egypt’s landmarks"]) {
      const result = await db.query(`select ${sqlLiteral(value)}::text as value`);
      assert.equal(result.rows[0].value, value);
    }
    assert.match(sqlLiteral("a\nb"), /^E'/);
    assert.match(sqlLiteral(["ref", "customer_name"]), /^array\[/);
    assert.deepEqual((await db.query(`select ${sqlLiteral(["ref", "a'b", "x\ny"])} as value`)).rows[0].value, ["ref", "a'b", "x\ny"]);
    assert.throws(() => sqlLiteral(undefined), /Unsupported/);
    assert.throws(() => sqlLiteral("\0"), /Unsupported/);
  } finally {
    await db.close();
  }
});

test("CLI defaults to read-only dry-run, rejects alternate paths, and checks the committed SQL exactly", async () => {
  const before = await stat(path.join(root, OUTPUT_PATH));
  const stdout = collector();
  const stderr = collector();
  assert.equal(await runCli([], { stdout, stderr }), 0);
  assert.match(stdout.value(), /DRY RUN: no files written/);
  assert.match(stdout.value(), /EXCLUDED content_sections\//);
  assert.match(stdout.value(), /EXCLUDED content_items\//);
  assert.match(stdout.value(), /Forbidden text/);
  assert.equal(await runCli(["--check"], { stdout, stderr }), 0);
  assert.match(stdout.value(), /exact generated output/);
  assert.equal(await runCli(["--output", "elsewhere.sql"], { stdout, stderr }), 1);
  assert.throws(() => parseArguments(["--write", "--check"]), /Usage/);
  assert.equal(await readFile(path.join(root, OUTPUT_PATH), "utf8"), baseline);
  assert.equal((await stat(path.join(root, OUTPUT_PATH))).mtimeMs, before.mtimeMs);
  const source = await readFile(path.join(root, "scripts/prepare-production-content-baseline.mjs"), "utf8");
  assert.doesNotMatch(source, /process\.env|dotenv|node:(?:http|https|net|tls|dns)|\bfetch\s*\(|child_process|execFile|spawn\s*\(/i);
  assert.equal((source.match(/\bwriteFile\s*\(/g) ?? []).length, 1);
  assert.match(source, /writeFile\(path\.join\(ROOT, OUTPUT_PATH\)/);
  assert.match(source, /flag: "wx"/);
});

test("static SQL scan permits only transaction controls, guards, allowed inserts and read-only postflight", () => {
  const statements = visibleSqlStatements(baseline);
  assert.deepEqual(statements.map((statement) => statement.match(/^\w+/)[0].toUpperCase()), [
    "BEGIN", "SET", "SET", "DO", "INSERT", "INSERT", "INSERT", "INSERT", "INSERT", "COMMIT", "SELECT", "SELECT",
  ]);
  assert.match(baseline, /SET LOCAL lock_timeout = '5s';/);
  assert.match(baseline, /SET LOCAL statement_timeout = '20s';/);
  assert.match(baseline, /Target Supabase project ref: wvcuegumvlwbsxwhzxqz/);
  const inserts = statements.filter((statement) => /^INSERT\b/i.test(statement));
  assert.deepEqual(inserts.map((statement) => statement.match(/^INSERT INTO public\.(\w+)/)[1]), TARGET_TABLES);
  for (const statement of inserts) {
    if (/^INSERT INTO public\.message_templates\b/.test(statement)) assert.match(statement, /ON CONFLICT \(key\) DO NOTHING$/);
    else assert.doesNotMatch(statement, /\bON CONFLICT\b/);
    assert.doesNotMatch(statement, /\b(?:SELECT|RETURNING|UPDATE|DELETE|TRUNCATE|CREATE|ALTER|DROP|GRANT)\b/i);
  }
  const guardBody = baseline.match(/DO \$content_baseline_guard\$([\s\S]*?)\$content_baseline_guard\$/)[1];
  const visibleGuard = visibleSqlStatements(guardBody).join(";\n");
  assert.doesNotMatch(visibleGuard, /\b(?:INSERT|UPDATE|DELETE|TRUNCATE|CREATE|ALTER|DROP|GRANT|REVOKE|EXECUTE|PERFORM|CALL)\b/i);
  assert.doesNotMatch(visibleGuard, /\bpublic\.message_templates\s*\)/);
  assert.match(visibleGuard, /LOCK TABLE public\.message_templates[\s\S]*IN SHARE ROW EXCLUSIVE MODE/);
  for (const statement of statements.slice(-2)) {
    assert.doesNotMatch(statement, /\b(?:INSERT|UPDATE|DELETE|TRUNCATE|CREATE|ALTER|DROP|GRANT|REVOKE|CALL)\b/i);
  }
});

test("untouched production bundle plus owner accepts baseline, preserves migration rows byte-for-byte, and seeds only structural rows", async () => {
  const db = await fixture();
  try {
    const before = await snapshot(db);
    const oldTemplates = (await db.query("select * from public.message_templates order by key")).rows;
    assert.equal(oldTemplates.length, 3);
    const result = await db.exec(baseline);
    const postflight = result.at(-2).rows;
    assert.deepEqual(postflight, Object.entries(artifact.counts).map(([table_name, row_count]) => ({ table_name, row_count, demo_rows: 0 })).sort((a, b) => a.table_name.localeCompare(b.table_name)));
    assert.deepEqual(result.at(-1).rows, seed.message_templates.map((row) => ({ key: row.key, present: true })).sort((a, b) => a.key.localeCompare(b.key)));
    for (const row of oldTemplates) {
      assert.deepEqual((await db.query("select * from public.message_templates where key = $1", [row.key])).rows, [row]);
    }
    for (const [table, expected] of Object.entries(artifact.tables)) {
      const actual = (await db.query(`select * from public.${table} order by id`)).rows;
      assert.equal(actual.length, expected.length);
      for (const row of actual) {
        assert.equal(row.is_demo, false);
        assert.deepEqual(forbiddenTextFields(row), []);
        const original = expected.find((candidate) => candidate.id === row.id);
        if (original) {
          const projection = Object.fromEntries(Object.keys(original).map((key) => [key, row[key]]));
          assert.deepEqual(projection, original);
        } else {
          assert.ok(table === "message_templates" && oldTemplates.some((old) => old.id === row.id));
        }
      }
    }
    assert.deepEqual((await db.query("select page_key from public.content_pages where is_published order by page_key")).rows.map((row) => row.page_key), ["contact", "groups", "home"]);
    assert.equal((await db.query("select count(*)::integer as n from public.navigation_items where placement = 'footer_policies' and is_visible")).rows[0].n, 0);
    const after = await snapshot(db);
    for (const table of Object.keys(before).filter((table) => !TARGET_TABLES.some((target) => table === `public.${target}`))) {
      assert.deepEqual(after[table], before[table], `${table} must stay unchanged`);
    }
    await refusedWithoutChanges(db, /is not empty/);
  } finally {
    await db.close();
  }
});

test("pre-existing edited and extra templates are preserved, not an emptiness refusal", async () => {
  const db = await fixture();
  try {
    await db.query("update public.message_templates set body_ar = 'نص المالك', body_en = 'Owner-authored text', is_active = false where key = 'email.booking_received_customer'");
    await db.exec(`insert into public.message_templates(key, channel, label_ar, body_ar, is_demo)
      values ('whatsapp.booking_confirmed', 'whatsapp', 'قالب المالك', 'رسالة المالك', true),
             ('email.owner_custom', 'email', 'قالب إضافي', 'رسالة إضافية', false);`);
    const before = (await db.query("select * from public.message_templates order by key")).rows;
    const result = await db.exec(baseline);
    assert.deepEqual(result.at(-2).rows.find((row) => row.table_name === "message_templates"), { table_name: "message_templates", row_count: 13, demo_rows: 1 });
    for (const row of before) {
      assert.deepEqual((await db.query("select * from public.message_templates where key = $1", [row.key])).rows, [row]);
    }
    assert.ok(result.at(-1).rows.every((row) => row.present));
  } finally {
    await db.close();
  }
});

test("a pre-existing row in each guarded table refuses before any write", async (t) => {
  for (const table of GUARDED_TABLES) {
    await t.test(table, async () => {
      const db = await fixture();
      try {
        const row = artifact.tables[table][0];
        if (table === "content_sections") {
          await insertRow(db, "content_pages", artifact.tables.content_pages.find((page) => page.id === row.page_id));
        }
        if (table === "content_items") {
          const section = artifact.tables.content_sections.find((section) => section.id === row.section_id);
          await insertRow(db, "content_pages", artifact.tables.content_pages.find((page) => page.id === section.page_id));
          await insertRow(db, "content_sections", section);
        }
        await insertRow(db, table, row);
        await refusedWithoutChanges(db, new RegExp(`public\\.${table} is not empty`));
      } finally {
        await db.close();
      }
    });
  }
});

test("a late insert failure rolls back templates and all earlier structural inserts", async () => {
  const db = await fixture();
  try {
    await db.exec("alter table public.content_items add constraint baseline_test_refusal check (false);");
    await refusedWithoutChanges(db, /baseline_test_refusal/);
    assert.equal((await db.query("select count(*)::integer as n from public.message_templates")).rows[0].n, 3);
  } finally {
    await db.close();
  }
});

test("zero, inactive-only, or two active owners refuse with no changes", async (t) => {
  for (const owners of [0, "inactive", 2]) {
    await t.test(String(owners), async () => {
      const db = await fixture(owners === "inactive" ? 0 : owners);
      try {
        if (owners === "inactive") await addOwner(db, ownerId, false);
        await refusedWithoutChanges(db, /exactly one active owner is required/);
      } finally {
        await db.close();
      }
    });
  }
});

test("each booking-maintenance schema marker is required before writes", async (t) => {
  for (const marker of ["public.booking_phone_daily_limits", ...SCHEMA_ROUTINES]) {
    await t.test(marker, async () => {
      const db = await fixture();
      try {
        await db.exec(marker.includes("(") ? `drop function ${marker};` : `drop table ${marker};`);
        await refusedWithoutChanges(db, /required production (?:schema markers are missing|table is missing)/);
      } finally {
        await db.close();
      }
    });
  }
});

test("each target table and profiles must exist", async (t) => {
  for (const table of [...TARGET_TABLES, "profiles"]) {
    await t.test(table, async () => {
      const db = await fixture();
      try {
        await db.exec(`drop table public.${table} cascade;`);
        await refusedWithoutChanges(db, /required production table is missing/);
      } finally {
        await db.close();
      }
    });
  }
});

test("non-postgres execution refuses before any write", async () => {
  const db = await fixture();
  try {
    const before = await snapshot(db);
    await db.exec("set role service_role;");
    await assert.rejects(db.exec(baseline), /use the postgres SQL Editor role/);
    await db.exec("rollback; reset role;");
    assert.deepEqual(await snapshot(db), before);
  } finally {
    await db.close();
  }
});

test("Arabic handoff stays within 80 lines and inventories all emitted visible copy and exclusions", async () => {
  const doc = await readFile(path.join(root, "docs/production-content-baseline.md"), "utf8");
  assert.ok(doc.trimEnd().split("\n").length <= 80);
  for (const table of TARGET_TABLES) {
    for (const row of artifact.tables[table]) {
      for (const [key, value] of Object.entries(row)) {
        if (/_(ar|en)$/.test(key) && typeof value === "string" && value) {
          assert.ok(doc.includes(value.replaceAll("\n", " ⏎ ")), `${table}/${row.id}/${key} must be listed verbatim`);
        }
      }
    }
  }
  for (const row of artifact.excluded) assert.ok(doc.includes(row.id), `excluded ${row.id} must be documented`);
});
