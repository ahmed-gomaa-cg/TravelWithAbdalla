// Reproducible native PostgreSQL verification on a fresh, disposable Windows cluster.
// Built-in Node.js modules only. This runner never accepts or reads a database URL.
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, randomUUID } from "node:crypto";

export const POSTGRES_ARTIFACT = Object.freeze({
  version: "17.11-5",
  serverMajor: 17,
  cacheDirectory: "postgresql-17.11-5",
  binaryDirectory: join("pgsql", "bin"),
});

export const CONCURRENCY_CASES = Object.freeze([
  Object.freeze({ id: "quota-new", rounds: 3, boundary: "phone/day UPSERT, absent guard", expected: "rate_limited" }),
  Object.freeze({ id: "quota-existing", rounds: 3, boundary: "phone/day UPSERT, existing guard near threshold", expected: "rate_limited" }),
  Object.freeze({ id: "quota-rollback", rounds: 3, boundary: "phone/day UPSERT rollback", expected: "second session succeeds" }),
  Object.freeze({ id: "capacity", rounds: 3, boundary: "departure row lock, final seat", expected: "departure_closed" }),
  Object.freeze({ id: "independent", rounds: 3, boundary: "different phone and departure", expected: "second session finishes before first commit" }),
]);

const CLEARED_DATABASE_ENV = Object.freeze([
  "TEST_DATABASE_URL",
  "DATABASE_URL",
  "SUPABASE_DB_URL",
]);
const REQUIRED_TOOLS = Object.freeze(["postgres.exe", "pg_ctl.exe", "initdb.exe", "psql.exe", "createdb.exe"]);
const TEMP_PREFIX = "travel-with-abdalla-pg-";
const OWNER_MARKER = ".travel-with-abdalla-owned-instance.json";
const DATABASE_NAME = "travel_with_abdalla_native_test";
const HOST = "127.0.0.1";
const SESSION_TIMEOUT_MS = 12_000;

export function sanitizePgEnvironment(source = process.env, overrides = {}) {
  const clean = {};
  for (const [key, value] of Object.entries(source)) {
    if (/^PG/i.test(key) || CLEARED_DATABASE_ENV.includes(key)) continue;
    if (value !== undefined) clean[key] = value;
  }
  return { ...clean, ...overrides };
}

export function parseArguments(argv) {
  let pgBin = null;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--pg-bin") {
      pgBin = argv[index + 1] ?? null;
      index += 1;
      if (!pgBin) throw new Error("--pg-bin requires an absolute native PostgreSQL bin path");
      continue;
    }
    if (argument === "--help") return { help: true, pgBin: null };
    throw new Error(`Unsupported argument: ${argument}. Only --pg-bin <absolute-path> is accepted.`);
  }
  if (pgBin && !isAbsolute(pgBin)) throw new Error("--pg-bin must be an absolute path");
  return { help: false, pgBin: pgBin ? resolve(pgBin) : null };
}

export function isOwnedTemporaryPath(candidate, systemTemp = tmpdir()) {
  const absoluteCandidate = resolve(candidate);
  const absoluteTemp = resolve(systemTemp);
  const rel = relative(absoluteTemp, absoluteCandidate);
  return rel !== "" && !rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel)
    && basename(absoluteCandidate).startsWith(TEMP_PREFIX);
}

export function expectedCaseExecutions(cases = CONCURRENCY_CASES) {
  return cases.reduce((total, item) => total + item.rounds, 0);
}

function sqlLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function executable(binPath, name) {
  return join(binPath, name);
}

function makeRunId(now = new Date()) {
  return `${now.toISOString().replaceAll(":", "-").replaceAll(".", "-")}-${randomBytes(3).toString("hex")}`;
}

function toolEnvironment(binPath, extra = {}) {
  return sanitizePgEnvironment(process.env, {
    PATH: `${binPath};${process.env.PATH ?? ""}`,
    PGCONNECT_TIMEOUT: "5",
    ...extra,
  });
}

function runCaptured(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    env: options.env,
    encoding: "utf8",
    windowsHide: true,
    timeout: options.timeout ?? 60_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const stdout = result.stdout ?? "";
  const stderr = result.stderr ?? "";
  if (result.error || result.status !== 0) {
    const detail = [stdout.trim(), stderr.trim(), result.error?.message].filter(Boolean).join("\n");
    throw new Error(`${basename(command)} failed with exit ${result.status ?? "spawn-error"}${detail ? `:\n${detail}` : ""}`);
  }
  return { stdout, stderr, status: result.status };
}

function appendLog(logPath, heading, result) {
  appendFileSync(logPath, `\n=== ${heading}\n${result.stdout}${result.stderr}`, "utf8");
}

async function freeLoopbackPort() {
  return await new Promise((resolvePort, rejectPort) => {
    const server = createServer();
    server.unref();
    server.once("error", rejectPort);
    server.listen(0, HOST, () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : null;
      server.close((error) => error ? rejectPort(error) : resolvePort(port));
    });
  });
}

function connectionArgs(state) {
  return ["-h", HOST, "-p", String(state.port), "-U", "postgres", "-d", DATABASE_NAME];
}

function psqlQuery(state, sql, { appName = "native-verifier-controller", timeout = 30_000 } = {}) {
  const result = runCaptured(executable(state.binPath, "psql.exe"), [
    ...connectionArgs(state), "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", sql,
  ], {
    cwd: state.workspace,
    env: toolEnvironment(state.binPath, { PGAPPNAME: appName }),
    timeout,
  });
  return result.stdout.trim();
}

