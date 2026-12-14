import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdtempSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  cleanupCluster,
  POSTGRES_ARTIFACT,
  sanitizePgEnvironment,
} from "../scripts/verify-postgres-local.mjs";

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const maintenanceSqlPath = path.join(workspace, "supabase-setup", "production-booking-maintenance.sql");
const JOB_NAME = "twa-booking-maintenance";
const SCHEDULE = "0 * * * *";
const COMMAND = "select public.expire_booking_holds(); select public.complete_past_bookings();";
const EXTERNAL_COMMAND = "select 999;";
const OWNER_MARKER = ".travel-with-abdalla-owned-instance.json";
const HOST = "127.0.0.1";

function sqlLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function nativeBinPath() {
  if (!process.env.LOCALAPPDATA) return null;
  return path.join(
    process.env.LOCALAPPDATA,
    "TravelWithAbdalla",
    "postgres-local",
    POSTGRES_ARTIFACT.cacheDirectory,
    POSTGRES_ARTIFACT.binaryDirectory,
  );
}

function nativePrerequisite() {
  const binPath = nativeBinPath();
  if (!binPath) return { ok: false, reason: "LOCALAPPDATA is unavailable" };
  const required = ["postgres.exe", "initdb.exe", "pg_ctl.exe", "psql.exe"];
  const missing = required.filter((name) => !existsSync(path.join(binPath, name)));
  if (missing.length) return { ok: false, reason: `missing native PostgreSQL tools: ${missing.join(", ")}` };
  return { ok: true, binPath };
}

function toolEnvironment(state, extra = {}) {
  return sanitizePgEnvironment(process.env, {
    PATH: `${state.binPath};${process.env.PATH ?? ""}`,
    PGCONNECT_TIMEOUT: "5",
    ...extra,
  });
}

function writeOwnedFile(state, name, content) {
  const filePath = path.join(state.tempRoot, name);
  writeFileSync(filePath, content, "utf8");
  return filePath;
}

function runLogged(state, command, args, name, options = {}) {
  const logPath = path.join(state.tempRoot, `${name}.log`);
  const descriptor = openSync(logPath, "w");
  let result;
  try {
    result = spawnSync(command, args, {
      cwd: state.tempRoot,
      env: options.env ?? toolEnvironment(state),
      stdio: ["ignore", descriptor, descriptor],
      windowsHide: true,
      timeout: options.timeout ?? 120_000,
    });
  } finally {
    closeSync(descriptor);
  }
  const output = readFileSync(logPath, "utf8");
  if (result.error) throw result.error;
  return { status: result.status, output, logPath };
}

function psqlArgs(state, user, sqlPath, extra = []) {
  return [
    "-X",
    "-v", "ON_ERROR_STOP=1",
    "-v", "VERBOSITY=verbose",
    "-h", HOST,
    "-p", String(state.port),
    "-U", user,
    "-d", "postgres",
    ...extra,
    "-f", sqlPath,
  ];
}

function runSql(state, {
  name,
  sql,
  user = "test_admin",
  appName = name,
  expectStatus = 0,
  extraArgs = [],
  timeout = 120_000,
}) {
  const sqlPath = writeOwnedFile(state, `${name}.sql`, sql);
  const result = runLogged(
    state,
    path.join(state.binPath, "psql.exe"),
    psqlArgs(state, user, sqlPath, extraArgs),
    name,
    { env: toolEnvironment(state, { PGAPPNAME: appName }), timeout },
  );
  if (result.status !== expectStatus) {
    throw new Error(`${name} exited ${result.status}; expected ${expectStatus}\n${result.output}`);
  }
  return result;
}

