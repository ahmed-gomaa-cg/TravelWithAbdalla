import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { prepareArtifacts } from "../scripts/prepare-production-schema.mjs";

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const postflightPath = path.join(workspace, "supabase-setup", "production-postflight.sql");
const marker = "-- READ-ONLY POSTFLIGHT.";
const LOCAL_OWNER_ID = "11111111-1111-4111-8111-111111111111";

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

function singleRow(result) {
  assert.equal(result.rows.length, 1);
  return result.rows[0];
}

async function localFixtureRows(db) {
  const auth = await db.query("select id::text, email from auth.users order by id");
  const profiles = await db.query(`
    select id::text, role, display_name, is_active, created_at::text, updated_at::text
    from public.profiles
    order by id
  `);
  return { auth: auth.rows, profiles: profiles.rows };
}

test("standalone postflight exactly matches the generated bundle tail and is SELECT-only", async () => {
  const [postflightBytes, artifacts] = await Promise.all([
    readFile(postflightPath),
    prepareArtifacts(workspace),
  ]);
  const markerBytes = Buffer.from(marker, "utf8");
  const markerIndex = artifacts.bundleBytes.indexOf(markerBytes);

  assert.notEqual(markerIndex, -1);
  assert.equal(artifacts.bundleBytes.indexOf(markerBytes, markerIndex + 1), -1);
  assert.ok(postflightBytes.equals(artifacts.bundleBytes.subarray(markerIndex)));

  const sql = postflightBytes.toString("utf8");
  const executable = sql.replace(/^\s*--.*$/gm, "").trim();
  const statements = executable.split(";").map((statement) => statement.trim()).filter(Boolean);

  assert.equal(statements.length, 5);
  assert.ok(statements.every((statement) => /^SELECT\b/i.test(statement)));
  assert.doesNotMatch(executable, /\bSELECT\s+INTO\b/i);
  assert.doesNotMatch(executable, /\b(?:BEGIN|COMMIT|ROLLBACK|INSERT|UPDATE|DELETE|MERGE|UPSERT|CREATE|ALTER|DROP|TRUNCATE|GRANT|REVOKE|CALL|DO|COPY|VACUUM|ANALYZE|REFRESH|REINDEX|CLUSTER)\b/i);
  assert.doesNotMatch(executable, /\bauth\.users\b|\baccounts?\b|\b(?:net|http)\.[a-z_]+\s*\(|\brpc\b/i);
});

test("standalone postflight reports the fresh schema and remains read-only with a local owner profile", async () => {
  const [postflightSql, artifacts] = await Promise.all([
    readFile(postflightPath, "utf8"),
    prepareArtifacts(workspace),
  ]);
  const db = await applyFreshBundle(artifacts.bundleBytes);

  try {
    const initialResults = await db.exec(postflightSql);
    assert.equal(initialResults.length, 5);
    assert.deepEqual(singleRow(initialResults[0]), {
      expected_app_tables: 27,
      present_app_tables: 27,
      rls_enabled_app_tables: 27,
    });
    assert.deepEqual(singleRow(initialResults[1]), {
      expected_app_routine_names: 32,
      present_app_routine_names: 32,
      quota_guard_table_present: true,
      latest_booking_guard_present: true,
      latest_receipt_guard_present: true,
    });
    assert.ok(initialResults[2].rows.length > 0);
    assert.ok(initialResults[2].rows.every((row) => (
      ["anon", "authenticated", "service_role"].includes(row.grantee)
      && typeof row.privilege_type === "string"
      && row.privilege_type.length > 0
      && row.grant_count > 0
    )));
    assert.deepEqual(initialResults[3].rows, [
      {
        id: "payment-receipts",
        public: false,
        file_size_limit: 5242880,
        allowed_mime_types: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
      },
      {
        id: "public-media",
        public: true,
        file_size_limit: 5242880,
        allowed_mime_types: ["image/jpeg", "image/png", "image/webp", "image/avif"],
      },
    ]);
    assert.deepEqual(singleRow(initialResults[4]), {
      trips_rows: 0,
      profiles_rows: 0,
      bookings_rows: 0,
      payments_rows: 0,
      quota_rows: 0,
    });

    await db.query("insert into auth.users(id, email) values ($1, $2)", [LOCAL_OWNER_ID, "owner@example.invalid"]);
    await db.query(
      "insert into public.profiles(id, role, display_name, is_active) values ($1, 'owner', 'Local fixture', true)",
      [LOCAL_OWNER_ID],
    );
    const before = await localFixtureRows(db);

    const ownerResults = await db.exec(postflightSql);
    assert.equal(ownerResults.length, 5);
    assert.deepEqual(singleRow(ownerResults[4]), {
      trips_rows: 0,
      profiles_rows: 1,
      bookings_rows: 0,
      payments_rows: 0,
      quota_rows: 0,
    });
    assert.deepEqual(await localFixtureRows(db), before);
  } finally {
    await db.close();
  }
});