function psqlFile(state, filePath, heading) {
  const result = runCaptured(executable(state.binPath, "psql.exe"), [
    ...connectionArgs(state), "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", filePath,
  ], {
    cwd: state.workspace,
    env: toolEnvironment(state.binPath, { PGAPPNAME: "native-verifier-bootstrap" }),
    timeout: 120_000,
  });
  appendLog(state.bootstrapLog, heading, result);
}

function parseJsonOutput(output) {
  const lines = output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const candidate = [...lines].reverse().find((line) => line.startsWith("{") || line.startsWith("["));
  if (!candidate) throw new Error(`Expected JSON query output, received: ${output}`);
  return JSON.parse(candidate);
}

function queryJson(state, sql, options) {
  return parseJsonOutput(psqlQuery(state, sql, options));
}

function bookingCall(departureId, phone, customerName) {
  return `select public.create_booking(
    '90000000-0000-4000-8000-000000000004'::uuid,
    ${sqlLiteral(departureId)}::uuid,
    '90000000-0000-4000-8000-000000000003'::uuid,
    1, 0, 0, '{}'::uuid[], ${sqlLiteral(customerName)}, ${sqlLiteral(phone)},
    null, null, 'website', 'ar', '{}'::jsonb
  );`;
}

function uuidFor(number) {
  return `91000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
}

function phoneFor(number) {
  return `015${String(80_000_000 + number).padStart(8, "0")}`;
}

function insertDeparture(state, id, dayOffset, capacity = 5) {
  psqlQuery(state, `insert into public.trip_departures
    (id, trip_id, departure_date, capacity, seats_reserved, status)
    values (${sqlLiteral(id)}::uuid, '90000000-0000-4000-8000-000000000004'::uuid,
      (now() at time zone 'Africa/Cairo')::date + ${Number(dayOffset)}, ${Number(capacity)}, 0, 'open');`);
}

function setRateLimit(state, value) {
  psqlQuery(state, `update public.site_settings set value_number = ${Number(value)}
    where key = 'booking.max_requests_per_phone_per_day';`);
}

function committedServiceBooking(state, departureId, phone, name) {
  psqlQuery(state, `begin; set local role service_role; ${bookingCall(departureId, phone, name)} commit;`, {
    appName: "native-verifier-preload",
  });
}

class PsqlSession {
  constructor(state, applicationName) {
    this.state = state;
    this.applicationName = applicationName;
    this.stdout = "";
    this.stderr = "";
    this.waiters = [];
    this.closed = false;
    this.child = spawn(executable(state.binPath, "psql.exe"), [
      ...connectionArgs(state), "-X", "-q", "-A", "-t", "-P", "pager=off",
    ], {
      cwd: state.workspace,
      env: toolEnvironment(state.binPath, { PGAPPNAME: applicationName }),
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child.stdout.setEncoding("utf8");
    this.child.stderr.setEncoding("utf8");
    this.child.stdout.on("data", (chunk) => {
      this.stdout += chunk;
      this.#flushWaiters();
    });
    this.child.stderr.on("data", (chunk) => {
      this.stderr += chunk;
    });
    this.child.once("close", (code) => {
      this.closed = true;
      for (const waiter of this.waiters.splice(0)) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error(`${applicationName} closed with exit ${code} before marker ${waiter.marker}\n${this.stderr}`));
      }
    });
    this.child.once("error", (error) => {
      for (const waiter of this.waiters.splice(0)) {
        clearTimeout(waiter.timer);
        waiter.reject(error);
      }
    });
  }

  #flushWaiters() {
    for (const waiter of [...this.waiters]) {
      if (!this.stdout.includes(waiter.marker)) continue;
      clearTimeout(waiter.timer);
      this.waiters.splice(this.waiters.indexOf(waiter), 1);
      waiter.resolve();
    }
  }

  send(sql) {
    if (this.closed) throw new Error(`${this.applicationName} is already closed`);
    this.child.stdin.write(`${sql}\n`);
  }

  waitFor(marker, timeout = SESSION_TIMEOUT_MS) {
    if (this.stdout.includes(marker)) return Promise.resolve();
    return new Promise((resolveWait, rejectWait) => {
      const waiter = { marker, resolve: resolveWait, reject: rejectWait, timer: null };
      waiter.timer = setTimeout(() => {
        this.waiters.splice(this.waiters.indexOf(waiter), 1);
        rejectWait(new Error(`Timed out waiting for ${marker} from ${this.applicationName}\nstdout:\n${this.stdout}\nstderr:\n${this.stderr}`));
      }, timeout);
      this.waiters.push(waiter);
    });
  }

  async beginAsService() {
    const marker = `__READY_${randomUUID()}__`;
    this.send(`\\set VERBOSITY verbose
BEGIN;
SET LOCAL ROLE service_role;
select '__SESSION__|' || pg_backend_pid() || '|role=' || current_user;
\\echo ${marker}`);
    await this.waitFor(marker);
    const matches = [...this.stdout.matchAll(/__SESSION__\|(\d+)\|role=([^\r\n]+)/g)];
    const match = matches.at(-1);
    if (!match || match[2].trim() !== "service_role") {
      throw new Error(`Session ${this.applicationName} did not enter service_role`);
    }
    this.backendPid = Number(match[1]);
    return this.backendPid;
  }

  async callBooking(departureId, phone, customerName, timeout = SESSION_TIMEOUT_MS) {
    const marker = `__CALL_${randomUUID()}__`;
    this.send(`${bookingCall(departureId, phone, customerName)}
\\echo ${marker}`);
    await this.waitFor(marker, timeout);
    return { stdout: this.stdout, stderr: this.stderr };
  }

  async finish(transactionCommand) {
    if (this.closed) return;
    const marker = `__FINISH_${randomUUID()}__`;
    this.send(`${transactionCommand};
\\echo ${marker}
\\q`);
    await this.waitFor(marker, 5_000);
    this.child.stdin.end();
    await new Promise((resolveClose) => {
      if (this.closed) resolveClose();
      else this.child.once("close", resolveClose);
    });
  }

  kill() {
    if (!this.closed) this.child.kill();
  }
}

async function waitForBlock(state, blockedPid, blockerPid, expectedApplicationName) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < SESSION_TIMEOUT_MS) {
    const rows = queryJson(state, `select coalesce(json_agg(x), '[]'::json) from (
      select pid, application_name, state, wait_event_type, wait_event,
        pg_blocking_pids(pid) as blocking_pids
      from pg_stat_activity where pid = ${Number(blockedPid)}
    ) x;`, { appName: "native-verifier-lock-observer" });
    last = rows[0] ?? null;
    if (last
      && last.application_name === expectedApplicationName
      && last.wait_event_type === "Lock"
      && last.blocking_pids.map(Number).includes(Number(blockerPid))) {
      return { ...last, observedAfterMs: Date.now() - started };
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 75));
  }
  throw new Error(`Backend ${blockedPid} was not proven blocked by ${blockerPid}; last observation: ${JSON.stringify(last)}`);
}

function exactDomainError(session, expected) {
  const expression = new RegExp(`ERROR:\\s+P0001:\\s+${expected}(?:\\r?\\n|$)`);
  if (!expression.test(session.stderr)) {
    throw new Error(`Expected exact P0001/${expected}; stderr was:\n${session.stderr}`);
  }
  return { sqlstate: "P0001", message: expected };
}

function createAssertCounter() {
  let count = 0;
  return {
    equal(actual, expected, description) {
      count += 1;
      if (actual !== expected) {
        throw new Error(`Assertion failed: ${description}; expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
      }
    },
    ok(value, description) {
      count += 1;
      if (!value) throw new Error(`Assertion failed: ${description}`);
    },
    get count() { return count; },
  };
}

