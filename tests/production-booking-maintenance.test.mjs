import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { prepareArtifacts } from "../scripts/prepare-production-schema.mjs";

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const maintenanceSqlPath = path.join(
  workspace,
  "supabase-setup",
  "production-booking-maintenance.sql",
);
const JOB_NAME = "twa-booking-maintenance";
const SCHEDULE = "0 * * * *";
const COMMAND = "select public.expire_booking_holds(); select public.complete_past_bookings();";
const artifacts = await prepareArtifacts(workspace);
const maintenanceSql = await readFile(maintenanceSqlPath, "utf8");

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

const CRON_JOB_TABLE = `
create table cron.job(
  jobid bigint primary key,
  schedule text not null,
  command text not null,
  nodename text not null default 'localhost',
  nodeport integer not null default 5432,
  database text not null,
  username text not null,
  active boolean not null default true,
  jobname text not null,
  unique (jobname, username)
);
create sequence cron.jobid_seq start with 100;
alter table cron.job owner to cron_test_admin;
alter sequence cron.jobid_seq owner to cron_test_admin;
revoke all on cron.job from public;
grant select on cron.job to postgres;
`;

const CRON_SCHEDULE_FUNCTION = `
create function cron.schedule(p_job_name text, p_schedule text, p_command text) returns bigint
language plpgsql
security definer
set search_path = pg_catalog, cron, test_support
as $$
declare
  v_job_id bigint;
  v_mode text;
begin
  insert into test_support.cron_schedule_calls(job_name, schedule, command_text)
  values (p_job_name, p_schedule, p_command);

  select mode into v_mode from test_support.cron_behavior;
  select jobid into v_job_id
  from cron.job
  where jobname = p_job_name and username = session_user;

  if v_job_id is null then
    v_job_id := nextval('cron.jobid_seq');
    insert into cron.job(jobid, schedule, command, database, username, active, jobname)
    values (
      v_job_id,
      p_schedule,
      case when v_mode = 'wrong_row' then p_command || ' -- mismatch' else p_command end,
      current_database(),
      session_user,
      true,
      p_job_name
    );
  else
    update cron.job
    set schedule = p_schedule,
        command = p_command,
        database = current_database(),
        active = true
    where jobid = v_job_id;
  end if;

  if v_mode = 'null_id' then
    return null;
  end if;
  return v_job_id;
end
$$;
alter function cron.schedule(text, text, text) owner to cron_test_admin;
revoke all on function cron.schedule(text, text, text) from public;
grant execute on function cron.schedule(text, text, text) to postgres;
`;

async function installCronFixture(db, {
  includeExtension = true,
  includeJobTable = true,
  includeScheduleFunction = true,
} = {}) {
  await db.exec(`
    create role cron_test_admin nologin;
    create schema cron;
    create schema test_support;
    create table test_support.cron_schedule_calls(
      id bigint generated always as identity primary key,
      job_name text not null,
      schedule text not null,
      command_text text not null
    );
    create table test_support.cron_behavior(mode text not null);
    insert into test_support.cron_behavior(mode) values ('normal');
    grant usage on schema cron, test_support to cron_test_admin, postgres;
    grant select, insert on test_support.cron_schedule_calls to cron_test_admin;
    grant usage, select on all sequences in schema test_support to cron_test_admin;
    grant select on test_support.cron_behavior to cron_test_admin;
  `);
  if (includeJobTable) await db.exec(CRON_JOB_TABLE);
  if (includeJobTable && includeScheduleFunction) await db.exec(CRON_SCHEDULE_FUNCTION);
  if (includeExtension) {
    await db.exec(`
      insert into pg_catalog.pg_extension(
        oid, extname, extowner, extnamespace, extrelocatable, extversion, extconfig, extcondition
      ) values (
        999999,
        'pg_cron',
        (select oid from pg_catalog.pg_roles where rolname = 'cron_test_admin'),
        (select oid from pg_catalog.pg_namespace where nspname = 'cron'),
        false,
        '1.6.4',
        null,
        null
      );
    `);
  }
}

