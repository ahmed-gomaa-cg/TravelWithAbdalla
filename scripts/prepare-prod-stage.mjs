import * as defaultFS from "node:fs/promises";
import { spawn as defaultSpawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import {
  APPROVED_CREDENTIALS_FILE,
  PROJECT_REF,
  PROJECT_ORIGIN,
  loadApprovedCredentials,
  validateCredentials,
} from "./verify-production-readonly.mjs";

import {
  CLIENT_FILE, TOKEN_FILE, MAX_FILE_BYTES, parseInstalledClientJson,
} from "./authorize-gmail-local.mjs";
import { parseRefreshTokenDocument } from "./send-gmail-self-test.mjs";

export const PUBLIC_CONFIG_FILE = String.raw`E:\ZadLoop\TravelWithAbdalla-prod-public.json`;
export const STAGE_ROOT = String.raw`E:\ZadLoop\TravelWithAbdalla-prod-stage`;
export const WORKER_NAME = "travel-with-abdallah";
export const PRODUCTION_ORIGIN = "https://travel-with-abdallah.travelwithabdalla.workers.dev";
export const OWNER_MARKER = ".twa-prod-stage-owner.json";
export const TEST_REF = "yeoldqraolbecekrxvfs";
const TEST_WORKER = "travel-with-abdallah-test";
const WORKSPACE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_NAME = "wrangler.jsonc";
const EXCLUDED = new Set(["node_modules", ".next", ".cloudflare-build", ".open-next", ".wrangler", "artifacts", ".git"]);
const PRESERVED = new Set(["node_modules", ".cloudflare-build", ".wrangler"]);
// Same private-name style as verify-launch-readiness.mjs, with additional common secrets.
const PRIVATE_NAME = /(?:SERVICE_ROLE|BOOKING_VIEW_SECRET|TURNSTILE_SECRET|RESEND_API_KEY|ADMIN_DEMO_SECRET|PRIVATE_KEY|PASSWORD|API_TOKEN|ACCOUNT_ID|CLIENT_SECRET|ACCESS_TOKEN|REFRESH_TOKEN|SMTP|GMAIL|SECRET|CLIENT_ID)/i;
const privateName = (name) => name !== "GMAIL_SENDER_EMAIL" && PRIVATE_NAME.test(name);
const MAX_PUBLIC_CONFIG_BYTES = 16 * 1024;
const PUBLIC_PATTERNS = Object.freeze({
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: /^0x[A-Za-z0-9_-]{10,100}$/,
  EMAIL_PROVIDER: /^(?:gmail|resend)$/,
  GMAIL_SENDER_EMAIL: /^[a-z0-9](?:[a-z0-9.]{0,62}[a-z0-9])?@gmail\.com$/,
});
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f-\u009f]/u;
const OS_VARIABLES = new Set([
  "PATH", "SYSTEMROOT", "WINDIR", "COMSPEC", "TEMP", "TMP", "USERPROFILE", "APPDATA",
  "LOCALAPPDATA", "HOMEDRIVE", "HOMEPATH", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE", "OS", "PATHEXT",
]);
const OWNER = Object.freeze({ version: 1, stage: STAGE_ROOT, worker: WORKER_NAME });

export class ProdStageError extends Error {
  constructor(code) {
    super(code);
    this.name = "ProdStageError";
    this.code = code;
  }
}
function fail(code) { throw new ProdStageError(code); }

export function parseArguments(argv) {
  const modeFlags = ["--sync", "--build", "--push-secrets", "--push-gmail-secrets", "--push-turnstile-secret"];
  const allowed = new Set([...modeFlags, "--enable-workers-dev"]);
  const flags = new Set();
  for (const flag of argv) {
    if (!allowed.has(flag) || flags.has(flag)) fail("INVALID_ARGUMENTS");
    flags.add(flag);
  }
  const modes = modeFlags.filter((flag) => flags.has(flag));
  if (modes.length > 1 || (flags.has("--enable-workers-dev") && !flags.has("--sync"))) fail("INVALID_ARGUMENTS");
  return { mode: modes[0]?.slice(2) ?? "offline", enableWorkersDev: flags.has("--enable-workers-dev") };
}