function namesFor(caseId, round) {
  const prefix = `native-${caseId}-r${round}`;
  return { a: `${prefix}-A`, b: `${prefix}-B`, preload: `${prefix}-preload` };
}

function resultSnapshot(state, { phoneA, phoneB = null, names, departureA, departureB, preloadDeparture = null }) {
  const phones = phoneB ? `${sqlLiteral(phoneA)}, ${sqlLiteral(phoneB)}` : sqlLiteral(phoneA);
  const departures = [departureA, departureB, preloadDeparture].filter(Boolean).map((id) => `${sqlLiteral(id)}::uuid`).join(",");
  return queryJson(state, `select json_build_object(
    'bookings', (select coalesce(json_object_agg(customer_name, n), '{}'::json) from (
      select customer_name, count(*)::int n from public.bookings
      where customer_phone in (${phones}) group by customer_name
    ) b),
    'bookingTotal', (select count(*)::int from public.bookings where customer_phone in (${phones})),
    'quotas', (select coalesce(json_object_agg(customer_phone, request_count), '{}'::json)
      from public.booking_phone_daily_limits where customer_phone in (${phones})
        and cairo_day = (now() at time zone 'Africa/Cairo')::date),
    'departures', (select json_object_agg(id::text, json_build_object('seats', seats_reserved, 'status', status))
      from public.trip_departures where id in (${departures})),
    'payments', (select count(*)::int from public.payments p join public.bookings b on b.id=p.booking_id
      where b.customer_phone in (${phones})),
    'eventsForB', (select count(*)::int from public.booking_events e join public.bookings b on b.id=e.booking_id
      where b.customer_name=${sqlLiteral(names.b)})
  );`);
}

async function withTwoSessions(state, label, callback) {
  const appA = `twa-native-${label}-A`;
  const appB = `twa-native-${label}-B`;
  const a = new PsqlSession(state, appA);
  const b = new PsqlSession(state, appB);
  try {
    const pidA = await a.beginAsService();
    const pidB = await b.beginAsService();
    if (pidA === pidB) throw new Error(`${label} did not use independent backend PIDs`);
    const result = await callback({ a, b, pidA, pidB, appA, appB });
    return { roleA: "service_role", roleB: "service_role", ...result };
  } finally {
    try { await a.finish("ROLLBACK"); } catch { a.kill(); }
    try { await b.finish("ROLLBACK"); } catch { b.kill(); }
  }
}

async function runQuotaCommitCase(state, record, assertions, round, existingGuard, sequenceBase) {
  const caseId = existingGuard ? "quota-existing" : "quota-new";
  const names = namesFor(caseId, round);
  const phone = phoneFor(sequenceBase);
  const preload = existingGuard ? uuidFor(sequenceBase * 10) : null;
  const depA = uuidFor(sequenceBase * 10 + 1);
  const depB = uuidFor(sequenceBase * 10 + 2);
  if (preload) insertDeparture(state, preload, sequenceBase * 4, 5);
  insertDeparture(state, depA, sequenceBase * 4 + 1, 5);
  insertDeparture(state, depB, sequenceBase * 4 + 2, 5);
  setRateLimit(state, existingGuard ? 2 : 1);
  if (existingGuard) committedServiceBooking(state, preload, phone, names.preload);

  const detail = await withTwoSessions(state, `${caseId}-r${round}`, async ({ a, b, pidA, pidB, appB }) => {
    await a.callBooking(depA, phone, names.a);
    const bCall = b.callBooking(depB, phone, names.b);
    const blocked = await waitForBlock(state, pidB, pidA, appB);
    await a.finish("COMMIT");
    await bCall;
    const error = exactDomainError(b, "rate_limited");
    await b.finish("ROLLBACK");
    return { backendA: pidA, backendB: pidB, blocked, error };
  });

  const snapshot = resultSnapshot(state, { phoneA: phone, names, departureA: depA, departureB: depB, preloadDeparture: preload });
  assertions.equal(snapshot.bookings[names.a], 1, `${caseId} A committed once`);
  assertions.equal(snapshot.bookings[names.b] ?? 0, 0, `${caseId} B left no booking`);
  assertions.equal(snapshot.bookings[names.preload] ?? 0, existingGuard ? 1 : 0, `${caseId} preload count`);
  assertions.equal(snapshot.bookingTotal, existingGuard ? 2 : 1, `${caseId} committed booking total`);
  assertions.equal(snapshot.quotas[phone], existingGuard ? 2 : 1, `${caseId} quota`);
  assertions.equal(snapshot.departures[depA].seats, 1, `${caseId} A seat`);
  assertions.equal(snapshot.departures[depB].seats, 0, `${caseId} B seat rollback`);
  assertions.equal(snapshot.payments, 0, `${caseId} no payments`);
  assertions.equal(snapshot.eventsForB, 0, `${caseId} no B audit event`);
  record.push({ case: caseId, round, isolation: "read committed", ...detail, snapshot });
}

