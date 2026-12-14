import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const PROJECT_REF = "wvcuegumvlwbsxwhzxqz";
export const PROJECT_ORIGIN = "https://wvcuegumvlwbsxwhzxqz.supabase.co";
export const APPROVED_CREDENTIALS_FILE = String.raw`E:\ZadLoop\TravelWithAbdalla-prod-secrets.env`;
export const MAX_CREDENTIAL_BYTES = 64 * 1024;
export const MAX_METADATA_BODY_BYTES = 64 * 1024;
export const REMOTE_AUDIT_TIMEOUT_MS = 20_000;
export const EXPECTED_REQUEST_COUNT = 36;

export const PRODUCTION_TABLES = Object.freeze([
  "destinations",
  "trip_types",
  "pickup_points",
  "trips",
  "trip_images",
  "trip_itinerary_items",
  "trip_pickups",
  "trip_departures",
  "trip_extras",
  "bookings",
  "booking_events",
  "payments",
  "reviews",
  "inquiries",
  "media_assets",
  "faq_categories",
  "faqs",
  "blog_posts",
  "offers",
  "site_settings",
  "message_templates",
  "content_pages",
  "content_sections",
  "content_items",
  "navigation_items",
  "profiles",
  "booking_phone_daily_limits",
]);

export const ANONYMOUS_TABLE_PROBES = Object.freeze([
  Object.freeze({ table: "trips", expected: "PUBLIC_READ" }),
  Object.freeze({ table: "profiles", expected: "DENIED" }),
  Object.freeze({ table: "bookings", expected: "DENIED" }),
  Object.freeze({ table: "payments", expected: "DENIED" }),
  Object.freeze({ table: "inquiries", expected: "DENIED" }),
  Object.freeze({ table: "booking_events", expected: "DENIED" }),
  Object.freeze({ table: "booking_phone_daily_limits", expected: "DENIED" }),
]);

const REQUIRED_ENV_KEYS = Object.freeze([
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
]);
const REQUIRED_ENV_KEY_SET = new Set(REQUIRED_ENV_KEYS);
const EXPECTED_BUCKETS = Object.freeze([
  Object.freeze({ id: "payment-receipts", public: false, fileSizeLimit: 5_242_880 }),
  Object.freeze({ id: "public-media", public: true, fileSizeLimit: 5_242_880 }),
]);
const USAGE = "node scripts/verify-production-readonly.mjs [--check-remote]";
const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });

export class ProductionReadonlyError extends Error {
  constructor(code, safeDetails = undefined) {
    super(code);
    this.name = "ProductionReadonlyError";
    this.code = code;
    this.safeDetails = safeDetails;
  }
}