function startSql(state, {
  name,
  sqlPath = maintenanceSqlPath,
  sql,
  user = "postgres",
  appName = name,
}) {
  const inputPath = sql === undefined ? sqlPath : writeOwnedFile(state, `${name}.sql`, sql);
  const logPath = path.join(state.tempRoot, `${name}.log`);
  const descriptor = openSync(logPath, "w");
  let descriptorClosed = false;
  const closeDescriptor = () => {
    if (descriptorClosed) return;
    descriptorClosed = true;
    closeSync(descriptor);
  };
  const child = spawn(
    path.join(state.binPath, "psql.exe"),
    psqlArgs(state, user, inputPath),
    {
      cwd: state.tempRoot,
      env: toolEnvironment(state, { PGAPPNAME: appName }),
      stdio: ["ignore", descriptor, descriptor],
      windowsHide: true,
    },
  );
  const handle = {
    appName,
    child,
    logPath,
    output: "",
    spawnError: null,
    done: null,
  };
  handle.done = new Promise((resolve, reject) => {
    child.once("error", (error) => {
      handle.spawnError = error;
      closeDescriptor();
      reject(error);
    });
    child.once("close", (status) => {
      closeDescriptor();
      try {
        handle.output = readFileSync(logPath, "utf8");
      } catch {
        // Cleanup may already have removed the owned temporary log.
      }
      resolve({ status, output: handle.output, logPath });
    });
  });
  handle.done.catch(() => {});
  state.backgroundChildren.add(handle);
  return handle;
}

async function settleBackgroundChildren(state) {
  const handles = [...state.backgroundChildren];
  for (const { child } of handles) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }

  let timeoutId;
  try {
    await Promise.race([
      Promise.allSettled(handles.map(({ done }) => done)),
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error("Timed out settling owned background SQL children")), 15_000);
      }),
    ]);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function freeLoopbackPort() {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.once("error", reject);
    server.listen(0, HOST, () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : null;
      server.close((error) => {
        if (error) reject(error);
        else resolve(port);
      });
    });
  });
}

function initializeCluster(state) {
  const init = runLogged(
    state,
    path.join(state.binPath, "initdb.exe"),
    [
      "-D", state.dataDir,
      "-U", "test_admin",
      "--encoding=UTF8",
      "--no-locale",
      "--auth-host=trust",
      "--auth-local=trust",
    ],
    "initdb",
  );
  assert.equal(init.status, 0, init.output);

  appendFileSync(path.join(state.dataDir, "postgresql.conf"), `
# Owned disposable booking-maintenance native test instance
listen_addresses = '${HOST}'
port = ${state.port}
max_connections = 20
`, "utf8");
  writeFileSync(path.join(state.dataDir, "pg_hba.conf"), `# Loopback-only disposable trust authentication
host all all 127.0.0.1/32 trust
host all all ::1/128 reject
`, "utf8");

  const start = spawnSync(
    path.join(state.binPath, "pg_ctl.exe"),
    ["start", "-D", state.dataDir, "-l", state.serverLog, "-w", "-t", "30"],
    {
      cwd: state.tempRoot,
      env: toolEnvironment(state),
      stdio: "ignore",
      windowsHide: true,
      timeout: 45_000,
    },
  );
  assert.equal(start.status, 0, start.error?.message);
  const pidPath = path.join(state.dataDir, "postmaster.pid");
  assert.equal(existsSync(pidPath), true, "owned postmaster.pid was not created");
  state.postgresPid = Number(readFileSync(pidPath, "utf8").split(/\r?\n/, 1)[0]);
  state.started = true;

  const status = spawnSync(
    path.join(state.binPath, "pg_ctl.exe"),
    ["status", "-D", state.dataDir],
    {
      cwd: state.tempRoot,
      env: toolEnvironment(state),
      stdio: "ignore",
      windowsHide: true,
      timeout: 10_000,
    },
  );
  assert.equal(status.status, 0, "owned PostgreSQL cluster did not pass pg_ctl status");
}