export function offlinePlan() {
  const tool = "node scripts/prepare-prod-stage.mjs";
  return {
    mode: "offline", stage: STAGE_ROOT, worker: WORKER_NAME, productionOrigin: PRODUCTION_ORIGIN,
    credentialsFile: APPROVED_CREDENTIALS_FILE, projectRef: PROJECT_REF, projectOrigin: PROJECT_ORIGIN,
    optionalPublicConfigFile: PUBLIC_CONFIG_FILE, gmailClientFile: CLIENT_FILE, gmailTokenFile: TOKEN_FILE,
    workersDevDefault: false, previewUrls: false, liveStepsExecuted: false,
    orderedLiveSteps: [
      { cwd: WORKSPACE_ROOT, command: `${tool} --sync` },
      { cwd: WORKSPACE_ROOT, command: `${tool} --build` },
      { cwd: STAGE_ROOT, command: "npx wrangler deploy --dry-run --config wrangler.jsonc" },
      { cwd: STAGE_ROOT, command: "npx wrangler deploy --config wrangler.jsonc", workersDev: false },
      { cwd: WORKSPACE_ROOT, command: `${tool} --push-secrets` },
      { ownerAction: "Create the free Turnstile widget for the production hostname; save only its public site key in the optional public JSON; every config change requires sync, build and redeploy" },
      { cwd: WORKSPACE_ROOT, command: `${tool} --sync` },
      { cwd: WORKSPACE_ROOT, command: `${tool} --build` },
      { cwd: STAGE_ROOT, command: "npx wrangler deploy --config wrangler.jsonc", workersDev: false },
      { cwd: WORKSPACE_ROOT, command: `${tool} --push-turnstile-secret`, stdin: "operator terminal only" },
      { ownerAction: "Set EMAIL_PROVIDER=gmail and GMAIL_SENDER_EMAIL in public JSON; sync, build and redeploy; put the Google OAuth app in Production, move the existing token file away, then create a fresh token with node scripts/authorize-gmail-local.mjs --authorize" },
      { cwd: WORKSPACE_ROOT, command: `${tool} --push-gmail-secrets` },
      { ownerAction: "Confirm Cloudflare Access protects this worker's workers.dev route before continuing" },
      { cwd: WORKSPACE_ROOT, command: `${tool} --sync --enable-workers-dev` },
      { cwd: WORKSPACE_ROOT, command: `${tool} --build` },
      { cwd: STAGE_ROOT, command: "npx wrangler deploy --dry-run --config wrangler.jsonc" },
      { cwd: STAGE_ROOT, command: "npx wrangler deploy --config wrangler.jsonc" },
      { ownerAction: "Verify anonymous /, /en, /admin/login return 302 to *.cloudflareaccess.com" },
      { ownerAction: "Set PROD Auth Site URL and /admin/** redirect; public launch requires separate owner approval" },
    ],
  };
}

function windowsComparable(value) { return path.win32.normalize(value).replace(/[\\/]+$/, "").toLowerCase(); }
export function validateStagePath(value) {
  if (typeof value !== "string" || value.trim() !== value
      || value.replaceAll("/", "\\").split("\\").some((part) => part === "." || part === "..")
      || windowsComparable(value) !== windowsComparable(STAGE_ROOT)) fail("STAGE_PATH_REJECTED");
  return STAGE_ROOT;
}

function dependencies(options) {
  return {
    fs: options.fs ?? defaultFS,
    spawn: options.spawn ?? defaultSpawn,
    stdin: options.stdin ?? process.stdin,
    credentialLoader: options.credentialLoader ?? loadApprovedCredentials,
    random: options.random ?? randomBytes,
    now: options.now ?? Date.now,
    environment: options.environment ?? process.env,
    workspaceRoot: options.workspaceRoot ?? WORKSPACE_ROOT,
    platform: options.platform ?? process.platform,
    report: options.report ?? (() => {}),
  };
}
async function maybeStat(fs, file) {
  try { return await fs.lstat(file); }
  catch (error) { if (error?.code === "ENOENT") return null; throw error; }
}
function safeEntry(stat) {
  if (stat.isSymbolicLink() || (!stat.isFile() && !stat.isDirectory())) fail("UNSAFE_FILESYSTEM_ENTRY");
}
function stagePath(relative = "") {
  if (relative && (path.win32.isAbsolute(relative) || relative.split(/[\\/]/).some((part) => part === ".." || part === "."))) {
    fail("STAGE_PATH_REJECTED");
  }
  return path.win32.join(STAGE_ROOT, relative);
}