function fail(code, safeDetails) {
  throw new ProductionReadonlyError(code, safeDetails);
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function parseArguments(argv) {
  if (argv.length === 0) return Object.freeze({ mode: "offline" });
  if (argv.length === 1 && argv[0] === "--check-remote") {
    return Object.freeze({ mode: "remote" });
  }
  fail("INVALID_ARGUMENTS");
}

function parseQuotedValue(rawValue, quote) {
  let value = "";
  let index = 1;
  while (index < rawValue.length) {
    const character = rawValue[index];
    if (character === quote) {
      const remainder = rawValue.slice(index + 1).trimStart();
      if (remainder !== "" && !remainder.startsWith("#")) fail("ENV_LINE_INVALID");
      return value;
    }
    if (character === "\\") {
      if (quote !== '"' || index + 1 >= rawValue.length) fail("ENV_LINE_INVALID");
      const escaped = rawValue[index + 1];
      if (escaped !== "\\" && escaped !== '"') fail("ENV_LINE_INVALID");
      value += escaped;
      index += 2;
      continue;
    }
    value += character;
    index += 1;
  }
  fail("ENV_LINE_INVALID");
}

function parseEnvValue(rawValue) {
  const trimmed = rawValue.trimStart();
  if (trimmed === "") fail("ENV_VALUE_EMPTY");
  let value;
  if (trimmed.startsWith('"') || trimmed.startsWith("'")) {
    value = parseQuotedValue(trimmed, trimmed[0]);
  } else {
    const match = trimmed.match(/^([^\s#]+)(?:\s+#.*)?$/);
    if (!match) fail("ENV_LINE_INVALID");
    value = match[1];
  }
  if (value === "") fail("ENV_VALUE_EMPTY");
  if (value.includes("$") || value.includes("`")) fail("ENV_INTERPOLATION_UNSUPPORTED");
  return value;
}

export function parseCredentialsEnv(text) {
  if (typeof text !== "string") fail("ENV_TEXT_INVALID");
  const normalized = text.startsWith("\uFEFF") ? text.slice(1) : text;
  const values = Object.create(null);
  for (const rawLine of normalized.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) continue;
    const match = rawLine.match(/^\s*([A-Z][A-Z0-9_]*)\s*=([\s\S]*)$/);
    if (!match) fail("ENV_LINE_INVALID");
    const key = match[1];
    if (!REQUIRED_ENV_KEY_SET.has(key)) fail("ENV_UNKNOWN_KEY");
    if (Object.hasOwn(values, key)) fail("ENV_DUPLICATE_KEY");
    values[key] = parseEnvValue(match[2]);
  }
  for (const key of REQUIRED_ENV_KEYS) {
    if (!Object.hasOwn(values, key)) fail("ENV_REQUIRED_KEY_MISSING");
  }
  return Object.freeze({ ...values });
}

function decodeJwtPayload(token) {
  if (typeof token !== "string") fail("JWT_INVALID");
  const segments = token.split(".");
  if (segments.length !== 3 || segments.some((segment) => !/^[A-Za-z0-9_-]+$/.test(segment))) {
    fail("JWT_INVALID");
  }
  if (segments[1].length > 16_384) fail("JWT_INVALID");
  let payload;
  try {
    payload = JSON.parse(Buffer.from(segments[1], "base64url").toString("utf8"));
  } catch {
    fail("JWT_INVALID");
  }
  if (!isPlainObject(payload)) fail("JWT_INVALID");
  return payload;
}

export function validateCredentials(credentials, nowMs = Date.now()) {
  if (!isPlainObject(credentials)) fail("CREDENTIALS_INVALID");
  if (credentials.NEXT_PUBLIC_SUPABASE_URL !== PROJECT_ORIGIN) fail("PROJECT_ORIGIN_MISMATCH");

  const anonKey = credentials.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = credentials.SUPABASE_SERVICE_ROLE_KEY;
  if (anonKey === serviceKey) fail("JWT_KEYS_NOT_DISTINCT");

  const checks = [
    [anonKey, "anon"],
    [serviceKey, "service_role"],
  ];
  const nowSeconds = Math.floor(nowMs / 1000);
  for (const [token, expectedRole] of checks) {
    const payload = decodeJwtPayload(token);
    if (payload.ref !== PROJECT_REF) fail("JWT_PROJECT_MISMATCH");
    if (payload.role !== expectedRole) fail("JWT_ROLE_MISMATCH");
    if (Object.hasOwn(payload, "exp")) {
      if (!Number.isSafeInteger(payload.exp) || payload.exp <= nowSeconds) fail("JWT_EXPIRED_OR_INVALID_EXP");
    }
  }

  return Object.freeze({
    origin: PROJECT_ORIGIN,
    anonKey,
    serviceKey,
  });
}

function decodeCredentialBytes(bytes) {
  try {
    return UTF8_DECODER.decode(bytes);
  } catch {
    fail("CREDENTIAL_FILE_INVALID_UTF8");
  }
}

export async function loadApprovedCredentials(
  loadIO = { lstat, readFile },
  nowMs = Date.now(),
) {
  let stat;
  try {
    stat = await loadIO.lstat(APPROVED_CREDENTIALS_FILE);
  } catch {
    fail("CREDENTIAL_FILE_UNAVAILABLE");
  }
  if (stat.isSymbolicLink() || !stat.isFile()) fail("CREDENTIAL_FILE_UNSAFE");
  if (!Number.isSafeInteger(stat.size) || stat.size < 1 || stat.size > MAX_CREDENTIAL_BYTES) {
    fail("CREDENTIAL_FILE_SIZE_INVALID");
  }

  let bytes;
  try {
    bytes = await loadIO.readFile(APPROVED_CREDENTIALS_FILE);
  } catch {
    fail("CREDENTIAL_FILE_UNAVAILABLE");
  }
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (buffer.length < 1 || buffer.length > MAX_CREDENTIAL_BYTES) fail("CREDENTIAL_FILE_SIZE_INVALID");
  const parsed = parseCredentialsEnv(decodeCredentialBytes(buffer));
  validateCredentials(parsed, nowMs);
  return parsed;
}

function restUrl(table) {
  return `${PROJECT_ORIGIN}/rest/v1/${table}?select=*&limit=0`;
}

function requestHeaders(key) {
  return Object.freeze({
    accept: "application/json",
    apikey: key,
    authorization: `Bearer ${key}`,
  });
}

async function cancelBody(response) {
  try {
    await response.body?.cancel();
  } catch {
    // Body cancellation is best-effort and never changes the audit result.
  }
}

async function fetchFixedGet(url, key, context) {
  const remaining = context.deadline - context.now();
  if (remaining <= 0) fail("REMOTE_AUDIT_TIMEOUT");
  const signal = context.timeoutSignal(Math.max(1, remaining));
  let response;
  try {
    response = await context.fetchImpl(url, {
      method: "GET",
      headers: requestHeaders(key),
      redirect: "manual",
      signal,
    });
  } catch {
    if (signal.aborted || context.now() >= context.deadline) fail("REMOTE_AUDIT_TIMEOUT");
    fail("REMOTE_TRANSPORT_FAILED");
  }
  context.requestCount += 1;
  if (!response || !Number.isInteger(response.status)) fail("REMOTE_RESPONSE_INVALID");
  if (response.status >= 300 && response.status < 400) {
    await cancelBody(response);
    fail("REMOTE_REDIRECT_REFUSED");
  }
  return response;
}

async function readBoundedJson(response) {
  const contentType = response.headers?.get?.("content-type") ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    await cancelBody(response);
    fail("METADATA_CONTENT_TYPE_INVALID");
  }
  if (!response.body || typeof response.body.getReader !== "function") fail("METADATA_BODY_INVALID");

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) fail("METADATA_BODY_INVALID");
      total += value.byteLength;
      if (total > MAX_METADATA_BODY_BYTES) {
        await reader.cancel();
        fail("METADATA_BODY_TOO_LARGE");
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ProductionReadonlyError) throw error;
    fail("METADATA_BODY_READ_FAILED");
  }

  let text;
  try {
    text = UTF8_DECODER.decode(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total));
  } catch {
    fail("METADATA_BODY_INVALID_UTF8");
  }
  try {
    return JSON.parse(text);
  } catch {
    fail("METADATA_JSON_INVALID");
  }
}

