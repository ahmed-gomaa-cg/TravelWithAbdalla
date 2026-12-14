import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const APPROVED_STAGE = String.raw`E:\ZadLoop\TravelWithAbdalla-secret-free-stage`;
export const TEST_ORIGIN = "https://travel-with-abdallah-test.ahmed-gomaa-mohammed1995.workers.dev";
export const TEST_SUPABASE_ORIGIN = "https://yeoldqraolbecekrxvfs.supabase.co";
export const ACCESS_PATHS = ["/", "/en", "/admin/login", "/robots.txt", "/sitemap.xml"];

const CONFIG_NAME = "wrangler.jsonc";
const MAX_CONFIG_BYTES = 64 * 1024;
const REQUIRED_PUBLIC_VARS = [
  "NEXT_PUBLIC_SITE_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
  "TURNSTILE_BYPASS_FOR_LOCAL_TESTING",
  "EMAIL_FROM",
  "VERCEL_ENV",
];
const PRIVATE_NAME = /(?:SERVICE_ROLE|BOOKING_VIEW_SECRET|TURNSTILE_SECRET|RESEND_API_KEY|ADMIN_DEMO_SECRET|PRIVATE_KEY|PASSWORD|API_TOKEN|ACCOUNT_ID)/i;

export class LaunchAuditError extends Error {
  constructor(code) {
    super(code);
    this.name = "LaunchAuditError";
    this.code = code;
  }
}

function fail(code) {
  throw new LaunchAuditError(code);
}

function comparableWindowsPath(value) {
  return path.win32.normalize(value).replace(/[\\/]+$/, "").toLowerCase();
}

export function validateStageArgument(value) {
  if (typeof value !== "string" || value.trim() !== value || value.length === 0) fail("STAGE_REQUIRED");
  if (!path.win32.isAbsolute(value)) fail("STAGE_NOT_ABSOLUTE");
  const segments = value.replaceAll("/", "\\").split("\\");
  if (segments.includes(".") || segments.includes("..")) fail("STAGE_TRAVERSAL_REJECTED");
  if (comparableWindowsPath(value) !== comparableWindowsPath(APPROVED_STAGE)) fail("STAGE_NOT_ALLOWLISTED");
  return APPROVED_STAGE;
}

export function parseArguments(argv) {
  let stage;
  let checkAccess = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--stage") {
      if (stage !== undefined || index + 1 >= argv.length) fail("INVALID_ARGUMENTS");
      stage = argv[index + 1];
      index += 1;
    } else if (argument === "--check-access") {
      if (checkAccess) fail("INVALID_ARGUMENTS");
      checkAccess = true;
    } else {
      fail("INVALID_ARGUMENTS");
    }
  }
  return { stage: validateStageArgument(stage), checkAccess };
}

export function parseConfigJson(text) {
  if (typeof text !== "string" || Buffer.byteLength(text, "utf8") > MAX_CONFIG_BYTES) fail("CONFIG_SIZE_INVALID");
  try {
    const parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) fail("CONFIG_SHAPE_INVALID");
    return parsed;
  } catch (error) {
    if (error instanceof LaunchAuditError) throw error;
    fail("CONFIG_JSON_INVALID");
  }
}

export async function readConfigJson(filePath, dependencies = {}) {
  const statFile = dependencies.lstat ?? lstat;
  const readText = dependencies.readFile ?? readFile;
  const status = await statFile(filePath).catch(() => fail("CONFIG_NOT_READABLE"));
  if (status.isSymbolicLink() || !status.isFile() || status.size > MAX_CONFIG_BYTES) fail("CONFIG_FILE_UNSAFE");
  const text = await readText(filePath, "utf8").catch(() => fail("CONFIG_NOT_READABLE"));
  return parseConfigJson(text);
}

function validOrigin(value, expected) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.href === `${expected}/`
      && url.protocol === "https:"
      && !url.username
      && !url.password
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}

function validAnonKey(value) {
  if (typeof value !== "string" || value.length < 80 || value.length > 4096) return false;
  const parts = value.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return payload?.role === "anon" && payload?.ref === "yeoldqraolbecekrxvfs";
  } catch {
    return false;
  }
}

function publicState(name, state) {
  return { name, state };
}