// Check ancestors as well: a junction in E:\ZadLoop must not redirect the fixed root.
async function verifyStageRoot(fs, allowMissing = false) {
  validateStagePath(STAGE_ROOT);
  const ancestors = [];
  for (let parent = path.win32.dirname(STAGE_ROOT); ; parent = path.win32.dirname(parent)) {
    ancestors.unshift(parent);
    if (parent === path.win32.dirname(parent)) break;
  }
  for (const ancestor of ancestors) {
    const stat = await fs.lstat(ancestor);
    if (stat.isSymbolicLink() || !stat.isDirectory()) fail("STAGE_ANCESTOR_UNSAFE");
    if (windowsComparable(await fs.realpath(ancestor)) !== windowsComparable(ancestor)) fail("STAGE_REALPATH_MISMATCH");
  }
  const stat = await maybeStat(fs, STAGE_ROOT);
  if (!stat) {
    if (allowMissing) return false;
    fail("STAGE_MISSING");
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) fail("STAGE_ROOT_UNSAFE");
  if (windowsComparable(await fs.realpath(STAGE_ROOT)) !== windowsComparable(STAGE_ROOT)) fail("STAGE_REALPATH_MISMATCH");
  return true;
}
async function readRegular(fs, file) {
  const stat = await fs.lstat(file);
  if (stat.isSymbolicLink() || !stat.isFile()) fail("UNSAFE_FILESYSTEM_ENTRY");
  return fs.readFile(file);
}
async function verifyOwner(fs) {
  await verifyStageRoot(fs);
  const stat = await maybeStat(fs, stagePath(OWNER_MARKER));
  if (!stat) fail("STAGE_OWNER_MISSING");
  let owner;
  try { owner = JSON.parse((await readRegular(fs, stagePath(OWNER_MARKER))).toString("utf8")); }
  catch (error) { if (error instanceof ProdStageError) throw error; fail("STAGE_OWNER_INVALID"); }
  if (!isDeepStrictEqual(owner, OWNER)) fail("STAGE_OWNER_INVALID");
}
async function credentialsFor(context) {
  try {
    const raw = await context.credentialLoader(context.fs, context.now());
    return validateCredentials(raw, context.now());
  } catch { fail("CREDENTIALS_INVALID"); }
}

// New external inputs are bounded, checked against the opened file identity, and never written.
async function readExternalText(fs, file, maxBytes, code) {
  try {
    // NTFS file IDs can exceed Number.MAX_SAFE_INTEGER; compare exact bigint identities.
    const before = await fs.lstat(file, { bigint: true });
    if (before.isSymbolicLink() || !before.isFile()
        || typeof before.size !== "bigint" || before.size < 1n || before.size > BigInt(maxBytes)) fail(code);
    const sameFile = (stat) => !stat.isSymbolicLink() && stat.isFile()
      && typeof stat.dev === "bigint" && typeof stat.ino === "bigint"
      && stat.dev === before.dev && stat.ino === before.ino && stat.size === before.size;
    const handle = await fs.open(file, "r");
    let bytes;
    try {
      if (!sameFile(await handle.stat({ bigint: true }))) fail(code);
      // One sentinel byte detects growth without ever allocating/reading an unbounded file.
      const buffer = Buffer.alloc(Number(before.size) + 1);
      let total = 0;
      while (total < buffer.length) {
        const { bytesRead } = await handle.read(buffer, total, buffer.length - total, total);
        if (bytesRead === 0) break;
        total += bytesRead;
      }
      bytes = buffer.subarray(0, total);
      if (!sameFile(await handle.stat({ bigint: true })) || !sameFile(await fs.lstat(file, { bigint: true }))) fail(code);
    } finally { await handle.close(); }
    if (BigInt(bytes.length) !== before.size || bytes.length > maxBytes) fail(code);
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch { fail(code); }
}
export function validatePublicConfig(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(config))) fail("PUBLIC_CONFIG_INVALID");
  for (const [name, value] of Object.entries(config)) {
    if (!Object.hasOwn(PUBLIC_PATTERNS, name) || privateName(name)
        || typeof value !== "string" || CONTROL_CHARACTER.test(value)
        || !PUBLIC_PATTERNS[name].test(value)
        || (name === "GMAIL_SENDER_EMAIL" && value.includes(".."))) fail("PUBLIC_CONFIG_INVALID");
  }
  return config;
}
async function loadPublicConfig(context) {
  try {
    if (!await maybeStat(context.fs, PUBLIC_CONFIG_FILE)) return {};
    return validatePublicConfig(JSON.parse(await readExternalText(
      context.fs, PUBLIC_CONFIG_FILE, MAX_PUBLIC_CONFIG_BYTES, "PUBLIC_CONFIG_INVALID",
    )));
  } catch { fail("PUBLIC_CONFIG_INVALID"); }
}

