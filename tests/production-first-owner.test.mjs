import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { prepareArtifacts } from "../scripts/prepare-production-schema.mjs";

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ownerSqlPath = path.join(workspace, "supabase-setup", "production-first-owner.sql");
const PLACEHOLDER = "REPLACE_WITH_OWNER_USER_ID";
const CONFIRMED_USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const NIL_UUID = "00000000-0000-0000-0000-000000000000";
const artifacts = await prepareArtifacts(workspace);
const ownerSql = await readFile(ownerSqlPath, "utf8");

const METADATA_STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create schema storage;
create schema extensions;
create table auth.users(
  id uuid primary key default gen_random_uuid(),
  email text,
  encrypted_password text,
  email_confirmed_at timestamptz,
  banned_until timestamptz,
  deleted_at timestamptz,
  raw_app_meta_data jsonb not null default '{}'::jsonb
);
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

async function applyFreshBundle() {
  const db = new PGlite();
  try {
    await db.exec(METADATA_STUB);
    await db.exec(artifacts.bundleBytes.toString("utf8"));
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

function bindOwnerId(value) {
  assert.equal((ownerSql.match(new RegExp(PLACEHOLDER, "g")) ?? []).length, 1);
  return ownerSql.replace(PLACEHOLDER, value);
}

async function insertAuthUser(db, {
  id = CONFIRMED_USER_ID,
  email = "owner@example.invalid",
  encryptedPassword = "fake-password-hash",
  emailConfirmedAt = "2026-11-03T12:00:00Z",
  bannedUntil = null,
  deletedAt = null,
  appMetadata = { fixture: true },
} = {}) {
  await db.query(
    `insert into auth.users(
       id, email, encrypted_password, email_confirmed_at, banned_until, deleted_at, raw_app_meta_data
     ) values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      id,
      email,
      encryptedPassword,
      emailConfirmedAt,
      bannedUntil,
      deletedAt,
      JSON.stringify(appMetadata),
    ],
  );
}

async function authRows(db) {
  return (await db.query(`
    select
      id::text,
      email,
      encrypted_password,
      email_confirmed_at::text,
      banned_until::text,
      deleted_at::text,
      raw_app_meta_data
    from auth.users
    order by id
  `)).rows;
}

async function profileRows(db) {
  return (await db.query(`
    select id::text, role, display_name, is_active
    from public.profiles
    order by id
  `)).rows;
}

async function rejectAndRollback(db, sql, expectedError) {
  await assert.rejects(db.exec(sql), expectedError);
  await db.exec("rollback;");
}

test("first-owner SQL is a bounded manual handoff with one placeholder and one profile insert", () => {
  assert.equal((ownerSql.match(new RegExp(PLACEHOLDER, "g")) ?? []).length, 1);
  assert.match(ownerSql, /Target Supabase project ref: wvcuegumvlwbsxwhzxqz/);
  assert.match(ownerSql, /BEGIN;[\s\S]*SET LOCAL lock_timeout = '5s';[\s\S]*SET LOCAL statement_timeout = '20s';/);
  assert.match(ownerSql, /LOCK TABLE public\.profiles IN SHARE ROW EXCLUSIVE MODE;/);
  assert.match(ownerSql, /FROM auth\.users AS u[\s\S]*WHERE u\.id = v_owner_id[\s\S]*FOR SHARE/);
  assert.match(ownerSql, /email_confirmed_at IS NOT NULL/);
  assert.match(ownerSql, /deleted_at IS NULL/);
  assert.match(ownerSql, /banned_until IS NULL OR candidate\.banned_until <= now\(\)/);
  assert.equal((ownerSql.match(/\bINSERT\s+INTO\s+public\.profiles\b/gi) ?? []).length, 1);
  assert.match(ownerSql, /VALUES \(v_owner_id, 'owner', 'Owner', true\);/);
  assert.doesNotMatch(ownerSql, /\b(?:UPDATE|DELETE)\s+(?:FROM\s+)?auth\.users\b/i);
  assert.doesNotMatch(ownerSql, /\bINSERT\s+INTO\s+auth\.users\b/i);
  assert.doesNotMatch(ownerSql, /\bON\s+CONFLICT\b|\bUPSERT\b/i);
  assert.doesNotMatch(ownerSql, /\bGRANT\b|\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\b|\bCREATE\s+TABLE\b|\bALTER\s+TABLE\b/i);
  assert.doesNotMatch(ownerSql, /password\s*=|service_role_key|anon_key/i);
  assert.match(ownerSql, /profile_count[\s\S]*active_owner_count[\s\S]*profile_count_is_exactly_one[\s\S]*active_owner_count_is_exactly_one/);
});

test("confirmed eligible Auth user creates exactly one active owner without changing Auth data", async () => {
  const db = await applyFreshBundle();
  try {
    await insertAuthUser(db);
    const authBefore = await authRows(db);

    const results = await db.exec(bindOwnerId(CONFIRMED_USER_ID));
    const postflight = results.at(-1).rows[0];

    assert.deepEqual(postflight, {
      profile_count: 1,
      active_owner_count: 1,
      profile_count_is_exactly_one: true,
      active_owner_count_is_exactly_one: true,
    });
    assert.deepEqual(await profileRows(db), [{
      id: CONFIRMED_USER_ID,
      role: "owner",
      display_name: "Owner",
      is_active: true,
    }]);
    assert.deepEqual(await authRows(db), authBefore);
  } finally {
    await db.close();
  }
});

test("unedited placeholder, malformed input, and nil UUID fail before writes", async (t) => {
  const cases = [
    { name: "unedited placeholder", sql: ownerSql, error: /placeholder or is not a UUID/ },
    { name: "malformed UUID", sql: bindOwnerId("not-a-uuid"), error: /placeholder or is not a UUID/ },
    { name: "nil UUID", sql: bindOwnerId(NIL_UUID), error: /nil UUID is not allowed/ },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async () => {
      const db = await applyFreshBundle();
      try {
        await insertAuthUser(db);
        const authBefore = await authRows(db);
        await rejectAndRollback(db, fixture.sql, fixture.error);
        assert.deepEqual(await profileRows(db), []);
        assert.deepEqual(await authRows(db), authBefore);
      } finally {
        await db.close();
      }
    });
  }
});

test("missing or ineligible selected Auth users fail closed without account changes", async (t) => {
  const cases = [
    { name: "missing id", createUser: false, error: /selected Auth user is unavailable/ },
    { name: "unconfirmed email", user: { emailConfirmedAt: null }, error: /selected Auth user is not eligible/ },
    { name: "blank email", user: { email: "   " }, error: /selected Auth user is not eligible/ },
    { name: "phone-only style user", user: { email: null, emailConfirmedAt: null }, error: /selected Auth user is not eligible/ },
    { name: "currently banned", user: { bannedUntil: "2099-01-01T00:00:00Z" }, error: /selected Auth user is not eligible/ },
    { name: "deleted", user: { deletedAt: "2026-11-03T12:30:00Z" }, error: /selected Auth user is not eligible/ },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async () => {
      const db = await applyFreshBundle();
      try {
        if (fixture.createUser !== false) await insertAuthUser(db, fixture.user);
        const authBefore = await authRows(db);
        await rejectAndRollback(db, bindOwnerId(CONFIRMED_USER_ID), fixture.error);
        assert.deepEqual(await profileRows(db), []);
        assert.deepEqual(await authRows(db), authBefore);
      } finally {
        await db.close();
      }
    });
  }
});

test("any existing profile blocks bootstrap and remains unchanged", async (t) => {
  const cases = [
    { name: "existing owner", role: "owner", isActive: true },
    { name: "existing staff", role: "staff", isActive: true },
    { name: "existing inactive profile", role: "staff", isActive: false },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async () => {
      const db = await applyFreshBundle();
      try {
        await insertAuthUser(db);
        await insertAuthUser(db, { id: OTHER_USER_ID, email: "existing@example.invalid" });
        await db.query(
          "insert into public.profiles(id, role, display_name, is_active) values ($1, $2, 'Existing', $3)",
          [OTHER_USER_ID, fixture.role, fixture.isActive],
        );
        const authBefore = await authRows(db);
        const profilesBefore = await profileRows(db);

        await rejectAndRollback(db, bindOwnerId(CONFIRMED_USER_ID), /public\.profiles is not empty/);

        assert.deepEqual(await profileRows(db), profilesBefore);
        assert.deepEqual(await authRows(db), authBefore);
      } finally {
        await db.close();
      }
    });
  }
});

test("a repeated bootstrap attempt is refused and preserves the original owner", async () => {
  const db = await applyFreshBundle();
  try {
    await insertAuthUser(db);
    await db.exec(bindOwnerId(CONFIRMED_USER_ID));
    const authBefore = await authRows(db);
    const profilesBefore = await profileRows(db);

    await rejectAndRollback(db, bindOwnerId(CONFIRMED_USER_ID), /public\.profiles is not empty/);

    assert.deepEqual(await profileRows(db), profilesBefore);
    assert.deepEqual(await authRows(db), authBefore);
  } finally {
    await db.close();
  }
});

test("missing production schema markers are refused before profile work", async () => {
  const db = new PGlite();
  try {
    await db.exec(METADATA_STUB);
    await rejectAndRollback(db, bindOwnerId(CONFIRMED_USER_ID), /required production schema markers are missing/);
    assert.deepEqual(await authRows(db), []);
  } finally {
    await db.close();
  }
});