async function runQuotaRollbackCase(state, record, assertions, round, sequenceBase) {
  const caseId = "quota-rollback";
  const names = namesFor(caseId, round);
  const phone = phoneFor(sequenceBase);
  const depA = uuidFor(sequenceBase * 10 + 1);
  const depB = uuidFor(sequenceBase * 10 + 2);
  insertDeparture(state, depA, sequenceBase * 4 + 1, 5);
  insertDeparture(state, depB, sequenceBase * 4 + 2, 5);
  setRateLimit(state, 1);

  const detail = await withTwoSessions(state, `${caseId}-r${round}`, async ({ a, b, pidA, pidB, appB }) => {
    await a.callBooking(depA, phone, names.a);
    const bCall = b.callBooking(depB, phone, names.b);
    const blocked = await waitForBlock(state, pidB, pidA, appB);
    await a.finish("ROLLBACK");
    await bCall;
    await b.finish("COMMIT");
    return { backendA: pidA, backendB: pidB, blocked, result: "B committed after A rollback" };
  });

  const snapshot = resultSnapshot(state, { phoneA: phone, names, departureA: depA, departureB: depB });
  assertions.equal(snapshot.bookings[names.a] ?? 0, 0, "rollback A left no booking");
  assertions.equal(snapshot.bookings[names.b], 1, "rollback B committed once");
  assertions.equal(snapshot.bookingTotal, 1, "rollback total booking count");
  assertions.equal(snapshot.quotas[phone], 1, "rollback quota did not leak");
  assertions.equal(snapshot.departures[depA].seats, 0, "rollback A seat did not leak");
  assertions.equal(snapshot.departures[depB].seats, 1, "rollback B seat committed");
  assertions.equal(snapshot.payments, 0, "rollback no payments");
  record.push({ case: caseId, round, isolation: "read committed", ...detail, snapshot });
}

async function runCapacityCase(state, record, assertions, round, sequenceBase) {
  const caseId = "capacity";
  const names = namesFor(caseId, round);
  const phoneA = phoneFor(sequenceBase);
  const phoneB = phoneFor(sequenceBase + 1);
  const departure = uuidFor(sequenceBase * 10 + 1);
  insertDeparture(state, departure, sequenceBase * 4 + 1, 1);
  setRateLimit(state, 5);

  const detail = await withTwoSessions(state, `${caseId}-r${round}`, async ({ a, b, pidA, pidB, appB }) => {
    await a.callBooking(departure, phoneA, names.a);
    const bCall = b.callBooking(departure, phoneB, names.b);
    const blocked = await waitForBlock(state, pidB, pidA, appB);
    await a.finish("COMMIT");
    await bCall;
    const error = exactDomainError(b, "departure_closed");
    await b.finish("ROLLBACK");
    return { backendA: pidA, backendB: pidB, blocked, error };
  });

  const snapshot = resultSnapshot(state, { phoneA, phoneB, names, departureA: departure, departureB: departure });
  assertions.equal(snapshot.bookings[names.a], 1, "capacity A committed once");
  assertions.equal(snapshot.bookings[names.b] ?? 0, 0, "capacity B left no booking");
  assertions.equal(snapshot.bookingTotal, 1, "capacity never overbooked");
  assertions.equal(snapshot.quotas[phoneA], 1, "capacity A quota committed");
  assertions.equal(snapshot.quotas[phoneB] ?? 0, 0, "capacity B quota rolled back");
  assertions.equal(snapshot.departures[departure].seats, 1, "capacity final seat count");
  assertions.equal(snapshot.departures[departure].status, "full", "capacity final status");
  assertions.equal(snapshot.payments, 0, "capacity no payments");
  assertions.equal(snapshot.eventsForB, 0, "capacity no B audit event");
  record.push({ case: caseId, round, isolation: "read committed", ...detail, snapshot });
}