function normalizeBuckets(payload) {
  if (!Array.isArray(payload)) fail("BUCKET_RESPONSE_SCHEMA_INVALID");
  if (payload.length !== EXPECTED_BUCKETS.length) {
    fail("BUCKET_COUNT_MISMATCH", { actualBucketCount: payload.length });
  }
  const byId = new Map();
  for (const item of payload) {
    if (!isPlainObject(item) || typeof item.id !== "string" || byId.has(item.id)) {
      fail("BUCKET_RESPONSE_SCHEMA_INVALID");
    }
    byId.set(item.id, item);
  }

  return EXPECTED_BUCKETS.map((expected) => {
    const actual = byId.get(expected.id);
    if (!actual) fail("BUCKET_SET_MISMATCH");
    if (typeof actual.public !== "boolean" || !Number.isSafeInteger(actual.file_size_limit)) {
      fail("BUCKET_RESPONSE_SCHEMA_INVALID");
    }
    if (actual.public !== expected.public) fail("BUCKET_EXPOSURE_MISMATCH");
    if (actual.file_size_limit !== expected.fileSizeLimit) fail("BUCKET_FILE_SIZE_MISMATCH");
    return Object.freeze({
      id: expected.id,
      public: actual.public,
      fileSizeLimit: actual.file_size_limit,
    });
  });
}

function normalizeAuthSettings(payload) {
  if (!isPlainObject(payload) || !isPlainObject(payload.external)) {
    fail("AUTH_SETTINGS_SCHEMA_INVALID");
  }
  const normalized = {
    disableSignup: payload.disable_signup,
    mailerAutoconfirm: payload.mailer_autoconfirm,
    externalEmail: payload.external.email,
    externalPhone: payload.external.phone,
  };
  if (Object.values(normalized).some((value) => typeof value !== "boolean")) {
    fail("AUTH_SETTINGS_SCHEMA_INVALID");
  }
  return Object.freeze(normalized);
}