export function createStageConfig(validated, enableWorkersDev = false, publicConfig = {}) {
  if (typeof enableWorkersDev !== "boolean") fail("CONFIG_INVALID");
  validatePublicConfig(publicConfig);
  return {
    name: WORKER_NAME,
    main: ".cloudflare-build/.open-next/worker.js",
    compatibility_date: "2026-10-30",
    compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"],
    workers_dev: enableWorkersDev,
    preview_urls: false,
    assets: { directory: ".cloudflare-build/.open-next/assets", binding: "ASSETS" },
    images: { binding: "IMAGES" },
    vars: {
      NEXT_PUBLIC_SITE_URL: PRODUCTION_ORIGIN,
      NEXT_PUBLIC_SUPABASE_URL: validated.origin,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: validated.anonKey,
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
      TURNSTILE_BYPASS_FOR_LOCAL_TESTING: "",
      EMAIL_FROM: "",
      VERCEL_ENV: "production",
      ...publicConfig,
    },
  };
}
export function validateStageConfig(config, validated, publicConfig = {}) {
  if (!config?.vars || Object.keys(config.vars).some(privateName)) fail("CONFIG_PRIVATE_VARS");
  const text = JSON.stringify(config);
  if (text.includes(TEST_REF) || text.includes(TEST_WORKER)) fail("CONFIG_TEST_REFERENCE");
  if (text.includes(validated.serviceKey)) fail("CONFIG_SECRET_FOUND");
  if (!isDeepStrictEqual(config, createStageConfig(validated, config.workers_dev, publicConfig))) fail("CONFIG_INVALID");
  return config;
}
async function loadStageConfig(context, validated, publicConfig) {
  const file = stagePath(CONFIG_NAME);
  if (!await maybeStat(context.fs, file)) fail("CONFIG_MISSING");
  let config;
  try { config = JSON.parse((await readRegular(context.fs, file)).toString("utf8")); }
  catch (error) { if (error instanceof ProdStageError) throw error; fail("CONFIG_INVALID"); }
  return validateStageConfig(config, validated, publicConfig);
}
function envName(name) { return /^(?:\.env|\.dev\.vars)/i.test(name); }
function excluded(name, relative) {
  return EXCLUDED.has(name.toLowerCase()) || envName(name)
    || (relative === "" && [CONFIG_NAME, OWNER_MARKER].includes(name.toLowerCase()));
}

async function sourceInventory(context) {
  const entries = new Map();
  const sourceRoot = path.resolve(context.workspaceRoot);
  for (let ancestor = sourceRoot; ; ancestor = path.dirname(ancestor)) {
    const stat = await context.fs.lstat(ancestor);
    if (stat.isSymbolicLink() || !stat.isDirectory()) fail("SOURCE_ROOT_UNSAFE");
    const actual = await context.fs.realpath(ancestor);
    const comparable = (value) => process.platform === "win32" ? windowsComparable(value) : path.normalize(value);
    if (comparable(actual) !== comparable(ancestor)) fail("SOURCE_REALPATH_MISMATCH");
    if (ancestor === path.dirname(ancestor)) break;
  }
  async function visit(directory, relative) {
    for (const name of await context.fs.readdir(directory)) {
      if (excluded(name, relative)) continue; // Do not even inspect excluded junctions.
      const file = path.join(directory, name);
      const rel = relative ? `${relative}/${name}` : name;
      const stat = await context.fs.lstat(file);
      safeEntry(stat);
      entries.set(rel, { directory: stat.isDirectory(), file });
      if (stat.isDirectory()) await visit(file, rel);
    }
  }
  await visit(context.workspaceRoot, "");
  return entries;
}
async function stageInventory(context, preserve = true) {
  const entries = new Map();
  async function visit(relative) {
    for (const name of await context.fs.readdir(stagePath(relative))) {
      const rel = relative ? `${relative}/${name}` : name;
      if (!relative && name === OWNER_MARKER) continue;
      if (preserve && PRESERVED.has(name.toLowerCase())) {
        const stat = await context.fs.lstat(stagePath(rel));
        if (stat.isSymbolicLink() || !stat.isDirectory()) fail("UNSAFE_FILESYSTEM_ENTRY");
        continue;
      }
      const stat = await context.fs.lstat(stagePath(rel));
      safeEntry(stat);
      entries.set(rel, { directory: stat.isDirectory() });
      if (stat.isDirectory()) await visit(rel);
    }
  }
  await visit("");
  return entries;
}
async function assertDestination(fs, relative) {
  await verifyStageRoot(fs);
  let parent = path.win32.dirname(relative);
  while (parent !== ".") {
    const stat = await fs.lstat(stagePath(parent));
    if (stat.isSymbolicLink() || !stat.isDirectory()) fail("UNSAFE_FILESYSTEM_ENTRY");
    parent = path.win32.dirname(parent);
  }
  const stat = await maybeStat(fs, stagePath(relative));
  if (stat) safeEntry(stat);
}
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function writeChanged(context, relative, bytes, counts) {
  await assertDestination(context.fs, relative);
  const previous = await maybeStat(context.fs, stagePath(relative));
  if (previous && !previous.isFile()) fail("STAGE_TYPE_CONFLICT");
  if (previous && digest(await readRegular(context.fs, stagePath(relative))) === digest(bytes)) {
    counts.unchanged += 1;
    return;
  }
  await context.fs.writeFile(stagePath(relative), bytes);
  counts[previous ? "updated" : "copied"] += 1;
}