async function runIndependentCase(state, record, assertions, round, sequenceBase) {
  const caseId = "independent";
  const names = namesFor(caseId, round);
  const phoneA = phoneFor(sequenceBase);
  const phoneB = phoneFor(sequenceBase + 1);
  const depA = uuidFor(sequenceBase * 10 + 1);
  const depB = uuidFor(sequenceBase * 10 + 2);
  insertDeparture(state, depA, sequenceBase * 4 + 1, 5);
  insertDeparture(state, depB, sequenceBase * 4 + 2, 5);
  setRateLimit(state, 5);

  const detail = await withTwoSessions(state, `${caseId}-r${round}`, async ({ a, b, pidA, pidB }) => {
    await a.callBooking(depA, phoneA, names.a);
    const before = Date.now();
    await b.callBooking(depB, phoneB, names.b, 5_000);
    await b.finish("COMMIT");
    const bCompletedBeforeACommitMs = Date.now() - before;
    const aState = queryJson(state, `select row_to_json(x) from (
      select pid, application_name, state, wait_event_type, wait_event
      from pg_stat_activity where pid=${pidA}
    ) x;`);
    assertions.equal(aState.state, "idle in transaction", "independent A remained uncommitted when B completed");
    await a.finish("COMMIT");
    return { backendA: pidA, backendB: pidB, bCompletedBeforeACommitMs, aStateBeforeCommit: aState };
  });

  const snapshot = resultSnapshot(state, { phoneA, phoneB, names, departureA: depA, departureB: depB });
  assertions.equal(snapshot.bookings[names.a], 1, "independent A committed");
  assertions.equal(snapshot.bookings[names.b], 1, "independent B committed");
  assertions.equal(snapshot.bookingTotal, 2, "independent booking total");
  assertions.equal(snapshot.quotas[phoneA], 1, "independent A quota");
  assertions.equal(snapshot.quotas[phoneB], 1, "independent B quota");
  assertions.equal(snapshot.departures[depA].seats, 1, "independent A seat");
  assertions.equal(snapshot.departures[depB].seats, 1, "independent B seat");
  assertions.equal(snapshot.payments, 0, "independent no payments");
  record.push({ case: caseId, round, isolation: "read committed", ...detail, snapshot });
}