export function auditWranglerConfig(config) {
  const violations = [];
  const vars = config?.vars;
  if (!vars || typeof vars !== "object" || Array.isArray(vars)) {
    return {
      configStates: REQUIRED_PUBLIC_VARS.map((name) => publicState(name, "MISSING")),
      plaintextPrivateNames: [],
      violations: [{ code: "VARS_OBJECT_MISSING" }],
    };
  }

  const plaintextPrivateNames = Object.keys(vars).filter((name) => PRIVATE_NAME.test(name)).sort();
  if (plaintextPrivateNames.length > 0) violations.push({ code: "PLAINTEXT_PRIVATE_VARIABLE_NAMES", names: plaintextPrivateNames });

  const states = [
    publicState("NEXT_PUBLIC_SITE_URL", validOrigin(vars.NEXT_PUBLIC_SITE_URL, TEST_ORIGIN) ? "KNOWN_PROTECTED_TEST" : "INVALID_OR_UNEXPECTED"),
    publicState("NEXT_PUBLIC_SUPABASE_URL", validOrigin(vars.NEXT_PUBLIC_SUPABASE_URL, TEST_SUPABASE_ORIGIN) ? "KNOWN_TEST_PROJECT" : "INVALID_OR_UNEXPECTED"),
    publicState("NEXT_PUBLIC_SUPABASE_ANON_KEY", validAnonKey(vars.NEXT_PUBLIC_SUPABASE_ANON_KEY) ? "PLAUSIBLE_ANON_FOR_TEST_PROJECT" : "INVALID_OR_UNEXPECTED"),
    publicState("NEXT_PUBLIC_TURNSTILE_SITE_KEY", typeof vars.NEXT_PUBLIC_TURNSTILE_SITE_KEY === "string" && /^0x[A-Za-z0-9_-]{10,}$/.test(vars.NEXT_PUBLIC_TURNSTILE_SITE_KEY) ? "CONFIGURED_PUBLIC_KEY" : "MISSING_OR_INVALID"),
    publicState("TURNSTILE_BYPASS_FOR_LOCAL_TESTING", typeof vars.TURNSTILE_BYPASS_FOR_LOCAL_TESTING === "string" && ["", "0", "false"].includes(vars.TURNSTILE_BYPASS_FOR_LOCAL_TESTING.trim().toLowerCase()) ? "DISABLED" : "UNSAFE_FOR_PRODUCTION"),
    publicState("EMAIL_FROM", typeof vars.EMAIL_FROM === "string" && vars.EMAIL_FROM.trim() ? "CONFIGURED_NOT_PRINTED" : "MISSING"),
    publicState("VERCEL_ENV", vars.VERCEL_ENV === "production" ? "PRODUCTION_MODE" : "INVALID_OR_UNEXPECTED"),
  ];

  for (const item of states) {
    if (["INVALID_OR_UNEXPECTED", "MISSING_OR_INVALID", "UNSAFE_FOR_PRODUCTION"].includes(item.state)) {
      violations.push({ code: "PUBLIC_CONFIG_INVALID", name: item.name });
    }
  }

  if (config.name !== "travel-with-abdallah-test") violations.push({ code: "WORKER_NAME_INVALID" });
  if (config.main !== ".cloudflare-build/.open-next/worker.js") violations.push({ code: "WORKER_ENTRY_INVALID" });
  if (config.assets?.directory !== ".cloudflare-build/.open-next/assets") violations.push({ code: "ASSETS_DIRECTORY_INVALID" });

  return { configStates: states, plaintextPrivateNames, violations };
}

async function verifyApprovedStage(stage, dependencies = {}) {
  const statPath = dependencies.lstat ?? lstat;
  const resolveRealPath = dependencies.realpath ?? realpath;
  const stageStatus = await statPath(stage).catch(() => fail("STAGE_NOT_READABLE"));
  if (stageStatus.isSymbolicLink() || !stageStatus.isDirectory()) fail("STAGE_DIRECTORY_UNSAFE");
  const actual = await resolveRealPath(stage).catch(() => fail("STAGE_NOT_READABLE"));
  if (comparableWindowsPath(actual) !== comparableWindowsPath(APPROVED_STAGE)) fail("STAGE_REALPATH_MISMATCH");
  return path.win32.join(stage, CONFIG_NAME);
}