export async function verifyNoEnvFiles(fs) {
  let files = 0;
  async function visit(relative) {
    for (const name of await fs.readdir(stagePath(relative))) {
      // Installed dependency fixtures are not bundled application credentials.
      if (name.toLowerCase() === "node_modules") continue;
      if (envName(name)) fail("STAGE_ENV_FILE_FOUND");
      const rel = relative ? `${relative}/${name}` : name;
      const stat = await fs.lstat(stagePath(rel));
      safeEntry(stat);
      if (stat.isDirectory()) await visit(rel);
      else files += 1;
    }
  }
  await verifyStageRoot(fs);
  await visit("");
  return files;
}

export async function syncStage(options = {}) {
  const context = dependencies(options);
  const exists = await verifyStageRoot(context.fs, true);
  if (exists) await verifyOwner(context.fs);
  const source = await sourceInventory(context);
  const existing = exists ? await stageInventory(context) : new Map();
  const validated = await credentialsFor(context);
  const publicConfig = await loadPublicConfig(context);
  const config = validateStageConfig(createStageConfig(validated, options.enableWorkersDev ?? false, publicConfig), validated, publicConfig);
  if (!exists) {
    await context.fs.mkdir(STAGE_ROOT); // Exclusive creation; never adopt an existing directory.
    await verifyStageRoot(context.fs);
    await context.fs.writeFile(stagePath(OWNER_MARKER), `${JSON.stringify(OWNER)}\n`, { flag: "wx" });
  }
  const counts = { copied: 0, updated: 0, removed: 0, unchanged: 0 };
  // Remove only individually inspected entries, deepest first; never recursive rm.
  const ordered = [...existing].sort(([a], [b]) => b.split("/").length - a.split("/").length);
  for (const [relative, entry] of ordered) {
    if (relative === CONFIG_NAME) continue;
    const target = source.get(relative);
    if (target && target.directory === entry.directory) continue;
    await assertDestination(context.fs, relative);
    if (entry.directory) {
      // A protected subtree must survive even when its parent disappeared from source.
      if ((await context.fs.readdir(stagePath(relative))).length === 0) await context.fs.rmdir(stagePath(relative));
      else if (target && !target.directory) fail("STAGE_TYPE_CONFLICT");
    } else {
      await context.fs.unlink(stagePath(relative));
      counts.removed += 1;
    }
  }
  for (const [relative, entry] of source) {
    if (entry.directory) {
      await assertDestination(context.fs, relative);
      if (!await maybeStat(context.fs, stagePath(relative))) await context.fs.mkdir(stagePath(relative));
    } else {
      await writeChanged(context, relative, await readRegular(context.fs, entry.file), counts);
    }
  }
  await writeChanged(context, CONFIG_NAME, Buffer.from(`${JSON.stringify(config, null, 2)}\n`), counts);
  await verifyNoEnvFiles(context.fs);
  await loadStageConfig(context, validated, publicConfig);
  return counts;
}

