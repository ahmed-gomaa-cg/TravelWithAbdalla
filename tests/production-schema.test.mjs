import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BUNDLE_PATH,
  GENERATOR_PATH,
  MANIFEST_PATH,
  ProductionSchemaError,
  assertTransactionSafe,
  buildArtifacts,
  prepareArtifacts,
  readMigrationInputs,
  runCli,
  sha256,
} from "../scripts/prepare-production-schema.mjs";

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXPECTED_MIGRATIONS = [
  "20261022000100_helpers.sql",
  "20261022000200_catalog_tables.sql",
  "20261022000300_booking_tables.sql",
  "20261022000400_content_settings_tables.sql",
  "20261022000500_profiles_and_access.sql",
  "20261022000600_audit_triggers.sql",
  "20261022000700_privileges_and_rls.sql",
  "20261022000800_storage.sql",
  "20261023000100_booking_flow.sql",
  "20261024000100_admin_operations.sql",
  "20261024000300_admin_bookings.sql",
  "20261024000600_admin_content.sql",
  "20261024000700_admin_engagement.sql",
  "20261025000100_admin_payment_receipts.sql",
  "20261025000200_booking_integrity.sql",
];

const EXPECTED_TABLES = [
  "blog_posts",
  "booking_events",
  "booking_phone_daily_limits",
  "bookings",
  "content_items",
  "content_pages",
  "content_sections",
  "destinations",
  "faq_categories",
  "faqs",
  "inquiries",
  "media_assets",
  "message_templates",
  "navigation_items",
  "offers",
  "payments",
  "pickup_points",
  "profiles",
  "reviews",
  "site_settings",
  "trip_departures",
  "trip_extras",
  "trip_images",
  "trip_itinerary_items",
  "trip_pickups",
  "trip_types",
  "trips",
];

const EMPTY_APP_TABLES = EXPECTED_TABLES.filter((name) => name !== "message_templates");
const METADATA_STUB = `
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
create table storage.buckets(
  id text primary key,
  name text,
  public boolean,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table storage.objects(
  id uuid primary key default gen_random_uuid(),
  bucket_id text,
  name text
);
create function storage.foldername(text) returns text[] language sql immutable as $$
  select string_to_array($1, '/')
$$;
grant usage on schema storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
grant select on storage.buckets to anon, authenticated, service_role;
alter table storage.objects enable row level security;
`;

function outputCollector() {
  let value = "";
  return {
    stream: { write(chunk) { value += String(chunk); return true; } },
    value: () => value,
  };
}

async function makeFixtureRoot() {
  const root = await mkdtemp(path.join(tmpdir(), "twa-production-schema-"));
  await mkdir(path.join(root, "supabase", "migrations"), { recursive: true });
  await mkdir(path.join(root, "supabase-setup"), { recursive: true });
  await mkdir(path.join(root, "scripts"), { recursive: true });
  const sourceMigrations = await readMigrationInputs(workspace);
  for (const migration of sourceMigrations) {
    await writeFile(path.join(root, "supabase", "migrations", migration.name), migration.bytes);
  }
  await writeFile(
    path.join(root, GENERATOR_PATH),
    await readFile(path.join(workspace, GENERATOR_PATH)),
  );
  return root;
}