const FIXTURE_SQL = `
create role cron_test_admin nologin;
create role postgres login nosuperuser nocreatedb nocreaterole noinherit;

create schema cron authorization cron_test_admin;
create schema test_support authorization cron_test_admin;

create table public.booking_phone_daily_limits(id bigint primary key);
create function public._admin_create_booking_internal(
  uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb,boolean
) returns void language sql security definer as $$ select $$;
create function public.admin_record_payment(uuid,numeric,text,text,text,text,text)
returns void language sql security definer as $$ select $$;
create function public.expire_booking_holds() returns void language sql security definer as $$ select $$;
create function public.complete_past_bookings() returns void language sql security definer as $$ select $$;
revoke all on function public._admin_create_booking_internal(
  uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb,boolean
) from public;
revoke all on function public.admin_record_payment(uuid,numeric,text,text,text,text,text) from public;
revoke all on function public.expire_booking_holds() from public;
revoke all on function public.complete_past_bookings() from public;
grant execute on function public._admin_create_booking_internal(
  uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb,boolean
) to postgres;
grant execute on function public.admin_record_payment(uuid,numeric,text,text,text,text,text) to postgres;
grant execute on function public.expire_booking_holds() to postgres;
grant execute on function public.complete_past_bookings() to postgres;

set role cron_test_admin;
create sequence cron.jobid_seq start with 100;
create table cron.job(
  jobid bigint primary key default nextval('cron.jobid_seq'),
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
create table test_support.cron_schedule_calls(
  id bigint generated always as identity primary key,
  job_name text not null,
  schedule text not null,
  command_text text not null,
  caller text not null
);
create table test_support.barrier(id integer primary key);
insert into test_support.barrier(id) values (1);
create table test_support.barrier_release(released boolean not null);
insert into test_support.barrier_release(released) values (false);
create function cron.schedule(p_job_name text, p_schedule text, p_command text) returns bigint
language plpgsql
security definer
set search_path = pg_catalog, cron, test_support
as $$
declare
  v_job_id bigint;
begin
  insert into test_support.cron_schedule_calls(job_name, schedule, command_text, caller)
  values (p_job_name, p_schedule, p_command, session_user);

  if current_setting('application_name') = 'bootstrap_external_race' then
    perform id from test_support.barrier where id = 1 for update;
  end if;

  insert into cron.job(schedule, command, database, username, active, jobname)
  values (p_schedule, p_command, current_database(), session_user, true, p_job_name)
  on conflict (jobname, username) do update
    set schedule = excluded.schedule,
        command = excluded.command,
        database = excluded.database,
        active = true
  returning jobid into v_job_id;

  return v_job_id;
end
$$;
reset role;

revoke all on schema cron from public;
revoke all on table cron.job from public;
revoke all on function cron.schedule(text,text,text) from public;
grant usage on schema cron to postgres;
grant select on table cron.job to postgres;
grant execute on function cron.schedule(text,text,text) to postgres;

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
`;

function resetFixture(state, name) {
  runSql(state, {
    name,
    sql: `truncate table cron.job, test_support.cron_schedule_calls restart identity; alter sequence cron.jobid_seq restart with 100; update test_support.barrier_release set released = false;`,
  });
}

function scalarQuery(state, name, sql, user = "test_admin") {
  const result = runSql(state, {
    name,
    sql,
    user,
    extraArgs: ["-A", "-t", "-q"],
  });
  return result.output.trim();
}

function backgroundLogTail(handle, maxLength = 4000) {
  let output = handle.output;
  try {
    output = readFileSync(handle.logPath, "utf8");
  } catch (error) {
    if (!output) return `(log unavailable: ${error.message})`;
  }
  return output ? output.slice(-maxLength) : "(empty)";
}

function ownedActivitySnapshot(state, name) {
  const appNames = [...new Set([...state.backgroundChildren].map(({ appName }) => appName))];
  if (appNames.length === 0) return "(no owned application names)";

  try {
    const result = runSql(state, {
      name: `${name}-activity-snapshot`,
      sql: `
select application_name,
       state,
       coalesce(wait_event_type, ''),
       coalesce(wait_event, ''),
       replace(replace(left(query, 120), E'\\r', ' '), E'\\n', ' ')
from pg_stat_activity
where application_name in (${appNames.map(sqlLiteral).join(", ")})
order by application_name, pid;
`,
      extraArgs: ["-A", "-t", "-q", "-F", "|"],
      timeout: 15_000,
    });
    return result.output.trim() || "(none)";
  } catch (error) {
    return `(snapshot failed: ${error.message})`;
  }
}