export function constructEnvironment(environment, vars = {}) {
  const clean = {};
  for (const [name, value] of Object.entries(environment)) {
    if (OS_VARIABLES.has(name.toUpperCase()) && typeof value === "string") clean[name] = value;
  }
  for (const [name, value] of Object.entries(vars)) {
    if (privateName(name) || typeof value !== "string") fail("CONFIG_PRIVATE_VARS");
    clean[name] = value;
  }
  return { ...clean, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" };
}

// Commands/arguments are fixed by the caller below; no shell-interpolated user input.
export async function runChild(command, args, { spawn, platform, environment, input, inheritStdin = false }) {
  if (inheritStdin && input !== undefined) fail("PROCESS_STDIN_INVALID");
  const windows = platform === "win32";
  const executable = windows ? "cmd.exe" : command;
  const commandArgs = windows ? ["/d", "/s", "/c", `${command} ${args.join(" ")}`] : args;
  return new Promise((resolve, reject) => {
    const child = spawn(executable, commandArgs, {
      cwd: STAGE_ROOT, env: environment, shell: false, windowsHide: true,
      // Never forward child output: npm/wrangler errors may echo sensitive values.
      stdio: [inheritStdin ? "inherit" : input === undefined ? "ignore" : "pipe", "ignore", "ignore"],
    });
    child.once("error", () => reject(new ProdStageError("PROCESS_START_FAILED")));
    child.once("close", (code) => {
      if (!Number.isInteger(code) || code < 0) reject(new ProdStageError("PROCESS_INTERRUPTED"));
      else resolve(code);
    });
    if (input !== undefined) {
      child.stdin.on("error", () => reject(new ProdStageError("PROCESS_STDIN_FAILED")));
      child.stdin.end(`${input}\n`);
    }
  });
}
async function execute(context, command, args, environment, input, inheritStdin = false) {
  try { return await runChild(command, args, { ...context, environment, input, inheritStdin }); }
  catch (error) { if (error instanceof ProdStageError) throw error; fail("PROCESS_START_FAILED"); }
}

export async function scanBuild(fs, serviceKey) {
  const root = stagePath(".cloudflare-build");
  const rootStat = await fs.lstat(root);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) fail("BUILD_DIRECTORY_UNSAFE");
  const needles = [Buffer.from(serviceKey), Buffer.from(TEST_REF)];
  if (!serviceKey) fail("CREDENTIALS_INVALID");
  let files = 0;
  let unsafe = false;
  async function visit(directory) {
    for (const name of await fs.readdir(directory)) {
      const file = path.win32.join(directory, name);
      const stat = await fs.lstat(file);
      safeEntry(stat);
      if (stat.isDirectory()) await visit(file);
      else {
        // Buffer search covers binary assets, maps and manifests, not just JS/text.
        const bytes = await readRegular(fs, file);
        if (needles.some((needle) => bytes.includes(needle))) unsafe = true;
        files += 1;
      }
    }
  }
  await visit(root);
  return { files, passed: !unsafe };
}

export async function buildStage(options = {}) {
  const context = dependencies(options);
  await verifyOwner(context.fs);
  const validated = await credentialsFor(context);
  const config = await loadStageConfig(context, validated, await loadPublicConfig(context));
  await stageInventory(context); // Reject non-protected links before npm/build can follow them.
  await verifyNoEnvFiles(context.fs);
  const environment = constructEnvironment(context.environment, config.vars);
  if (!await maybeStat(context.fs, stagePath("node_modules"))) {
    // NODE_ENV=production otherwise omits devDependencies, including the build tools.
    const code = await execute(context, "npm", ["ci", "--include=dev"], constructEnvironment(context.environment));
    if (code !== 0) fail("NPM_CI_FAILED");
  }
  const code = await execute(context, "npm", ["run", "build:cloudflare"], environment);
  if (code !== 0) fail("BUILD_PROCESS_FAILED");
  await verifyOwner(context.fs);
  await verifyNoEnvFiles(context.fs);
  const result = await scanBuild(context.fs, validated.serviceKey);
  context.report(result);
  if (!result.passed) fail("BUILD_SCAN_FAILED");
  return result;
}