async function applyFreshBundle(bundleBytes) {
  const db = new PGlite();
  try {
    await db.exec(METADATA_STUB);
    await db.exec(bundleBytes.toString("utf8"));
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

test("module import is side-effect free and exports pure preparation functions", async () => {
  let output = "";
  const originalWrite = process.stdout.write;
  process.stdout.write = function capture(chunk) {
    output += String(chunk);
    return true;
  };
  try {
    const imported = await import(`../scripts/prepare-production-schema.mjs?purity=${Date.now()}`);
    assert.equal(typeof imported.buildArtifacts, "function");
    assert.equal(typeof imported.assertTransactionSafe, "function");
  } finally {
    process.stdout.write = originalWrite;
  }
  assert.equal(output, "");
});

test("current migration inventory is exactly 15 files in the approved order", async () => {
  const migrations = await readMigrationInputs(workspace);
  assert.deepEqual(migrations.map(({ name }) => name), EXPECTED_MIGRATIONS);
  assert.equal(migrations.at(-1).name, "20261025000200_booking_integrity.sql");
});

test("bundle and manifest are deterministic and preserve every migration byte-for-byte", async () => {
  const migrations = await readMigrationInputs(workspace);
  const generatorBytes = await readFile(path.join(workspace, GENERATOR_PATH));
  const first = buildArtifacts({ migrations, generatorBytes });
  const second = buildArtifacts({ migrations, generatorBytes });
  assert.ok(first.bundleBytes.equals(second.bundleBytes));
  assert.ok(first.manifestBytes.equals(second.manifestBytes));
  assert.equal("generatedAt" in first.manifest, false);
  assert.equal(first.manifest.migrationCount, 15);
  assert.equal(first.manifest.generator.sha256, sha256(generatorBytes));
  assert.deepEqual([...first.objects.tables].sort(), EXPECTED_TABLES);
  assert.equal(first.objects.views.includes("public_reviews"), true);

  let previousIndex = -1;
  for (const [index, migration] of migrations.entries()) {
    const occurrence = first.bundleBytes.indexOf(migration.bytes);
    assert.ok(occurrence > previousIndex, `${migration.name} must appear in order`);
    assert.equal(first.bundleBytes.indexOf(migration.bytes, occurrence + 1), -1, `${migration.name} must appear once`);
    previousIndex = occurrence;
    assert.deepEqual(first.manifest.migrations[index], {
      file: migration.name,
      bytes: migration.bytes.length,
      sha256: sha256(migration.bytes),
    });
  }

  const sql = first.bundleBytes.toString("utf8");
  assert.match(sql, /^-- Travel with Abdallah: fresh production schema handoff only\./);
  assert.match(sql, /Target Supabase project ref: wvcuegumvlwbsxwhzxqz/);
  assert.match(sql, /This SQL cannot verify host or\n-- project identity/);
  assert.equal((sql.match(/^BEGIN;$/gm) ?? []).length, 1);
  assert.equal((sql.match(/^COMMIT;$/gm) ?? []).length, 1);
  assert.doesNotMatch(sql, /supabase\/seed\.sql|2-demo-data/i);
});

test("transaction scanner permits PL/pgSQL blocks and rejects top-level unsafe statements", () => {
  assert.doesNotThrow(() => assertTransactionSafe(`create function public.ok() returns void language plpgsql as $$ begin null; end $$;`));
  for (const sql of [
    "begin; select 1; commit;",
    "create index concurrently unsafe_idx on public.t(id);",
    "vacuum public.t;",
    "alter type public.state add value 'new';",
  ]) {
    assert.throws(
      () => assertTransactionSafe(sql, "unsafe.sql"),
      (error) => error instanceof ProductionSchemaError && error.code === "TRANSACTION_UNSAFE_MIGRATION",
    );
  }
});

test("generator has no environment, network, secret, or shell access and writes only fixed outputs", async () => {
  const source = await readFile(path.join(workspace, GENERATOR_PATH), "utf8");
  assert.doesNotMatch(source, /process\.env|dotenv|\.env(?:\.local)?|node:(?:http|https|net|tls|dns)|\bfetch\s*\(|child_process|execFile|spawn\s*\(/i);
  assert.equal((source.match(/\bwriteFile\s*\(/g) ?? []).length, 2);
  assert.match(source, /writeFile\(path\.join\(root, BUNDLE_PATH\), artifacts\.bundleBytes\)/);
  assert.match(source, /writeFile\(path\.join\(root, MANIFEST_PATH\), artifacts\.manifestBytes\)/);
});

test("CLI check fails closed on missing or tampered output and only --write repairs it", async () => {
  const root = await makeFixtureRoot();
  const stdout = outputCollector();
  const stderr = outputCollector();
  try {
    assert.equal(await runCli(["--check"], { root, stdout: stdout.stream, stderr: stderr.stream }), 1);
    assert.equal(await runCli([], { root, stdout: stdout.stream, stderr: stderr.stream }), 0);
    await assert.rejects(readFile(path.join(root, BUNDLE_PATH)), { code: "ENOENT" });

    assert.equal(await runCli(["--write"], { root, stdout: stdout.stream, stderr: stderr.stream }), 0);
    const validBundle = await readFile(path.join(root, BUNDLE_PATH));
    const validManifest = await readFile(path.join(root, MANIFEST_PATH));
    assert.equal(await runCli(["--check"], { root, stdout: stdout.stream, stderr: stderr.stream }), 0);

    await writeFile(path.join(root, MANIFEST_PATH), "{malformed", "utf8");
    assert.equal(await runCli(["--check"], { root, stdout: stdout.stream, stderr: stderr.stream }), 1);
    assert.equal(await readFile(path.join(root, MANIFEST_PATH), "utf8"), "{malformed");
    assert.ok((await readFile(path.join(root, BUNDLE_PATH))).equals(validBundle));

    assert.equal(await runCli(["--write"], { root, stdout: stdout.stream, stderr: stderr.stream }), 0);
    assert.ok((await readFile(path.join(root, MANIFEST_PATH))).equals(validManifest));
    await writeFile(path.join(root, BUNDLE_PATH), "tampered", "utf8");
    assert.equal(await runCli(["--check"], { root, stdout: stdout.stream, stderr: stderr.stream }), 1);
    assert.equal(await readFile(path.join(root, BUNDLE_PATH), "utf8"), "tampered");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("migration directory symlinks are refused before source reads", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "twa-production-schema-link-"));
  const real = path.join(root, "real-migrations");
  const linked = path.join(root, "supabase", "migrations");
  try {
    await mkdir(real, { recursive: true });
    await mkdir(path.dirname(linked), { recursive: true });
    await symlink(real, linked, process.platform === "win32" ? "junction" : "dir");
    await assert.rejects(
      readMigrationInputs(root),
      (error) => error instanceof ProductionSchemaError && error.code === "UNSAFE_PATH",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("generated SQL applies to fresh PGlite metadata stub with RLS, functions, buckets, and no business rows", async () => {
  const artifacts = await prepareArtifacts(workspace);
  const db = await applyFreshBundle(artifacts.bundleBytes);
  try {
    const tableResult = await db.query(`
      select c.relname, c.relrowsecurity
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')
      order by c.relname
    `);
    assert.deepEqual(tableResult.rows.map((row) => row.relname), EXPECTED_TABLES);
    assert.ok(tableResult.rows.every((row) => row.relrowsecurity === true));

    const functionResult = await db.query(`
      select
        to_regprocedure('public._admin_create_booking_internal(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb,boolean)') is not null as booking_guard,
        to_regprocedure('public.admin_record_payment(uuid,numeric,text,text,text,text,text)') is not null as receipt_guard,
        to_regclass('public.booking_phone_daily_limits') is not null as quota_table
    `);
    assert.deepEqual(functionResult.rows[0], { booking_guard: true, receipt_guard: true, quota_table: true });

    const bucketResult = await db.query("select id, public from storage.buckets order by id");
    assert.deepEqual(bucketResult.rows, [
      { id: "payment-receipts", public: false },
      { id: "public-media", public: true },
    ]);

    for (const table of EMPTY_APP_TABLES) {
      const result = await db.query(`select count(*)::integer as count from public.${table}`);
      assert.equal(result.rows[0].count, 0, `${table} must have no rows`);
    }
    const templateResult = await db.query("select count(*)::integer as count from public.message_templates");
    assert.equal(templateResult.rows[0].count, 3, "only the exact migration-owned message templates exist");
  } finally {
    await db.close();
  }
});

test("rerun is refused before migration body and preserves an existing row", async () => {
  const artifacts = await prepareArtifacts(workspace);
  const db = await applyFreshBundle(artifacts.bundleBytes);
  try {
    await db.exec("insert into public.destinations(slug, name_ar) values ('preserved', 'محفوظ');");
    await assert.rejects(db.exec(artifacts.bundleBytes.toString("utf8")), /Fresh production guard refused schema application/);
    await db.exec("rollback;");
    const result = await db.query("select slug, name_ar from public.destinations");
    assert.deepEqual(result.rows, [{ slug: "preserved", name_ar: "محفوظ" }]);
  } finally {
    await db.close();
  }
});

test("unknown pre-existing public table is refused and left unchanged", async () => {
  const artifacts = await prepareArtifacts(workspace);
  const db = new PGlite();
  try {
    await db.exec(METADATA_STUB);
    await db.exec("create table public.unrelated_existing(marker text); insert into public.unrelated_existing values ('keep');");
    await assert.rejects(db.exec(artifacts.bundleBytes.toString("utf8")), /Fresh production guard refused schema application/);
    await db.exec("rollback;");
    const preserved = await db.query("select marker from public.unrelated_existing");
    assert.deepEqual(preserved.rows, [{ marker: "keep" }]);
    const absent = await db.query("select to_regclass('public.trips') is null as absent");
    assert.equal(absent.rows[0].absent, true);
  } finally {
    await db.close();
  }
});

test("checked-in generated files exactly match generator output", async () => {
  const artifacts = await prepareArtifacts(workspace);
  assert.ok((await readFile(path.join(workspace, BUNDLE_PATH))).equals(artifacts.bundleBytes));
  assert.ok((await readFile(path.join(workspace, MANIFEST_PATH))).equals(artifacts.manifestBytes));

  const files = await readdir(path.join(workspace, "supabase-setup"));
  assert.ok(files.includes(path.basename(BUNDLE_PATH)));
  assert.ok(files.includes(path.basename(MANIFEST_PATH)));
});