function fixedAccessUrl(pathname) {
  if (!ACCESS_PATHS.includes(pathname)) fail("ACCESS_PATH_NOT_ALLOWLISTED");
  const url = new URL(pathname, TEST_ORIGIN);
  if (url.origin !== TEST_ORIGIN || url.username || url.password) fail("ACCESS_URL_INVALID");
  return url;
}

function accessLocationIsValid(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && url.hostname.endsWith(".cloudflareaccess.com");
  } catch {
    return false;
  }
}

export async function checkAnonymousAccess(fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== "function") fail("FETCH_UNAVAILABLE");
  const results = [];
  for (const pathname of ACCESS_PATHS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetchImpl(fixedAccessUrl(pathname), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: { accept: "text/html,application/xml;q=0.9,*/*;q=0.1" },
      });
      const blocked = response.status === 302 && accessLocationIsValid(response.headers.get("location"));
      results.push({ path: pathname, status: response.status, state: blocked ? "BLOCKED_BY_CLOUDFLARE_ACCESS" : "NOT_STRICTLY_BLOCKED" });
      await response.body?.cancel().catch(() => undefined);
    } catch {
      results.push({ path: pathname, status: null, state: "ACCESS_CHECK_UNVERIFIED" });
    } finally {
      clearTimeout(timer);
    }
  }
  return results;
}

export async function runAudit(options, dependencies = {}) {
  const configPath = await verifyApprovedStage(options.stage, dependencies);
  const config = await readConfigJson(configPath, dependencies);
  const configAudit = auditWranglerConfig(config);
  const blockers = [
    "PROTECTED_TEST_IS_NOT_PUBLIC_PRODUCTION",
    "OWNER_APPROVED_DOMAIN_AND_COMPANY_DATA_PENDING",
    "SEPARATE_TEST_VS_PRODUCTION_RESOURCE_DECISION_PENDING",
    "MAIL_SENDER_AND_RESEND_VERIFICATION_PENDING",
    "OWNER_APPROVED_NON_DEMO_CONTENT_POLICIES_AND_MEDIA_PENDING",
    "REMOTE_MIGRATIONS_CRON_BACKUP_RESTORE_AND_ACCEPTANCE_UNVERIFIED",
  ];
  const unverified = [
    "ENCRYPTED_SECRET_PRESENCE_CANNOT_BE_PROVED_FROM_LOCAL_CONFIG",
    "NO_REMOTE_DATABASE_OR_AUTH_MUTATION_WAS_ATTEMPTED",
    "NO_DEPLOYMENT_DNS_OR_PUBLIC_OPENING_WAS_ATTEMPTED",
  ];
  const access = options.checkAccess ? await checkAnonymousAccess(dependencies.fetch ?? globalThis.fetch) : null;
  const accessViolations = access?.filter((item) => item.state !== "BLOCKED_BY_CLOUDFLARE_ACCESS")
    .map((item) => ({ code: "ACCESS_NOT_CONFIRMED", path: item.path })) ?? [];
  const violations = [...configAudit.violations, ...accessViolations];

  return {
    auditComplete: true,
    launchReady: false,
    status: violations.length === 0 ? "NOT_READY" : "CONFIG_INVALID",
    stage: "APPROVED_SECRET_FREE_STAGE",
    networkMode: options.checkAccess ? "ANONYMOUS_GET_FIXED_TEST_ORIGIN" : "OFF",
    configStates: configAudit.configStates,
    plaintextPrivateNames: configAudit.plaintextPrivateNames,
    encryptedSecrets: "UNVERIFIED_FROM_LOCAL_FILE",
    access,
    blockers,
    unverified,
    violations,
  };
}

function safeErrorReport(error) {
  return {
    auditComplete: false,
    launchReady: false,
    status: "ERROR",
    error: error instanceof LaunchAuditError ? error.code : "UNEXPECTED_AUDIT_ERROR",
  };
}

export async function main(argv = process.argv.slice(2), dependencies = {}) {
  try {
    const options = parseArguments(argv);
    const report = await runAudit(options, dependencies);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return report.violations.length === 0 ? 0 : 1;
  } catch (error) {
    process.stdout.write(`${JSON.stringify(safeErrorReport(error), null, 2)}\n`);
    return 1;
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : null;
if (invokedPath === import.meta.url) process.exitCode = await main();