export async function pushSecrets(options = {}) {
  const context = dependencies(options);
  await verifyOwner(context.fs);
  await stageInventory(context);
  await verifyNoEnvFiles(context.fs);
  const validated = await credentialsFor(context);
  await loadStageConfig(context, validated, await loadPublicConfig(context));
  const bytes = context.random(32);
  if (!Buffer.isBuffer(bytes) || bytes.length !== 32) fail("RANDOM_BYTES_INVALID");
  const secrets = [
    ["SUPABASE_SERVICE_ROLE_KEY", validated.serviceKey],
    ["BOOKING_VIEW_SECRET", bytes.toString("hex")],
  ];
  return pushNamedSecrets(context, secrets);
}
async function pushNamedSecrets(context, secrets) {
  const results = [];
  for (const [name, value] of secrets) {
    await verifyOwner(context.fs);
    const exitCode = await execute(context, "npx", ["wrangler", "secret", "put", name, "--name", WORKER_NAME],
      constructEnvironment(context.environment), value);
    const result = { name, exitCode };
    results.push(result);
    context.report(result);
    if (exitCode !== 0) fail("SECRET_PUSH_FAILED");
  }
  return results;
}

async function secretPreflight(context) {
  await verifyOwner(context.fs);
  await stageInventory(context);
  await verifyNoEnvFiles(context.fs);
  const validated = await credentialsFor(context);
  const publicConfig = await loadPublicConfig(context);
  await loadStageConfig(context, validated, publicConfig);
  return publicConfig;
}
export async function pushGmailSecrets(options = {}) {
  const context = dependencies(options);
  const publicConfig = await secretPreflight(context);
  if (publicConfig.EMAIL_PROVIDER !== "gmail" || !publicConfig.GMAIL_SENDER_EMAIL) fail("GMAIL_PUBLIC_CONFIG_REQUIRED");
  let client;
  let token;
  try {
    client = parseInstalledClientJson(await readExternalText(context.fs, CLIENT_FILE, MAX_FILE_BYTES, "GMAIL_CLIENT_INVALID"));
  } catch { fail("GMAIL_CLIENT_INVALID"); }
  try {
    token = parseRefreshTokenDocument(await readExternalText(context.fs, TOKEN_FILE, MAX_FILE_BYTES, "GMAIL_TOKEN_INVALID"), client.clientId, context.now());
  } catch { fail("GMAIL_TOKEN_INVALID"); }
  return pushNamedSecrets(context, [
    ["GMAIL_CLIENT_ID", client.clientId],
    ["GMAIL_CLIENT_SECRET", client.clientSecret],
    ["GMAIL_REFRESH_TOKEN", token.refreshToken],
  ]);
}
export async function pushTurnstileSecret(options = {}) {
  const context = dependencies(options);
  const publicConfig = await secretPreflight(context);
  if (!publicConfig.NEXT_PUBLIC_TURNSTILE_SITE_KEY) fail("TURNSTILE_SITE_KEY_REQUIRED");
  if (context.stdin.isTTY !== true) fail("INTERACTIVE_TTY_REQUIRED");
  await verifyOwner(context.fs);
  const exitCode = await execute(context, "npx", ["wrangler", "secret", "put", "TURNSTILE_SECRET_KEY", "--name", WORKER_NAME],
    constructEnvironment(context.environment), undefined, true);
  const result = { exitCode };
  context.report(result);
  if (exitCode !== 0) fail("SECRET_PUSH_FAILED");
  return result;
}

export async function runCli(argv, options = {}) {
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  try {
    const { mode, enableWorkersDev } = parseArguments(argv); // Always before any I/O/dependency call.
    if (mode === "offline") stdout.write(`${JSON.stringify(offlinePlan(), null, 2)}\n`);
    else if (mode === "sync") stdout.write(`${JSON.stringify(await syncStage({ ...options, enableWorkersDev }))}\n`);
    else {
      const context = { ...options, report: (result) => stdout.write(`${JSON.stringify(result)}\n`) };
      if (mode === "build") await buildStage(context);
      else if (mode === "push-gmail-secrets") await pushGmailSecrets(context);
      else if (mode === "push-turnstile-secret") await pushTurnstileSecret(context);
      else await pushSecrets(context);
    }
    return 0;
  } catch (error) {
    const errorCode = error instanceof ProdStageError ? error.code : "FILESYSTEM_OPERATION_FAILED";
    stderr.write(`${JSON.stringify({ errorCode })}\n`);
    return 1;
  }
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) process.exitCode = await runCli(process.argv.slice(2));