export async function runRemoteAudit(
  credentials,
  {
    fetchImpl = globalThis.fetch,
    now = Date.now,
    timeoutSignal = AbortSignal.timeout,
  } = {},
) {
  if (typeof fetchImpl !== "function" || typeof timeoutSignal !== "function") fail("AUDIT_DEPENDENCY_INVALID");
  const validated = validateCredentials(credentials, now());
  const context = {
    fetchImpl,
    now,
    timeoutSignal,
    deadline: now() + REMOTE_AUDIT_TIMEOUT_MS,
    requestCount: 0,
  };
  const serviceTableReads = [];
  const anonymousReadProbes = [];

  for (const table of PRODUCTION_TABLES) {
    const response = await fetchFixedGet(restUrl(table), validated.serviceKey, context);
    const status = response.status;
    await cancelBody(response);
    if (status !== 200) fail("SERVICE_TABLE_STATUS_UNEXPECTED");
    serviceTableReads.push(Object.freeze({ table, status }));
  }

  for (const probe of ANONYMOUS_TABLE_PROBES) {
    const response = await fetchFixedGet(restUrl(probe.table), validated.anonKey, context);
    const status = response.status;
    await cancelBody(response);
    if (probe.expected === "PUBLIC_READ") {
      if (status !== 200) fail("ANON_PUBLIC_STATUS_UNEXPECTED");
    } else if (status === 200) {
      fail("ANON_SENSITIVE_TABLE_EXPOSED");
    } else if (status !== 401 && status !== 403) {
      fail("ANON_SENSITIVE_STATUS_UNEXPECTED");
    }
    anonymousReadProbes.push(Object.freeze({ table: probe.table, status }));
  }

  const bucketResponse = await fetchFixedGet(
    `${PROJECT_ORIGIN}/storage/v1/bucket`,
    validated.serviceKey,
    context,
  );
  if (bucketResponse.status !== 200) {
    await cancelBody(bucketResponse);
    fail("BUCKET_STATUS_UNEXPECTED");
  }
  const storageBuckets = normalizeBuckets(await readBoundedJson(bucketResponse));

  const authResponse = await fetchFixedGet(
    `${PROJECT_ORIGIN}/auth/v1/settings`,
    validated.anonKey,
    context,
  );
  if (authResponse.status !== 200) {
    await cancelBody(authResponse);
    fail("AUTH_SETTINGS_STATUS_UNEXPECTED");
  }
  const authSettings = normalizeAuthSettings(await readBoundedJson(authResponse));

  if (context.requestCount !== EXPECTED_REQUEST_COUNT) fail("REQUEST_COUNT_INVARIANT_FAILED");
  const blockers = ["MANUAL_RLS_CRON_OWNER_EVIDENCE_PENDING"];
  if (!authSettings.disableSignup) blockers.unshift("AUTH_SIGNUP_STILL_ENABLED");

  return Object.freeze({
    auditComplete: true,
    infrastructureChecksPassed: true,
    authSignupDisabled: authSettings.disableSignup,
    launchReady: false,
    status: "NOT_READY",
    remoteVerification: "COMPLETE",
    requestCount: context.requestCount,
    serviceTableReads: Object.freeze(serviceTableReads),
    anonymousReadProbes: Object.freeze(anonymousReadProbes),
    storageBuckets: Object.freeze(storageBuckets),
    authSettings,
    blockers: Object.freeze(blockers),
    jwtSignatureVerified: false,
  });
}

function offlineReport() {
  return {
    auditComplete: false,
    infrastructureChecksPassed: false,
    authSignupDisabled: null,
    launchReady: false,
    status: "NOT_READY",
    remoteVerification: "UNVERIFIED",
    requestCount: 0,
    usage: USAGE,
    blockers: ["REMOTE_CHECK_NOT_RUN", "MANUAL_RLS_CRON_OWNER_EVIDENCE_PENDING"],
  };
}

function failedReport(error) {
  const code = error instanceof ProductionReadonlyError ? error.code : "UNEXPECTED_ERROR";
  const report = {
    auditComplete: false,
    infrastructureChecksPassed: false,
    authSignupDisabled: null,
    launchReady: false,
    status: "NOT_READY",
    remoteVerification: "FAILED",
    errorCode: code,
  };
  if (error instanceof ProductionReadonlyError && error.safeDetails) {
    report.details = error.safeDetails;
  }
  if (code === "INVALID_ARGUMENTS") report.usage = USAGE;
  return report;
}

export async function runCli(
  argv,
  {
    stdout = process.stdout,
    stderr = process.stderr,
    fetchImpl = globalThis.fetch,
    loadIO = { lstat, readFile },
    now = Date.now,
    timeoutSignal = AbortSignal.timeout,
  } = {},
) {
  try {
    const { mode } = parseArguments(argv);
    if (mode === "offline") {
      stdout.write(`${JSON.stringify(offlineReport())}\n`);
      return 0;
    }
    const credentials = await loadApprovedCredentials(loadIO, now());
    const report = await runRemoteAudit(credentials, { fetchImpl, now, timeoutSignal });
    stdout.write(`${JSON.stringify(report)}\n`);
    return 0;
  } catch (error) {
    stderr.write(`${JSON.stringify(failedReport(error))}\n`);
    return 1;
  }
}

const isMain = process.argv[1]
  && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  process.exitCode = await runCli(process.argv.slice(2));
}
