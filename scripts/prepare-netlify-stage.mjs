import * as defaultFS from "node:fs/promises";
import { spawn as defaultSpawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { constructEnvironment } from "./prepare-prod-stage.mjs";
import {
  APPROVED_CREDENTIALS_FILE, PROJECT_ORIGIN, PROJECT_REF,
  loadApprovedCredentials, validateCredentials,
} from "./verify-production-readonly.mjs";

export const STAGE_ROOT = String.raw`E:\ZadLoop\TravelWithAbdalla-netlify-stage`;
export const PUBLIC_CONFIG_FILE = String.raw`E:\ZadLoop\TravelWithAbdalla-netlify-public.json`;
export const NETLIFY_CLI_VERSION = "27.19.0";
export const OWNER_MARKER = ".twa-netlify-stage-owner.json";
export const BUILD_STAMP = ".twa-netlify-build-success.json";
export const TEST_REF = "yeoldqraolbecekrxvfs";
export const GENERATED_TOML = '[build]\ncommand = "npm run build"\npublish = ".next"\n\n[build.environment]\nNEXT_TELEMETRY_DISABLED = "1"\n';
const WORKSPACE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OWNER = Object.freeze({ version: 1, stage: STAGE_ROOT, target: "netlify" });
const CONFIG_NAME = "netlify.toml";
const EXCLUDED = new Set(["node_modules", ".next", ".cloudflare-build", ".open-next", ".wrangler", ".netlify", "artifacts", ".git"]);
const GENERATED = new Set([CONFIG_NAME, OWNER_MARKER, BUILD_STAMP, ".twa-prod-stage-owner.json"]);
const STATIC_PUBLISH_DIRECTORY = ".netlify/static";
const PUBLIC_ENV_KEYS = new Set([
  "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
]);
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/u;
const PUBLIC_PATTERNS = Object.freeze({
  NETLIFY_SITE_ID: /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/,
  NETLIFY_SITE_URL: /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.netlify\.app$/,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: /^0x[A-Za-z0-9_-]{10,100}$/,
});
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const comparable = (value) => path.win32.normalize(value).replace(/[\\/]+$/, "").toLowerCase();
const envName = (name) => /^(?:\.env|\.dev\.vars)/i.test(name);

export class NetlifyStageError extends Error {
  constructor(code) { super(code); this.name = "NetlifyStageError"; this.code = code; }
}
function fail(code) { throw new NetlifyStageError(code); }

export function parseArguments(argv) {
  const modes = ["--sync", "--build", "--deploy", "--push-public-env", "--print-booking-secret"];
  const allowed = new Set([...modes, "--prod"]);
  const flags = new Set();
  for (const flag of argv) {
    if (!allowed.has(flag) || flags.has(flag)) fail("INVALID_ARGUMENTS");
    flags.add(flag);
  }
  const selected = modes.filter((flag) => flags.has(flag));
  if (selected.length > 1 || (flags.has("--prod") && !flags.has("--deploy"))) fail("INVALID_ARGUMENTS");
  return { mode: selected[0]?.slice(2) ?? "offline", production: flags.has("--prod") };
}
export function offlinePlan() {
  const tool = "node scripts/prepare-netlify-stage.mjs";
  return {
    mode: "offline", stage: STAGE_ROOT, publicConfigFile: PUBLIC_CONFIG_FILE,
    credentialsFile: APPROVED_CREDENTIALS_FILE, projectOrigin: PROJECT_ORIGIN, projectRef: PROJECT_REF,
    netlifyCliVersion: NETLIFY_CLI_VERSION, ownerMarker: OWNER_MARKER,
    productionDefault: false, liveStepsExecuted: false,
    orderedLiveSteps: [
      { ownerAction: "Create a free private Netlify project; authenticate CLI and record its public ID and URL; initialize the owned stage with --sync if absent" },
      { ownerAction: "Set runtime secrets in the Netlify UI only; configure Turnstile hostnames and Supabase Auth redirects" },
      { command: `${tool} --push-public-env` },
      { command: `${tool} --sync` },
      { command: `${tool} --build` },
      { command: `${tool} --deploy`, production: false },
      { ownerAction: "Test the draft URL; obtain explicit owner approval before spending production credits" },
      { command: `${tool} --deploy --prod`, production: true, productionDeployCredits: 15 },
    ],
  };
}
export function validateStagePath(value) {
  if (typeof value !== "string" || value.trim() !== value
      || value.replaceAll("/", "\\").split("\\").some((part) => part === "." || part === "..")
      || comparable(value) !== comparable(STAGE_ROOT)) fail("STAGE_PATH_REJECTED");
  return STAGE_ROOT;
}
function stagePath(relative = "") {
  if (relative && (path.win32.isAbsolute(relative) || relative.split(/[\\/]/).some((part) => part === "." || part === ".."))) fail("STAGE_PATH_REJECTED");
  return path.win32.join(STAGE_ROOT, relative);
}
function dependencies(options) {
  return {
    fs: options.fs ?? defaultFS, spawn: options.spawn ?? defaultSpawn,
    credentialLoader: options.credentialLoader ?? loadApprovedCredentials,
    now: options.now ?? Date.now, random: options.random ?? randomBytes,
    environment: options.environment ?? process.env, platform: options.platform ?? process.platform,
    workspaceRoot: options.workspaceRoot ?? WORKSPACE_ROOT, report: options.report ?? (() => {}),
  };
}
async function maybeStat(fs, file) {
  try { return await fs.lstat(file); }
  catch (error) { if (error?.code === "ENOENT") return null; throw error; }
}
function safeEntry(stat) {
  if (stat.isSymbolicLink() || (!stat.isFile() && !stat.isDirectory())) fail("UNSAFE_FILESYSTEM_ENTRY");
}
async function verifyExternalParents(fs) {
  for (const ancestor of ["E:\\", "E:\\ZadLoop"]) {
    const stat = await fs.lstat(ancestor);
    if (stat.isSymbolicLink() || !stat.isDirectory()) fail("STAGE_ANCESTOR_UNSAFE");
    if (comparable(await fs.realpath(ancestor)) !== comparable(ancestor)) fail("STAGE_REALPATH_MISMATCH");
  }
}
async function verifyStageRoot(fs, allowMissing = false) {
  validateStagePath(STAGE_ROOT);
  await verifyExternalParents(fs);
  const stat = await maybeStat(fs, STAGE_ROOT);
  if (!stat) {
    if (allowMissing) return false;
    fail("STAGE_MISSING");
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) fail("STAGE_ROOT_UNSAFE");
  if (comparable(await fs.realpath(STAGE_ROOT)) !== comparable(STAGE_ROOT)) fail("STAGE_REALPATH_MISMATCH");
  return true;
}
async function readRegular(fs, file) {
  const stat = await fs.lstat(file);
  if (stat.isSymbolicLink() || !stat.isFile()) fail("UNSAFE_FILESYSTEM_ENTRY");
  return fs.readFile(file);
}
async function verifyOwner(fs) {
  await verifyStageRoot(fs);
  if (!await maybeStat(fs, stagePath(OWNER_MARKER))) fail("STAGE_OWNER_MISSING");
  let owner;
  try { owner = JSON.parse((await readRegular(fs, stagePath(OWNER_MARKER))).toString("utf8")); }
  catch (error) { if (error instanceof NetlifyStageError) throw error; fail("STAGE_OWNER_INVALID"); }
  if (!isDeepStrictEqual(owner, OWNER)) fail("STAGE_OWNER_INVALID");
}

export function validatePublicConfig(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(config))) fail("PUBLIC_CONFIG_INVALID");
  for (const [name, value] of Object.entries(config)) {
    if (!Object.hasOwn(PUBLIC_PATTERNS, name) || typeof value !== "string" || CONTROL.test(value)
        || !PUBLIC_PATTERNS[name].test(value)) fail("PUBLIC_CONFIG_INVALID");
  }
  if (!Object.hasOwn(config, "NETLIFY_SITE_ID") || !Object.hasOwn(config, "NETLIFY_SITE_URL")) fail("PUBLIC_CONFIG_INVALID");
  return config;
}
// Mirror the reviewed bounded, identity-checked external reader. Never read an unbounded input.
async function loadPublicConfig(context) {
  const fs = context.fs;
  try {
    await verifyExternalParents(fs);
    const before = await fs.lstat(PUBLIC_CONFIG_FILE, { bigint: true });
    if (before.isSymbolicLink() || !before.isFile() || typeof before.size !== "bigint"
        || before.size < 1n || before.size > 16384n) fail("PUBLIC_CONFIG_INVALID");
    const same = (stat) => stat.isFile() && !stat.isSymbolicLink()
      && typeof stat.dev === "bigint" && typeof stat.ino === "bigint"
      && stat.dev === before.dev && stat.ino === before.ino && stat.size === before.size;
    const handle = await fs.open(PUBLIC_CONFIG_FILE, "r");
    let bytes;
    try {
      if (!same(await handle.stat({ bigint: true }))) fail("PUBLIC_CONFIG_INVALID");
      const buffer = Buffer.alloc(Number(before.size) + 1);
      let total = 0;
      while (total < buffer.length) {
        const { bytesRead } = await handle.read(buffer, total, buffer.length - total, total);
        if (!bytesRead) break;
        total += bytesRead;
      }
      bytes = buffer.subarray(0, total);
      if (!same(await handle.stat({ bigint: true })) || !same(await fs.lstat(PUBLIC_CONFIG_FILE, { bigint: true }))
          || BigInt(bytes.length) !== before.size) fail("PUBLIC_CONFIG_INVALID");
    } finally { await handle.close(); }
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    const parsed = validatePublicConfig(JSON.parse(text));
    // With flat, allowlisted string values, counting key tokens also rejects duplicate JSON keys.
    const keys = [...text.matchAll(/"(?:[^"\\]|\\.)*"\s*:/g)].map(([token]) => JSON.parse(token.slice(0, token.lastIndexOf(":")).trim()));
    if (new Set(keys).size !== keys.length || keys.length !== Object.keys(parsed).length) fail("PUBLIC_CONFIG_INVALID");
    return parsed;
  } catch { fail("PUBLIC_CONFIG_INVALID"); }
}
const publicHash = (config) => digest(JSON.stringify(Object.keys(config).sort().map((key) => [key, config[key]])));
function excluded(name, relative) {
  return EXCLUDED.has(name.toLowerCase()) || envName(name)
    || (!relative && (name.toLowerCase() === "wrangler.jsonc" || GENERATED.has(name.toLowerCase())));
}
async function sourceInventory(context) {
  const entries = new Map();
  const root = path.resolve(context.workspaceRoot);
  for (let ancestor = root; ; ancestor = path.dirname(ancestor)) {
    const stat = await context.fs.lstat(ancestor);
    if (stat.isSymbolicLink() || !stat.isDirectory()) fail("SOURCE_ROOT_UNSAFE");
    const actual = await context.fs.realpath(ancestor);
    if ((process.platform === "win32" ? comparable(actual) !== comparable(ancestor) : path.normalize(actual) !== path.normalize(ancestor))) fail("SOURCE_REALPATH_MISMATCH");
    if (ancestor === path.dirname(ancestor)) break;
  }
  async function visit(directory, relative) {
    for (const name of await context.fs.readdir(directory)) {
      if (excluded(name, relative)) continue;
      const file = path.join(directory, name);
      const rel = relative ? `${relative}/${name}` : name;
      const stat = await context.fs.lstat(file);
      safeEntry(stat);
      entries.set(rel, { directory: stat.isDirectory(), file });
      if (stat.isDirectory()) await visit(file, rel);
    }
  }
  await visit(root, "");
  return entries;
}
async function stageInventory(context) {
  const entries = new Map();
  async function visit(relative) {
    for (const name of await context.fs.readdir(stagePath(relative))) {
      const rel = relative ? `${relative}/${name}` : name;
      const stat = await context.fs.lstat(stagePath(rel));
      safeEntry(stat);
      if (!relative && name === OWNER_MARKER) continue;
      if (name.toLowerCase() === "node_modules" && ![".next", ".netlify"].includes(rel.split("/")[0])) {
        if (!stat.isDirectory()) fail("UNSAFE_FILESYSTEM_ENTRY");
        continue; // Retain installed dependencies, not output bundles; verifyNoEnvFiles still inspects them.
      }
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
async function invalidateStamp(context) {
  await assertDestination(context.fs, BUILD_STAMP);
  const stat = await maybeStat(context.fs, stagePath(BUILD_STAMP));
  if (stat) {
    if (!stat.isFile()) fail("BUILD_STAMP_INVALID");
    await context.fs.unlink(stagePath(BUILD_STAMP));
  }
}
export async function verifyNoEnvFiles(fs) {
  let files = 0;
  async function visit(relative) {
    for (const name of await fs.readdir(stagePath(relative))) {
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
async function verifyToml(context) {
  if (!await maybeStat(context.fs, stagePath(CONFIG_NAME))) fail("CONFIG_MISSING");
  if ((await readRegular(context.fs, stagePath(CONFIG_NAME))).toString("utf8") !== GENERATED_TOML) fail("CONFIG_INVALID");
}
export async function syncStage(options = {}) {
  const context = dependencies(options);
  const exists = await verifyStageRoot(context.fs, true);
  if (exists) await verifyOwner(context.fs);
  await loadPublicConfig(context); // Invalid public input must cause no writes, even on sync.
  const source = await sourceInventory(context);
  const existing = exists ? await stageInventory(context) : new Map();
  if (!exists) {
    await context.fs.mkdir(STAGE_ROOT);
    await verifyStageRoot(context.fs);
    await context.fs.writeFile(stagePath(OWNER_MARKER), `${JSON.stringify(OWNER)}\n`, { flag: "wx" });
  }
  await invalidateStamp(context);
  const counts = { copied: 0, updated: 0, removed: 0, unchanged: 0 };
  for (const [relative, entry] of [...existing].sort(([a], [b]) => b.split("/").length - a.split("/").length)) {
    if (relative === CONFIG_NAME || relative === BUILD_STAMP) continue;
    const target = source.get(relative);
    if (target && target.directory === entry.directory) continue;
    await assertDestination(context.fs, relative);
    if (entry.directory) {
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
    } else await writeChanged(context, relative, await readRegular(context.fs, entry.file), counts);
  }
  await writeChanged(context, CONFIG_NAME, Buffer.from(GENERATED_TOML), counts);
  await verifyNoEnvFiles(context.fs);
  await verifyToml(context);
  return counts;
}
export function buildEnvironment(environment, config, credentials) {
  return constructEnvironment(environment, {
    NEXT_PUBLIC_SITE_URL: config.NETLIFY_SITE_URL,
    NEXT_PUBLIC_SUPABASE_URL: credentials.origin,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: credentials.anonKey,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: config.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "",
    TURNSTILE_BYPASS_FOR_LOCAL_TESTING: "", EMAIL_FROM: "", VERCEL_ENV: "production",
  });
}
export function validatePublicEnvironment(values) {
  if (!values || typeof values !== "object" || Array.isArray(values)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(values))
      || Object.keys(values).some((key) => !PUBLIC_ENV_KEYS.has(key))) fail("PUBLIC_ENV_KEY_REJECTED");
  return values;
}
export async function pushPublicEnvironment(options = {}) {
  const context = dependencies(options);
  await verifyOwner(context.fs);
  const config = await loadPublicConfig(context);
  let validated;
  try { validated = validateCredentials(await context.credentialLoader(context.fs, context.now()), context.now()); }
  catch { fail("CREDENTIALS_INVALID"); }
  // Construct explicitly; never spread credentials or inherited environment variables.
  const values = validatePublicEnvironment({
    NEXT_PUBLIC_SITE_URL: config.NETLIFY_SITE_URL,
    NEXT_PUBLIC_SUPABASE_URL: validated.origin,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: validated.anonKey,
    ...(config.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? { NEXT_PUBLIC_TURNSTILE_SITE_KEY: config.NEXT_PUBLIC_TURNSTILE_SITE_KEY } : {}),
  });
  for (const [key, value] of Object.entries(values)) {
    // No --context/--scope means all contexts/scopes; these browser values are not secrets.
    const result = await execute(context, "npx", cliArgs("env:set", key, value, "--site", config.NETLIFY_SITE_ID, "--force"), constructEnvironment(context.environment));
    context.report({ key, exitCode: result.code });
    if (result.code !== 0) fail("PUBLIC_ENV_PROCESS_FAILED");
  }
}
// No shell-interpolated arbitrary values: UUIDs, URLs, JWTs and site keys are validated.
async function execute(context, command, args, environment, capture = false) {
  try {
    return await new Promise((resolve, reject) => {
      const windows = context.platform === "win32";
      const child = context.spawn(windows ? "cmd.exe" : command,
        windows ? ["/d", "/s", "/c", `${command} ${args.join(" ")}`] : args, {
          cwd: STAGE_ROOT, env: environment, shell: false, windowsHide: true,
          stdio: ["ignore", capture ? "pipe" : "ignore", "ignore"],
        });
      let output = [];
      let size = 0;
      let tooLarge = false;
      if (capture) {
        child.stdout.on("error", () => reject(new NetlifyStageError("PROCESS_OUTPUT_FAILED")));
        child.stdout.on("data", (chunk) => {
          const bytes = Buffer.from(chunk);
          size += bytes.length;
          if (size > 1024 * 1024) { tooLarge = true; output = []; }
          else if (!tooLarge) output.push(bytes);
        });
      }
      child.once("error", () => reject(new NetlifyStageError("PROCESS_START_FAILED")));
      child.once("close", (code) => {
        if (!Number.isInteger(code) || code < 0) reject(new NetlifyStageError("PROCESS_INTERRUPTED"));
        else if (tooLarge) reject(new NetlifyStageError("PROCESS_OUTPUT_TOO_LARGE"));
        else resolve({ code, output: capture ? Buffer.concat(output).toString("utf8") : "" });
      });
    });
  } catch (error) { if (error instanceof NetlifyStageError) throw error; fail("PROCESS_START_FAILED"); }
}
const cliArgs = (...args) => ["--yes", `netlify-cli@${NETLIFY_CLI_VERSION}`, ...args];
export async function scanBuild(fs, serviceKey) {
  if (!serviceKey) fail("CREDENTIALS_INVALID");
  const needles = [Buffer.from(serviceKey), Buffer.from(TEST_REF)];
  let files = 0;
  let passed = true;
  async function visit(relative) {
    const stat = await fs.lstat(stagePath(relative));
    safeEntry(stat);
    if (stat.isDirectory()) {
      for (const name of await fs.readdir(stagePath(relative))) await visit(`${relative}/${name}`);
    } else {
      const bytes = await readRegular(fs, stagePath(relative));
      if (needles.some((needle) => bytes.includes(needle))) passed = false;
      files += 1;
    }
  }
  for (const root of [".next", ".netlify"]) {
    const stat = await maybeStat(fs, stagePath(root));
    if (!stat || stat.isSymbolicLink() || !stat.isDirectory()) fail("BUILD_DIRECTORY_UNSAFE");
    const before = files;
    await visit(root);
    if (files === before) fail("BUILD_OUTPUT_MISSING");
  }
  return { files, passed };
}
// Bind success to source/config AND all output bytes (including .netlify/static), not merely a stamp.
async function stageHash(context, inputsOnly = false) {
  const inventory = await stageInventory(context);
  const hash = createHash("sha256");
  for (const [relative, entry] of [...inventory].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    // Next rewrites its type references and TypeScript may refresh its incremental cache.
    // These remain covered by the final deployment hash, but are not immutable build inputs.
    if (relative === BUILD_STAMP || (inputsOnly && ([".next", ".netlify"].includes(relative.split("/")[0])
        || ["next-env.d.ts", "tsconfig.tsbuildinfo"].includes(relative)))) continue;
    hash.update(JSON.stringify([relative, entry.directory ? "directory" : digest(await readRegular(context.fs, stagePath(relative)))]));
  }
  return hash.digest("hex");
}
async function clearBuildOutputs(context) {
  // Preflight the whole tree before the first removal; no recursive deletion or followed links.
  const inventory = await stageInventory(context);
  const outputs = [...inventory].filter(([relative]) => [".next", ".netlify"].includes(relative.split("/")[0]));
  for (const [relative, entry] of outputs.sort(([a], [b]) => b.split("/").length - a.split("/").length)) {
    await assertDestination(context.fs, relative);
    if (entry.directory) await context.fs.rmdir(stagePath(relative));
    else await context.fs.unlink(stagePath(relative));
  }
}
export async function buildStage(options = {}) {
  const context = dependencies(options);
  await verifyOwner(context.fs);
  const config = await loadPublicConfig(context);
  await invalidateStamp(context);
  await verifyToml(context);
  await stageInventory(context);
  await verifyNoEnvFiles(context.fs);
  let validated;
  try { validated = validateCredentials(await context.credentialLoader(context.fs, context.now()), context.now()); }
  catch { fail("CREDENTIALS_INVALID"); }
  if (!await maybeStat(context.fs, stagePath("node_modules"))) {
    const installed = await execute(context, "npm", ["ci", "--include=dev"], constructEnvironment(context.environment));
    if (installed.code !== 0) fail("NPM_CI_FAILED");
    await verifyNoEnvFiles(context.fs);
  }
  await clearBuildOutputs(context);
  const inputHash = await stageHash(context, true);
  const built = await execute(context, "npx", cliArgs("build", "--offline"), buildEnvironment(context.environment, config, validated));
  if (built.code !== 0) fail("BUILD_PROCESS_FAILED");
  await verifyOwner(context.fs);
  await verifyToml(context);
  await verifyNoEnvFiles(context.fs);
  const result = await scanBuild(context.fs, validated.serviceKey);
  context.report(result);
  if (!result.passed) fail("BUILD_SCAN_FAILED");
  if (publicHash(await loadPublicConfig(context)) !== publicHash(config)) fail("PUBLIC_CONFIG_CHANGED");
  if (await stageHash(context, true) !== inputHash) fail("BUILD_INPUT_CHANGED");
  const stamp = { version: 1, publicConfigHash: publicHash(config), tomlHash: digest(GENERATED_TOML), stageHash: await stageHash(context), builtAt: context.now() };
  await assertDestination(context.fs, BUILD_STAMP);
  await context.fs.writeFile(stagePath(BUILD_STAMP), `${JSON.stringify(stamp)}\n`, { flag: "wx" });
  return result;
}
export function parseDeployOutput(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { fail("DEPLOY_OUTPUT_INVALID"); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)
      || typeof parsed.deploy_id !== "string" || !/^[a-f0-9]{24}$/.test(parsed.deploy_id)
      || typeof parsed.deploy_url !== "string" || CONTROL.test(parsed.deploy_url)
      || !/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.netlify\.app$/.test(parsed.deploy_url)) fail("DEPLOY_OUTPUT_INVALID");
  return { deploy_id: parsed.deploy_id, deploy_url: parsed.deploy_url };
}
async function verifyStaticPublish(fs) {
  // Verify each component without following links, including the required Next CDN prefix.
  for (const relative of [".netlify", STATIC_PUBLISH_DIRECTORY, `${STATIC_PUBLISH_DIRECTORY}/_next`, `${STATIC_PUBLISH_DIRECTORY}/_next/static`]) {
    const directory = stagePath(relative);
    const stat = await maybeStat(fs, directory);
    if (!stat || stat.isSymbolicLink() || !stat.isDirectory()
        || comparable(await fs.realpath(directory)) !== comparable(directory)) fail("DEPLOY_STATIC_INVALID");
  }
}
export async function deployStage(options = {}) {
  const context = dependencies(options);
  await verifyOwner(context.fs);
  const config = await loadPublicConfig(context);
  await verifyToml(context);
  if (!await maybeStat(context.fs, stagePath(BUILD_STAMP))) fail("BUILD_REQUIRED");
  await verifyStaticPublish(context.fs);
  await stageInventory(context);
  await verifyNoEnvFiles(context.fs);
  let stamp;
  try { stamp = JSON.parse((await readRegular(context.fs, stagePath(BUILD_STAMP))).toString("utf8")); }
  catch (error) { if (error instanceof NetlifyStageError) throw error; fail("BUILD_STAMP_INVALID"); }
  if (!stamp || stamp.version !== 1 || !Number.isFinite(stamp.builtAt)
      || stamp.publicConfigHash !== publicHash(config) || stamp.tomlHash !== digest(GENERATED_TOML)
      || stamp.stageHash !== await stageHash(context)) fail("BUILD_STAMP_INVALID");
  const production = options.production === true;
  if (production) context.report({ warning: "PRODUCTION_DEPLOY_CONSUMES_NETLIFY_CREDITS", credits: 15 });
  const result = await execute(context, "npx", cliArgs("deploy", "--no-build", "--dir", STATIC_PUBLISH_DIRECTORY, "--site", config.NETLIFY_SITE_ID, "--json", ...(production ? ["--prod"] : [])), constructEnvironment(context.environment), true);
  if (result.code !== 0) fail("DEPLOY_PROCESS_FAILED");
  return parseDeployOutput(result.output);
}
export async function runCli(argv, options = {}) {
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  try {
    const { mode, production } = parseArguments(argv); // Validate before ALL dependency access.
    if (mode === "offline") stdout.write(`${JSON.stringify(offlinePlan(), null, 2)}\n`);
    else if (mode === "print-booking-secret") {
      const bytes = (options.random ?? randomBytes)(32);
      if (!Buffer.isBuffer(bytes) || bytes.length !== 32) fail("RANDOM_BYTES_INVALID");
      stdout.write(`${bytes.toString("hex")}\nNot stored anywhere; paste into Netlify UI as BOOKING_VIEW_SECRET.\n`);
    } else if (mode === "sync") stdout.write(`${JSON.stringify(await syncStage(options))}\n`);
    else {
      const context = { ...options, production, report: (result) => stdout.write(`${JSON.stringify(result)}\n`) };
      if (mode === "build") await buildStage(context);
      else if (mode === "push-public-env") await pushPublicEnvironment(context);
      else stdout.write(`${JSON.stringify(await deployStage(context))}\n`);
    }
    return 0;
  } catch (error) {
    stderr.write(`${JSON.stringify({ errorCode: error instanceof NetlifyStageError ? error.code : "FILESYSTEM_OPERATION_FAILED" })}\n`);
    return 1;
  }
}
const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) process.exitCode = await runCli(process.argv.slice(2));