async function runConcurrencyVerification(state) {
  psqlQuery(state, `insert into public.destinations (id,slug,name_ar,is_active)
      values ('90000000-0000-4000-8000-000000000001','native-verifier-destination','Native verifier fictional destination',true);
    insert into public.trip_types (id,slug,name_ar,is_active)
      values ('90000000-0000-4000-8000-000000000002','native-verifier-type','Native verifier fictional type',true);
    insert into public.pickup_points (id,name_ar,city_ar,is_active)
      values ('90000000-0000-4000-8000-000000000003','Native verifier fictional pickup','Fictional city',true);
    insert into public.trips (id,slug,type_id,destination_id,title_ar,price_adult,price_child,is_active)
      values ('90000000-0000-4000-8000-000000000004','native-verifier-trip',
        '90000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000001',
        'Native verifier fictional trip',100,50,true);
    insert into public.trip_pickups (id,trip_id,pickup_point_id)
      values ('90000000-0000-4000-8000-000000000005','90000000-0000-4000-8000-000000000004',
        '90000000-0000-4000-8000-000000000003');`);

  const assertions = createAssertCounter();
  const executions = [];
  for (let round = 1; round <= 3; round += 1) {
    await runQuotaCommitCase(state, executions, assertions, round, false, 100 + round);
    await runQuotaCommitCase(state, executions, assertions, round, true, 200 + round);
    await runQuotaRollbackCase(state, executions, assertions, round, 300 + round);
    await runCapacityCase(state, executions, assertions, round, 400 + round * 2);
    await runIndependentCase(state, executions, assertions, round, 500 + round * 2);
  }
  const evidence = {
    status: "PASS",
    isolation: "READ COMMITTED",
    higherIsolation: "NOT RUN",
    caseDefinitions: CONCURRENCY_CASES,
    executionCount: executions.length,
    assertionCount: assertions.count,
    executions,
  };
  writeFileSync(join(state.runDir, "concurrency.json"), `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
  return evidence;
}

async function runSqlSuites(state) {
  const suiteLog = join(state.runDir, "sql-suites.log");
  const url = `postgresql://postgres@${HOST}:${state.port}/${DATABASE_NAME}?sslmode=disable`;
  const child = spawn(process.execPath, [join(state.workspace, "scripts", "run-sql-tests.mjs")], {
    cwd: state.workspace,
    env: toolEnvironment(state.binPath, { TEST_DATABASE_URL: url }),
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  const stream = (chunk) => {
    const text = chunk.toString();
    output += text;
    process.stdout.write(text);
  };
  child.stdout.on("data", stream);
  child.stderr.on("data", stream);
  const status = await new Promise((resolveStatus, rejectStatus) => {
    child.once("error", rejectStatus);
    child.once("close", resolveStatus);
  });
  writeFileSync(suiteLog, output, "utf8");
  if (status !== 0) throw new Error(`Existing native SQL runner failed with exit ${status}`);
  const passed = [...output.matchAll(/^passed: (\d\d_.+\.sql)$/gm)].map((match) => match[1]);
  if (passed.length !== 12) throw new Error(`Expected 12 numbered SQL suites, observed ${passed.length}`);
  const assertionNotices = [...output.matchAll(/NOTICE:\s+ok -/g)].length;
  if (assertionNotices === 0) throw new Error("Native SQL suites emitted no assertion notices");
  return { passed, assertionNotices };
}

function locateBin(explicitPath) {
  if (explicitPath) return explicitPath;
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return null;
  return join(localAppData, "TravelWithAbdalla", "postgres-local", POSTGRES_ARTIFACT.cacheDirectory, POSTGRES_ARTIFACT.binaryDirectory);
}

function probeTools(binPath) {
  if (!binPath || !isAbsolute(binPath)) return { ok: false, reason: "native bin path is unavailable" };
  const missing = REQUIRED_TOOLS.filter((name) => !existsSync(executable(binPath, name)));
  if (missing.length) return { ok: false, reason: `missing tools: ${missing.join(", ")}` };
  const versions = {};
  for (const name of ["postgres.exe", "psql.exe", "pg_ctl.exe", "initdb.exe"]) {
    const result = spawnSync(executable(binPath, name), ["--version"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 10_000,
      env: toolEnvironment(binPath),
    });
    if (result.error || result.status !== 0) return { ok: false, reason: `${name} --version failed` };
    versions[name] = (result.stdout || result.stderr || "").trim();
  }
  if (!versions["postgres.exe"].includes("17.11")) {
    return { ok: false, reason: `unexpected postgres version: ${versions["postgres.exe"]}` };
  }
  return { ok: true, versions };
}

function initializeCluster(state) {
  const init = runCaptured(executable(state.binPath, "initdb.exe"), [
    "-D", state.dataDir,
    "-U", "postgres",
    "--encoding=UTF8",
    "--no-locale",
    "--auth-host=trust",
    "--auth-local=trust",
  ], {
    cwd: state.tempRoot,
    env: toolEnvironment(state.binPath),
    timeout: 120_000,
  });
  appendLog(state.bootstrapLog, "initdb UTF8 no-locale", init);
  appendFileSync(join(state.dataDir, "postgresql.conf"), `
# Owned disposable native verifier instance
listen_addresses = '${HOST}'
port = ${state.port}
max_connections = 30
`, "utf8");
  writeFileSync(join(state.dataDir, "pg_hba.conf"), `# Loopback-only disposable trust authentication
host all all 127.0.0.1/32 trust
host all all ::1/128 reject
`, "utf8");
  // Do not capture pg_ctl start through pipes on Windows: the spawned postmaster can
  // inherit those handles and keep spawnSync waiting after pg_ctl itself has exited.
  const start = spawnSync(executable(state.binPath, "pg_ctl.exe"), [
    "start", "-D", state.dataDir, "-l", state.serverLog, "-w", "-t", "30",
  ], {
    cwd: state.tempRoot,
    env: toolEnvironment(state.binPath),
    stdio: "ignore",
    windowsHide: true,
    timeout: 45_000,
  });
  const pidFile = join(state.dataDir, "postmaster.pid");
  if (existsSync(pidFile)) {
    state.postgresPid = Number(readFileSync(pidFile, "utf8").split(/\r?\n/, 1)[0]);
    state.started = Number.isSafeInteger(state.postgresPid) && state.postgresPid > 0;
  }
  if (start.error || start.status !== 0 || !state.started) {
    throw new Error(`pg_ctl start failed with exit ${start.status ?? "spawn-error"}: ${start.error?.message ?? "no owned postmaster PID"}`);
  }
  const status = spawnSync(executable(state.binPath, "pg_ctl.exe"), ["status", "-D", state.dataDir], {
    cwd: state.tempRoot,
    env: toolEnvironment(state.binPath),
    stdio: "ignore",
    windowsHide: true,
    timeout: 10_000,
  });
  if (status.error || status.status !== 0) throw new Error("Owned postmaster did not pass pg_ctl status after startup");
  appendFileSync(state.bootstrapLog, `\n=== pg_ctl start\nstarted=true\npostgresPid=${state.postgresPid}\nreadiness=pg_ctl status passed\n`, "utf8");
  const create = runCaptured(executable(state.binPath, "createdb.exe"), [
    "-h", HOST, "-p", String(state.port), "-U", "postgres", DATABASE_NAME,
  ], {
    cwd: state.workspace,
    env: toolEnvironment(state.binPath),
    timeout: 30_000,
  });
  appendLog(state.bootstrapLog, "createdb", create);
}

function applySchema(state) {
  psqlFile(state, join(state.workspace, "supabase", "tests", "native", "bootstrap.sql"), "Supabase metadata STUB bootstrap");
  const migrationsDir = join(state.workspace, "supabase", "migrations");
  const migrations = readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort();
  if (migrations.length !== 15) throw new Error(`Expected 15 migrations, found ${migrations.length}`);
  for (const migration of migrations) psqlFile(state, join(migrationsDir, migration), `migration ${migration}`);
  psqlFile(state, join(state.workspace, "supabase", "seed.sql"), "seed.sql");
  return migrations;
}

function assertOwnedRoot(state) {
  if (!state.tempRoot || !isOwnedTemporaryPath(state.tempRoot)) throw new Error("Refusing cleanup outside owned temp prefix");
  const markerPath = join(state.tempRoot, OWNER_MARKER);
  if (!existsSync(markerPath)) throw new Error("Refusing cleanup without ownership marker");
  const marker = JSON.parse(readFileSync(markerPath, "utf8"));
  if (marker.token !== state.ownerToken || marker.runId !== state.runId) throw new Error("Refusing cleanup with mismatched ownership marker");
}

export function cleanupCluster(state, operations = {}) {
  const pathExists = operations.exists ?? existsSync;
  const spawnProcess = operations.spawn ?? spawnSync;
  const removeTree = operations.remove ?? rmSync;
  const verifyOwnership = operations.verifyOwnership ?? (() => assertOwnedRoot(state));
  const cleanup = {
    status: "FAIL",
    ownershipVerified: false,
    stopAttempted: false,
    pgCtlStopExit: null,
    pgCtlStatusChecked: false,
    pgCtlStatusExit: null,
    stoppedProven: false,
    dataDirectoryRemoved: false,
    rootRetained: true,
    postgresPid: state.postgresPid ?? null,
  };
  if (!state.tempRoot) {
    cleanup.cleanupError = "Owned temporary root is unavailable; no cleanup action was taken.";
    return cleanup;
  }
  try {
    verifyOwnership();
    cleanup.ownershipVerified = true;
  } catch (error) {
    cleanup.cleanupError = error.message;
    cleanup.manualCleanupGuidance = "Ownership could not be verified; inspect the retained path manually and do not delete or stop anything by PID alone.";
    return cleanup;
  }

  const dataDirectoryExists = Boolean(state.dataDir && pathExists(state.dataDir));
  if (dataDirectoryExists) {
    cleanup.stopAttempted = true;
    let stop;
    try {
      stop = spawnProcess(executable(state.binPath, "pg_ctl.exe"), [
        "stop", "-D", state.dataDir, "-m", "fast", "-w", "-t", "20",
      ], {
        cwd: state.tempRoot,
        env: toolEnvironment(state.binPath),
        stdio: "ignore",
        windowsHide: true,
        timeout: 30_000,
      });
      cleanup.pgCtlStopExit = stop.status ?? null;
      if (stop.error) cleanup.stopError = stop.error.message;
    } catch (error) {
      cleanup.stopError = error.message;
    }

    let status;
    cleanup.pgCtlStatusChecked = true;
    try {
      status = spawnProcess(executable(state.binPath, "pg_ctl.exe"), ["status", "-D", state.dataDir], {
        cwd: state.tempRoot,
        env: toolEnvironment(state.binPath),
        stdio: "ignore",
        windowsHide: true,
        timeout: 10_000,
      });
      cleanup.pgCtlStatusExit = status.status ?? null;
      if (status.error) cleanup.statusError = status.error.message;
      cleanup.stoppedProven = !status.error && status.status === 3;
    } catch (error) {
      cleanup.statusError = error.message;
    }
  } else {
    cleanup.stoppedProven = true;
    cleanup.stopProof = "No data directory exists under the verified owned root.";
  }

  if (!cleanup.stoppedProven) {
    cleanup.manualCleanupGuidance = "pg_ctl status did not prove the owned instance stopped (expected exit 3). The owned root was retained; inspect it and use pg_ctl status/stop against that exact data directory before manual removal.";
    return cleanup;
  }

  state.started = false;
  try {
    verifyOwnership();
    removeTree(state.tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 });
    cleanup.dataDirectoryRemoved = !pathExists(state.tempRoot);
    cleanup.rootRetained = !cleanup.dataDirectoryRemoved;
    if (!cleanup.dataDirectoryRemoved) cleanup.cleanupError = "Owned temporary root still exists after removal.";
  } catch (error) {
    cleanup.cleanupError = error.message;
  }
  cleanup.status = cleanup.stoppedProven && cleanup.dataDirectoryRemoved ? "PASS" : "FAIL";
  return cleanup;
}

export function determineFinalOutcome(bodyResult, cleanupEvidence) {
  const bodyPassed = bodyResult?.status === "PASS";
  const cleanupPassed = cleanupEvidence?.status === "PASS";
  if (bodyPassed && cleanupPassed) return { status: "PASS", reason: null, exitCode: 0 };
  if (!bodyPassed && !cleanupPassed) return { status: "FAIL", reason: "body+cleanup", exitCode: 1 };
  if (!bodyPassed) return { status: "FAIL", reason: "body", exitCode: 1 };
  return { status: "FAIL", reason: "cleanup", exitCode: 1 };
}

export function persistFinalOutcome(context, operations = {}) {
  const writeText = operations.write ?? writeFileSync;
  const finishedAt = context.finishedAt ?? new Date();
  const final = determineFinalOutcome(context.bodyResult, context.cleanupEvidence);
  const relativeRunDirectory = relative(context.workspace, context.runDir);
  const outcome = {
    runId: context.runId,
    status: final.status,
    reason: final.reason,
    bodyStatus: context.bodyResult?.status ?? "FAIL",
    cleanupStatus: context.cleanupEvidence?.status ?? "FAIL",
    startedAt: context.startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt - context.startedAt,
    relativeRunDirectory,
  };

  writeText(join(context.runDir, "cleanup.json"), `${JSON.stringify(context.cleanupEvidence, null, 2)}\n`, "utf8");
  writeText(join(context.runDir, "outcome.json"), `${JSON.stringify(outcome, null, 2)}\n`, "utf8");
  writeText(join(context.workspace, "artifacts", "postgres-local-verification", "latest-run.json"), `${JSON.stringify({
    runId: context.runId,
    status: final.status,
    reason: final.reason,
    relativeRunDirectory,
  }, null, 2)}\n`, "utf8");

  if (final.status === "PASS") {
    const metadata = {
      status: "PASS",
      ...context.bodyResult.metadata,
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt - context.startedAt,
      cleanup: context.cleanupEvidence,
    };
    writeText(join(context.runDir, "metadata.json"), `${JSON.stringify(metadata, null, 2)}\n`, "utf8");
    writeText(join(context.runDir, "summary.txt"), `${context.bodyResult.summaryLines.join("\n")}\ncleanup=PASS; stoppedProven=true; dataDirectoryRemoved=true\n`, "utf8");
  } else {
    const details = [];
    if (context.bodyResult?.error) details.push(context.bodyResult.error.stack ?? context.bodyResult.error.message ?? String(context.bodyResult.error));
    if (context.cleanupEvidence?.status !== "PASS") {
      details.push(`Cleanup FAIL: ${context.cleanupEvidence?.cleanupError ?? context.cleanupEvidence?.manualCleanupGuidance ?? "stop/removal was not proven"}`);
      if (context.cleanupEvidence?.manualCleanupGuidance) details.push(context.cleanupEvidence.manualCleanupGuidance);
    }
    writeText(join(context.runDir, "failure.txt"), `${details.join("\n")}\n`, "utf8");
  }
  return { ...final, outcome };
}

async function main() {
  if (process.platform !== "win32") {
    console.error("NOT RUN: this verifier intentionally supports Windows only.");
    return 2;
  }
  let args;
  try {
    args = parseArguments(process.argv.slice(2));
  } catch (error) {
    console.error(`NOT RUN: ${error.message}`);
    return 2;
  }
  if (args.help) {
    console.log("Usage: node scripts/verify-postgres-local.mjs [--pg-bin <absolute-path>]");
    return 0;
  }
  const workspace = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const binPath = locateBin(args.pgBin);
  const probe = probeTools(binPath);
  if (!probe.ok) {
    console.error(`NOT RUN: ${probe.reason}. Run scripts/setup-postgres-local.ps1 first.`);
    return 2;
  }

  const runId = makeRunId();
  const runDir = join(workspace, "artifacts", "postgres-local-verification", "runs", runId);
  mkdirSync(runDir, { recursive: true });
  const state = {
    workspace,
    binPath,
    runId,
    runDir,
    ownerToken: randomUUID(),
    started: false,
    postgresPid: null,
    tempRoot: null,
    dataDir: null,
    port: await freeLoopbackPort(),
    bootstrapLog: join(runDir, "bootstrap.log"),
    serverLog: null,
  };
  state.tempRoot = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
  state.dataDir = join(state.tempRoot, "data");
  state.serverLog = join(state.tempRoot, "postgres-server.log");
  writeFileSync(join(state.tempRoot, OWNER_MARKER), `${JSON.stringify({ runId, token: state.ownerToken })}\n`, "utf8");
  writeFileSync(state.bootstrapLog, "Native PostgreSQL disposable bootstrap evidence\n", "utf8");

  const startedAt = new Date();
  let bodyResult = { status: "FAIL", error: new Error("Verification body did not complete.") };
  let signalExit = false;
  const emergencyCleanup = (signal) => {
    if (signalExit) return;
    signalExit = true;
    const signalBody = { status: "FAIL", error: new Error(`Verification interrupted by ${signal}.`) };
    const cleanupEvidence = cleanupCluster(state);
    try {
      persistFinalOutcome({ workspace, runDir, runId, startedAt, bodyResult: signalBody, cleanupEvidence });
    } catch (error) {
      console.error(`Could not persist ${signal} outcome: ${error.message}`);
    }
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  process.once("SIGINT", () => emergencyCleanup("SIGINT"));
  process.once("SIGTERM", () => emergencyCleanup("SIGTERM"));

  try {
    console.log(`Starting fresh loopback-only PostgreSQL instance for run ${runId}`);
    initializeCluster(state);
    const server = queryJson(state, `select json_build_object(
      'version', version(),
      'serverVersion', current_setting('server_version'),
      'serverVersionNum', current_setting('server_version_num')::int,
      'listenAddresses', current_setting('listen_addresses'),
      'port', current_setting('port')::int,
      'transactionIsolation', current_setting('transaction_isolation')
    );`);
    if (server.listenAddresses !== HOST) throw new Error(`Server is not loopback-only: ${server.listenAddresses}`);
    if (Number(server.serverVersionNum) < 150000) throw new Error(`PostgreSQL 15+ required, got ${server.serverVersion}`);

    const migrations = applySchema(state);
    const cronInstalled = psqlQuery(state, "select exists(select 1 from pg_extension where extname='pg_cron');") === "t";
    const suiteResult = await runSqlSuites(state);
    const concurrency = await runConcurrencyVerification(state);
    bodyResult = {
      status: "PASS",
      metadata: {
        runId,
        startedAt: startedAt.toISOString(),
        node: process.version,
        tools: probe.versions,
        server,
        cacheBin: binPath,
        freshCluster: true,
        host: HOST,
        databaseName: DATABASE_NAME,
        auth: "trust on disposable loopback-only instance",
        stubBootstrap: "Supabase Auth/Storage metadata SQL STUB only",
        migrationCount: migrations.length,
        migrations,
        seedApplied: true,
        sqlSuiteCount: suiteResult.passed.length,
        sqlAssertionNotices: suiteResult.assertionNotices,
        sqlSuites: suiteResult.passed,
        concurrencyExecutions: concurrency.executionCount,
        concurrencyAssertions: concurrency.assertionCount,
        isolation: "READ COMMITTED",
        higherIsolation: "NOT RUN",
        pgCronInstalled: cronInstalled,
        schedulingVerified: false,
      },
      summaryLines: [
        "PASS: native PostgreSQL disposable verification",
        `server=${server.serverVersion}`,
        `migrations=${migrations.length}`,
        "seed=applied",
        `sqlSuites=${suiteResult.passed.length}`,
        `sqlAssertionNotices=${suiteResult.assertionNotices}`,
        `concurrencyExecutions=${concurrency.executionCount}`,
        `concurrencyAssertions=${concurrency.assertionCount}`,
        "isolation=READ COMMITTED",
        "higherIsolation=NOT RUN",
        `pg_cron=${cronInstalled ? "present" : "absent"}; scheduling=NOT VERIFIED`,
        "Supabase Auth/Storage HTTP/JWT/RLS gateway=NOT VERIFIED (metadata SQL STUB only)",
      ],
      successMessage: `PASS: ${suiteResult.passed.length} SQL suites (${suiteResult.assertionNotices} notices); ${concurrency.executionCount} concurrent executions; ${concurrency.assertionCount} assertions.`,
    };
  } catch (error) {
    bodyResult = { status: "FAIL", error };
    console.error(`FAIL: ${error.message}`);
  }

  const cleanupEvidence = cleanupCluster(state);
  const final = persistFinalOutcome({ workspace, runDir, runId, startedAt, bodyResult, cleanupEvidence });
  console.log(`Cleanup: stoppedProven=${cleanupEvidence.stoppedProven === true}; removed=${cleanupEvidence.dataDirectoryRemoved === true}; retained=${cleanupEvidence.rootRetained === true}`);
  if (final.status === "PASS") console.log(bodyResult.successMessage);
  else console.error(`FAIL: final outcome ${final.reason}; run ${runId}`);
  return final.exitCode;
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  process.exitCode = await main();
}