async function applyFreshBundle(cronOptions) {
  const db = new PGlite();
  try {
    await db.exec(METADATA_STUB);
    await db.exec(artifacts.bundleBytes.toString("utf8"));
    await installCronFixture(db, cronOptions);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

async function rejectAndRollback(db, sql, expectedError) {
  await assert.rejects(db.exec(sql), expectedError);
  await db.exec("rollback;");
}

async function jobRows(db) {
  return (await db.query(`
    select jobid::text, jobname, schedule, command, database, username, active
    from cron.job
    order by cron.job.jobid
  `)).rows;
}

async function callRows(db) {
  return (await db.query(`
    select job_name, schedule, command_text
    from test_support.cron_schedule_calls
    order by id
  `)).rows;
}

async function appMutationCounts(db) {
  return (await db.query(`
    select
      (select count(*)::integer from public.bookings) as bookings,
      (select count(*)::integer from public.booking_events) as booking_events,
      (select count(*)::integer from public.booking_phone_daily_limits) as quota_rows
  `)).rows[0];
}

function executableWithoutCommentsOrStrings(sql) {
  return sql
    .replace(/^\s*--.*$/gm, "")
    .replace(/'(?:''|[^'])*'/g, "''");
}

test("production booking-maintenance SQL is bounded, fixed, and non-destructive", () => {
  assert.match(maintenanceSql, /Target Supabase project ref: wvcuegumvlwbsxwhzxqz/);
  assert.match(maintenanceSql, /BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE;[\s\S]*SET LOCAL lock_timeout = '5s';[\s\S]*SET LOCAL statement_timeout = '20s';/);
  assert.match(maintenanceSql, /SELECT pg_advisory_xact_lock\(20261103, 42501\);[\s\S]*DO \$booking_maintenance_guard\$/);
  assert.match(maintenanceSql, /current_user <> 'postgres'/);
  assert.match(maintenanceSql, /FROM pg_catalog\.pg_extension[\s\S]*extname = 'pg_cron'/);
  assert.match(maintenanceSql, /to_regclass\('cron\.job'\)/);
  assert.match(maintenanceSql, /to_regprocedure\('cron\.schedule\(text,text,text\)'\)/);
  assert.match(maintenanceSql, /to_regclass\('public\.booking_phone_daily_limits'\)/);
  assert.match(maintenanceSql, /to_regprocedure\('public\._admin_create_booking_internal\(uuid,uuid,uuid,integer,integer,integer,uuid\[\],text,text,text,text,text,text,jsonb,boolean\)'\)/);
  assert.match(maintenanceSql, /to_regprocedure\('public\.admin_record_payment\(uuid,numeric,text,text,text,text,text\)'\)/);
  assert.match(maintenanceSql, /has_function_privilege\(current_user, 'public\.expire_booking_holds\(\)', 'EXECUTE'\)/);
  assert.match(maintenanceSql, /has_function_privilege\(current_user, 'public\.complete_past_bookings\(\)', 'EXECUTE'\)/);
  assert.match(maintenanceSql, /IF EXISTS \([\s\S]*FROM cron\.job[\s\S]*WHERE jobname = 'twa-booking-maintenance'/);
  assert.equal((maintenanceSql.match(/SELECT cron\.schedule\(/g) ?? []).length, 1);
  assert.match(maintenanceSql, new RegExp(`SELECT cron\\.schedule\\(\\s*'${JOB_NAME}',\\s*'${SCHEDULE.replaceAll("*", "\\*")}',\\s*'${COMMAND.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}'\\s*\\) INTO v_job_id;`));
  assert.match(maintenanceSql, /v_job_id IS NULL/);
  assert.match(maintenanceSql, /database = current_database\(\)[\s\S]*username = current_user[\s\S]*AND active/);
  assert.match(maintenanceSql, /COMMIT;[\s\S]*command_matches_expected[\s\S]*database_matches_current[\s\S]*role_matches_current/);
  const executableSql = executableWithoutCommentsOrStrings(maintenanceSql);
  assert.doesNotMatch(executableSql, /\bCREATE\s+EXTENSION\b|\bALTER\s+EXTENSION\b/i);
  assert.doesNotMatch(executableSql, /\bLOCK\s+TABLE\s+cron\.job\b/i);
  assert.doesNotMatch(executableSql, /\b(?:GRANT|REVOKE)\b|\bALTER\s+(?:TABLE\s+)?cron\.job\b/i);
  assert.doesNotMatch(executableSql, /\b(?:UPDATE|DELETE|TRUNCATE|DROP)\s+(?:TABLE\s+)?cron\.job\b/i);
  assert.doesNotMatch(maintenanceSql, /\bcron\.(?:unschedule|alter_job|run_job)\s*\(/i);
  assert.doesNotMatch(executableSql, /\bON\s+CONFLICT\b|\bUPSERT\b/i);
  assert.doesNotMatch(
    executableSql,
    /\bSELECT\s+public\.(?:expire_booking_holds|complete_past_bookings)\s*\(/i,
  );
});

test("successful handoff creates one exact active job and no application data", async () => {
  const db = await applyFreshBundle();
  try {
    const beforeCounts = await appMutationCounts(db);
    const results = await db.exec(maintenanceSql);
    const postflight = results.at(-1).rows;

    assert.equal(postflight.length, 1);
    assert.equal(postflight[0].job_name, JOB_NAME);
    assert.equal(postflight[0].schedule, SCHEDULE);
    assert.equal(postflight[0].active, true);
    assert.equal(postflight[0].command_matches_expected, true);
    assert.equal(postflight[0].database_matches_current, true);
    assert.equal(postflight[0].role_matches_current, true);
    assert.equal(String(postflight[0].job_id), "100");
    assert.deepEqual(await callRows(db), [{
      job_name: JOB_NAME,
      schedule: SCHEDULE,
      command_text: COMMAND,
    }]);
    assert.deepEqual(await appMutationCounts(db), beforeCounts);
    assert.deepEqual(beforeCounts, { bookings: 0, booking_events: 0, quota_rows: 0 });
  } finally {
    await db.close();
  }
});

test("a repeated run is refused before cron.schedule and preserves the original job", async () => {
  const db = await applyFreshBundle();
  try {
    await db.exec(maintenanceSql);
    const jobsBefore = await jobRows(db);
    const callsBefore = await callRows(db);

    await rejectAndRollback(db, maintenanceSql, /a job named twa-booking-maintenance already exists/);

    assert.deepEqual(await jobRows(db), jobsBefore);
    assert.deepEqual(await callRows(db), callsBefore);
  } finally {
    await db.close();
  }
});

test("every existing target-name variant is refused without overwrite", async (t) => {
  const fixtures = [
    { name: "active exact", active: true, schedule: SCHEDULE, command: COMMAND, database: "postgres" },
    { name: "inactive", active: false, schedule: SCHEDULE, command: COMMAND, database: "postgres" },
    { name: "different command", active: true, schedule: SCHEDULE, command: "select 1;", database: "postgres" },
    { name: "different database", active: true, schedule: SCHEDULE, command: COMMAND, database: "other_database" },
  ];

  for (const fixture of fixtures) {
    await t.test(fixture.name, async () => {
      const db = await applyFreshBundle();
      try {
        await db.query(
          `insert into cron.job(jobid, jobname, schedule, command, database, username, active)
           values (55, $1, $2, $3, $4, current_user, $5)`,
          [JOB_NAME, fixture.schedule, fixture.command, fixture.database, fixture.active],
        );
        const jobsBefore = await jobRows(db);

        await rejectAndRollback(db, maintenanceSql, /a job named twa-booking-maintenance already exists/);

        assert.deepEqual(await jobRows(db), jobsBefore);
        assert.deepEqual(await callRows(db), []);
      } finally {
        await db.close();
      }
    });
  }
});

test("an unrelated job is preserved while the target job is created", async () => {
  const db = await applyFreshBundle();
  try {
    await db.exec(`
      insert into cron.job(jobid, jobname, schedule, command, database, username, active)
      values (55, 'unrelated-maintenance', '15 2 * * *', 'select 1;', current_database(), current_user, false);
    `);
    await db.exec(maintenanceSql);

    const jobs = await jobRows(db);
    assert.equal(jobs.length, 2);
    assert.deepEqual(jobs[0], {
      jobid: "55",
      jobname: "unrelated-maintenance",
      schedule: "15 2 * * *",
      command: "select 1;",
      database: "postgres",
      username: "postgres",
      active: false,
    });
    assert.equal(jobs[1].jobname, JOB_NAME);
    assert.deepEqual(await callRows(db), [{ job_name: JOB_NAME, schedule: SCHEDULE, command_text: COMMAND }]);
  } finally {
    await db.close();
  }
});

test("missing pg_cron extension fails before scheduling", async () => {
  const db = await applyFreshBundle({ includeExtension: false });
  try {
    await rejectAndRollback(db, maintenanceSql, /pg_cron is not installed/);
    assert.deepEqual(await jobRows(db), []);
    assert.deepEqual(await callRows(db), []);
  } finally {
    await db.close();
  }
});

test("missing cron metadata objects fail closed", async (t) => {
  for (const fixture of [
    { name: "cron.job", options: { includeJobTable: false, includeScheduleFunction: false } },
    { name: "cron.schedule", options: { includeJobTable: true, includeScheduleFunction: false } },
  ]) {
    await t.test(fixture.name, async () => {
      const db = await applyFreshBundle(fixture.options);
      try {
        await rejectAndRollback(db, maintenanceSql, /required pg_cron objects are missing/);
        assert.deepEqual(await callRows(db), []);
      } finally {
        await db.close();
      }
    });
  }
});

test("missing maintenance functions fail the production-schema guard", async (t) => {
  for (const fixture of [
    {
      name: "expire_booking_holds",
      mutate: "alter function public.expire_booking_holds() rename to test_missing_expire_booking_holds;",
    },
    {
      name: "complete_past_bookings",
      mutate: "alter function public.complete_past_bookings() rename to test_missing_complete_past_bookings;",
    },
  ]) {
    await t.test(fixture.name, async () => {
      const db = await applyFreshBundle();
      try {
        await db.exec(fixture.mutate);
        await rejectAndRollback(db, maintenanceSql, /required production schema markers are missing/);
        assert.deepEqual(await jobRows(db), []);
        assert.deepEqual(await callRows(db), []);
      } finally {
        await db.close();
      }
    });
  }
});

test("missing latest migration markers fail the production-schema guard", async (t) => {
  const fixtures = [
    {
      name: "quota table",
      mutate: "alter table public.booking_phone_daily_limits rename to test_missing_booking_phone_daily_limits;",
    },
    {
      name: "latest booking function",
      mutate: `alter function public._admin_create_booking_internal(
        uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb,boolean
      ) rename to test_missing_admin_create_booking_internal;`,
    },
    {
      name: "latest receipt function",
      mutate: `alter function public.admin_record_payment(uuid,numeric,text,text,text,text,text)
        rename to test_missing_admin_record_payment;`,
    },
  ];

  for (const fixture of fixtures) {
    await t.test(fixture.name, async () => {
      const db = await applyFreshBundle();
      try {
        await db.exec(fixture.mutate);
        await rejectAndRollback(db, maintenanceSql, /required production schema markers are missing/);
        assert.deepEqual(await jobRows(db), []);
        assert.deepEqual(await callRows(db), []);
      } finally {
        await db.close();
      }
    });
  }
});

test("a non-postgres invoker is refused without automatic escalation", async () => {
  const db = await applyFreshBundle();
  try {
    await db.exec("set role service_role;");
    await rejectAndRollback(db, maintenanceSql, /default postgres SQL Editor role/);
    await db.exec("reset role;");
    assert.deepEqual(await jobRows(db), []);
    assert.deepEqual(await callRows(db), []);
  } finally {
    await db.close();
  }
});

test("a null cron.schedule result rolls back its attempted metadata write", async () => {
  const db = await applyFreshBundle();
  try {
    await db.exec("update test_support.cron_behavior set mode = 'null_id';");
    await rejectAndRollback(db, maintenanceSql, /cron\.schedule returned no job id/);
    assert.deepEqual(await jobRows(db), []);
    assert.deepEqual(await callRows(db), []);
  } finally {
    await db.close();
  }
});

test("a mismatched cron.schedule result rolls back its attempted metadata write", async () => {
  const db = await applyFreshBundle();
  try {
    await db.exec("update test_support.cron_behavior set mode = 'wrong_row';");
    await rejectAndRollback(db, maintenanceSql, /created job did not match the required configuration/);
    assert.deepEqual(await jobRows(db), []);
    assert.deepEqual(await callRows(db), []);
  } finally {
    await db.close();
  }
});

test("the local cron fixture is metadata-only and does not claim native pg_cron execution", async () => {
  const db = await applyFreshBundle();
  try {
    const extension = (await db.query(`
      select extname, extversion
      from pg_catalog.pg_extension
      where extname = 'pg_cron'
    `)).rows;
    assert.deepEqual(extension, [{ extname: "pg_cron", extversion: "1.6.4" }]);
  } finally {
    await db.close();
  }
});