function activityWaitError(state, name, watchedHandle, reason, lastPollError = null) {
  const { child, spawnError } = watchedHandle;
  const spawnDetail = spawnError ? `${spawnError.name}: ${spawnError.message}` : "none";
  const pollDetail = lastPollError ? `\nlast poll error: ${lastPollError.message}` : "";
  return new Error(`${name}: ${reason}
watched child: application_name=${watchedHandle.appName} exitCode=${child.exitCode ?? "null"} signal=${child.signalCode ?? "null"} spawnError=${spawnDetail}
watched log tail:
${backgroundLogTail(watchedHandle)}
owned pg_stat_activity snapshot (application_name|state|wait_event_type|wait_event|query):
${ownedActivitySnapshot(state, name)}${pollDetail}`);
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForActivity(state, name, predicateSql, watchedHandle) {
  const deadline = Date.now() + 30_000;
  let lastPollError = null;

  await delay(0);
  while (Date.now() < deadline) {
    if (watchedHandle.spawnError || watchedHandle.child.exitCode !== null || watchedHandle.child.signalCode !== null) {
      throw activityWaitError(state, name, watchedHandle, "watched background child exited before activity was observed", lastPollError);
    }

    try {
      const result = runSql(state, {
        name: `${name}-poll`,
        sql: `select exists (${predicateSql});`,
        extraArgs: ["-A", "-t", "-q"],
        timeout: 7_500,
      });
      if (result.output.trim() === "t") return;
      lastPollError = null;
    } catch (error) {
      lastPollError = error;
    }

    await delay(75);
  }

  throw activityWaitError(state, name, watchedHandle, "timed out waiting for owned test activity", lastPollError);
}

test("native PostgreSQL proves permission-safe handoff and serialization fail-closed behavior", { timeout: 180_000 }, async (t) => {
  const prerequisite = nativePrerequisite();
  if (!prerequisite.ok) {
    t.skip(prerequisite.reason);
    return;
  }

  const runId = `booking-maintenance-${randomUUID()}`;
  const ownerToken = randomUUID();
  const tempRoot = mkdtempSync(path.join(tmpdir(), "travel-with-abdalla-pg-"));
  const state = {
    workspace,
    binPath: prerequisite.binPath,
    tempRoot,
    dataDir: path.join(tempRoot, "data"),
    serverLog: path.join(tempRoot, "postgres.log"),
    runId,
    ownerToken,
    port: await freeLoopbackPort(),
    started: false,
    postgresPid: null,
    backgroundChildren: new Set(),
  };
  writeFileSync(
    path.join(tempRoot, OWNER_MARKER),
    `${JSON.stringify({ runId, token: ownerToken, purpose: "booking-maintenance-native-test" }, null, 2)}\n`,
    "utf8",
  );

  let bodyError = null;
  let cleanupEvidence;
  try {
    initializeCluster(state);
    runSql(state, { name: "fixture", sql: FIXTURE_SQL });

    const privilegeProof = scalarQuery(state, "privilege-proof", `
select concat_ws('|',
  has_table_privilege('postgres', 'cron.job', 'SELECT'),
  has_table_privilege('postgres', 'cron.job', 'UPDATE'),
  has_function_privilege('postgres', 'cron.schedule(text,text,text)', 'EXECUTE')
);
`);
    assert.equal(privilegeProof, "t|f|t");

    const oldLock = runSql(state, {
      name: "old-lock-permission",
      user: "postgres",
      sql: "begin; lock table cron.job in share row exclusive mode; commit;",
      expectStatus: 3,
    });
    assert.match(oldLock.output, /ERROR:\s+42501: permission denied for table job/);

    const first = runSql(state, {
      name: "corrected-first-run",
      user: "postgres",
      sql: readFileSync(maintenanceSqlPath, "utf8"),
    });
    assert.match(first.output, /twa-booking-maintenance/);
    assert.equal(scalarQuery(state, "first-job-count", `select count(*) from cron.job where jobname = ${sqlLiteral(JOB_NAME)};`), "1");
    assert.equal(scalarQuery(state, "first-call-count", "select count(*) from test_support.cron_schedule_calls;"), "1");

    const repeated = runSql(state, {
      name: "corrected-repeat-refused",
      user: "postgres",
      sql: readFileSync(maintenanceSqlPath, "utf8"),
      expectStatus: 3,
    });
    assert.match(repeated.output, /55000: Booking-maintenance guard refused: a job named twa-booking-maintenance already exists/);
    assert.equal(scalarQuery(state, "repeat-job-count", `select count(*) from cron.job where jobname = ${sqlLiteral(JOB_NAME)};`), "1");
    assert.equal(scalarQuery(state, "repeat-call-count", "select count(*) from test_support.cron_schedule_calls;"), "1");

    resetFixture(state, "reset-cooperating-race");
    const cooperatingA = startSql(state, { name: "cooperating-a", appName: "cooperating_a" });
    const cooperatingB = startSql(state, { name: "cooperating-b", appName: "cooperating_b" });
    const cooperatingResults = await Promise.all([cooperatingA.done, cooperatingB.done]);
    assert.equal(cooperatingResults.filter((result) => result.status === 0).length, 1);
    const cooperatingFailure = cooperatingResults.find((result) => result.status !== 0);
    assert.ok(cooperatingFailure, "one cooperating handoff must fail closed");
    assert.match(
      cooperatingFailure.output,
      /(?:40001: could not serialize access due to concurrent update|55000: Booking-maintenance guard refused: a job named twa-booking-maintenance already exists)/,
    );
    assert.equal(scalarQuery(state, "cooperating-job-count", `select count(*) from cron.job where jobname = ${sqlLiteral(JOB_NAME)};`), "1");
    assert.equal(scalarQuery(state, "cooperating-call-count", "select count(*) from test_support.cron_schedule_calls;"), "1");
    assert.equal(scalarQuery(state, "cooperating-command", `select command from cron.job where jobname = ${sqlLiteral(JOB_NAME)};`), COMMAND);

    resetFixture(state, "reset-external-race");
    const blocker = startSql(state, {
      name: "barrier-owner",
      user: "test_admin",
      appName: "barrier_owner",
      sql: `
begin;
select id from test_support.barrier where id = 1 for update;
DO $barrier$
BEGIN
  FOR attempt IN 1..900 LOOP
    IF (SELECT released FROM test_support.barrier_release) THEN
      RETURN;
    END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  RAISE EXCEPTION 'Timed out waiting for barrier release';
END
$barrier$;
commit;
`,
    });
    await waitForActivity(state, "wait-barrier-owner", `
      select 1 from pg_stat_activity
      where application_name = 'barrier_owner'
        and state = 'active'
        and wait_event_type = 'Timeout'
    `, blocker);

    const bootstrapRace = startSql(state, {
      name: "bootstrap-external-race",
      appName: "bootstrap_external_race",
    });
    await waitForActivity(state, "wait-bootstrap-row-lock", `
      select 1 from pg_stat_activity
      where application_name = 'bootstrap_external_race'
        and state = 'active'
        and wait_event_type = 'Lock'
    `, bootstrapRace);

    runSql(state, {
      name: "external-writer",
      user: "postgres",
      appName: "external_writer",
      sql: `select cron.schedule(${sqlLiteral(JOB_NAME)}, ${sqlLiteral(SCHEDULE)}, ${sqlLiteral(EXTERNAL_COMMAND)});`,
    });
    runSql(state, {
      name: "release-barrier",
      sql: "update test_support.barrier_release set released = true;",
    });

    const [blockerResult, bootstrapRaceResult] = await Promise.all([blocker.done, bootstrapRace.done]);
    assert.equal(blockerResult.status, 0, blockerResult.output);
    assert.notEqual(bootstrapRaceResult.status, 0, "bootstrap must fail after an unseen concurrent managed-API write");
    assert.match(bootstrapRaceResult.output, /40001: could not serialize access due to concurrent update/);
    assert.equal(scalarQuery(state, "external-job-count", `select count(*) from cron.job where jobname = ${sqlLiteral(JOB_NAME)};`), "1");
    assert.equal(scalarQuery(state, "external-call-count", "select count(*) from test_support.cron_schedule_calls;"), "1");
    assert.equal(scalarQuery(state, "external-command", `select command from cron.job where jobname = ${sqlLiteral(JOB_NAME)};`), EXTERNAL_COMMAND);
    assert.equal(scalarQuery(state, "external-caller", "select caller from test_support.cron_schedule_calls;"), "postgres");
  } catch (error) {
    bodyError = error;
  } finally {
    let childSettlementError = null;
    try {
      await settleBackgroundChildren(state);
    } catch (error) {
      childSettlementError = error;
    }
    cleanupEvidence = cleanupCluster(state);
    if (childSettlementError) {
      bodyError = bodyError
        ? new AggregateError([bodyError, childSettlementError], "native test body and background-child settlement failed")
        : childSettlementError;
    }
  }

  if (bodyError && cleanupEvidence.status !== "PASS") {
    throw new AggregateError([bodyError, new Error(JSON.stringify(cleanupEvidence))], "native test body and cleanup failed");
  }
  if (bodyError) throw bodyError;
  assert.equal(cleanupEvidence.status, "PASS", JSON.stringify(cleanupEvidence));
  assert.equal(cleanupEvidence.pgCtlStopExit, 0);
  assert.equal(cleanupEvidence.pgCtlStatusExit, 3);
  assert.equal(cleanupEvidence.rootRetained, false);
});
