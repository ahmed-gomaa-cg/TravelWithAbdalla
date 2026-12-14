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

export const STAGE_ROOT = String.raw`E:\ZadLoop\TravelWithAbdalla-vercel-stage`;
export const PUBLIC_CONFIG_FILE = String.raw`E:\ZadLoop\TravelWithAbdalla-vercel-public.json`;
export const VERCEL_CLI_VERSION = "65.16.0";
export const OWNER_MARKER = ".twa-vercel-stage-owner.json";
export const TEST_REF = "yeoldqraolbecekrxvfs";
const WORKSPACE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OWNER = Object.freeze({ version: 1, stage: STAGE_ROOT, target: "vercel" });
const CONFIG_NAME = ".vercelignore";
const LINK_FILE = ".vercel/project.json";
const EXCLUDED = new Set(["node_modules", ".next", ".open-next", ".cloudflare-build", ".wrangler", ".netlify", ".vercel", "artifacts", ".git"]);
// true: recursive build directory; false: exact file; object: only named children.
// The seed module imports lib/content/settings-registry.json, already included by lib.
// next build does not need lint or Cloudflare configs, scripts, SQL, or root assets.
const BUILD_ALLOWLIST = Object.freeze({
  app: true, components: true, i18n: true, lib: true, messages: true,
  public: true, styles: true, types: true,
  supabase: { seed: { "demo-data.mjs": false } },
  "package.json": false, "package-lock.json": false, "next.config.ts": false,
  "tsconfig.json": false, "postcss.config.mjs": false, "proxy.ts": false,
  "global.d.ts": false, "next-env.d.ts": false,
});
const UPLOAD_EXCLUDED = new Set([...EXCLUDED, "scripts", "tests", "docs", "supabase-setup"]);
function allowlistRules(entries, parent = "") {
  return Object.entries(entries).flatMap(([name, entry]) => {
    const relative = `${parent}/${name}`;
    return [
      // No trailing slash: Vercel's uploader tests directory paths without one, so "!/dir/" never re-includes.
      `!${relative}`,
      // Exact-file directory replacements stay excluded; upload preflight enforces entry types.
      ...(entry === false ? [`${relative}/`] : entry === true ? [] : [`${relative}/*`]),
      ...(typeof entry === "object" ? allowlistRules(entry, relative) : []),
    ];
  });
}
export const GENERATED_VERCELIGNORE = [
  "/*", ...allowlistRules(BUILD_ALLOWLIST),
  "**/.env*", "**/.dev.vars*", "**/node_modules", "**/.next*", "**/artifacts",
  "**/tests", "**/docs", "**/supabase-setup", "**/.twa-*", "**/scripts",
  "**/.vercel", "**/.netlify", "**/.open-next", "**/.cloudflare-build", "**/.wrangler", "**/.git",
].join("\n") + "\n";
const PUBLIC_ENV_KEYS = new Set([
  "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
]);
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/u;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,98}[a-z0-9])?$/;
const PUBLIC_PATTERNS = Object.freeze({
  VERCEL_PROJECT_NAME: SLUG, VERCEL_SCOPE: SLUG,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: /^0x[A-Za-z0-9_-]{10,100}$/,
});
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const comparable = (value) => path.win32.normalize(value).replace(/[\\/]+$/, "").toLowerCase();
const envName = (name) => /^(?:\.env|\.dev\.vars)/i.test(name);
const nextOutput = (name) => name.toLowerCase().startsWith(".next");
const toolMarker = (name) => name.toLowerCase().startsWith(".twa-");

export class VercelStageError extends Error {
  constructor(code) { super(code); this.name = "VercelStageError"; this.code = code; }
}
function fail(code) { throw new VercelStageError(code); }
export function parseArguments(argv) {
  const allowed = new Set(["--sync", "--link", "--push-public-env", "--deploy", "--print-booking-secret"]);
  const flags = new Set();
  for (const flag of argv) {
    if (!allowed.has(flag) || flags.has(flag)) fail("INVALID_ARGUMENTS");
    flags.add(flag);
  }
  if (flags.size > 1) fail("INVALID_ARGUMENTS");
  return { mode: [...flags][0]?.slice(2) ?? "offline" };
}
export function offlinePlan() {
  const tool = "node scripts/prepare-vercel-stage.mjs";
  return {
    mode: "offline", stage: STAGE_ROOT, publicConfigFile: PUBLIC_CONFIG_FILE,
    credentialsFile: APPROVED_CREDENTIALS_FILE, projectOrigin: PROJECT_ORIGIN, projectRef: PROJECT_REF,
    vercelCliVersion: VERCEL_CLI_VERSION, ownerMarker: OWNER_MARKER,
    previewOnly: true, remoteBuild: true, liveStepsExecuted: false,
    orderedLiveSteps: [
      { ownerAction: "Create a free Hobby account for private non-commercial testing; stop if payment is requested" },
      { command: `npx --yes vercel@${VERCEL_CLI_VERSION} login`, ownerAction: "Approve in browser and record the public project name" },
      { command: `${tool} --sync` }, { command: `${tool} --link` },
      { ownerAction: "Add Sensitive runtime secrets in the Vercel UI for Preview + Production; never write them to the stage" },
      { command: `${tool} --push-public-env` }, { command: `${tool} --deploy` },
      { ownerAction: "Confirm Vercel Authentication; add stable preview SITE_URL, Turnstile hostname and Supabase redirect, then redeploy" },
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
  catch (error) { if (error instanceof VercelStageError) throw error; fail("STAGE_OWNER_INVALID"); }
  if (!isDeepStrictEqual(owner, OWNER)) fail("STAGE_OWNER_INVALID");
}
export function validatePublicConfig(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(config))) fail("PUBLIC_CONFIG_INVALID");
  for (const [name, value] of Object.entries(config)) {
    if (!Object.hasOwn(PUBLIC_PATTERNS, name) || typeof value !== "string" || CONTROL.test(value)
        || !PUBLIC_PATTERNS[name].test(value)) fail("PUBLIC_CONFIG_INVALID");
  }
  if (!Object.hasOwn(config, "VERCEL_PROJECT_NAME")) fail("PUBLIC_CONFIG_INVALID");
  return config;
}
// Mirror the reviewed bounded, identity-checked reader, including duplicate key rejection.
async function readStrictJSON(fs, file, validate, code) {
  try {
    const before = await fs.lstat(file, { bigint: true });
    if (before.isSymbolicLink() || !before.isFile() || typeof before.size !== "bigint"
        || before.size < 1n || before.size > 16384n) fail(code);
    const same = (stat) => stat.isFile() && !stat.isSymbolicLink()
      && typeof stat.dev === "bigint" && typeof stat.ino === "bigint"
      && stat.dev === before.dev && stat.ino === before.ino && stat.size === before.size;
    const handle = await fs.open(file, "r");
    let bytes;
    try {
      if (!same(await handle.stat({ bigint: true }))) fail(code);
      const buffer = Buffer.alloc(Number(before.size) + 1);
      let total = 0;
      while (total < buffer.length) {
        const { bytesRead } = await handle.read(buffer, total, buffer.length - total, total);
        if (!bytesRead) break;
        total += bytesRead;
      }
      bytes = buffer.subarray(0, total);
      if (!same(await handle.stat({ bigint: true })) || !same(await fs.lstat(file, { bigint: true }))
          || BigInt(bytes.length) !== before.size) fail(code);
    } finally { await handle.close(); }
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    const parsed = validate(JSON.parse(text));
    const keys = [...text.matchAll(/"(?:[^"\\]|\\.)*"\s*:/g)].map(([token]) => JSON.parse(token.slice(0, token.lastIndexOf(":")).trim()));
    if (new Set(keys).size !== keys.length || keys.length !== Object.keys(parsed).length) fail(code);
    return parsed;
  } catch { fail(code); }
}
async function loadPublicConfig(context) {
  try {
    await verifyExternalParents(context.fs);
    return await readStrictJSON(context.fs, PUBLIC_CONFIG_FILE, validatePublicConfig, "PUBLIC_CONFIG_INVALID");
  } catch { fail("PUBLIC_CONFIG_INVALID"); }
}
export function validateLink(link) {
  if (!link || typeof link !== "object" || Array.isArray(link)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(link))
      || !Object.hasOwn(link, "projectId") || !Object.hasOwn(link, "orgId")
      || Object.keys(link).length !== (Object.hasOwn(link, "projectName") ? 3 : 2)
      || (Object.hasOwn(link, "projectName") && (typeof link.projectName !== "string" || !SLUG.test(link.projectName)))
      || [link.projectId, link.orgId].some((value) => typeof value !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(value))) fail("LINK_INVALID");
  return link;
}
async function verifyLink(fs, optional = false) {
  const directory = stagePath(".vercel");
  const stat = await maybeStat(fs, directory);
  if (!stat && optional) return null;
  if (!stat) fail("LINK_MISSING");
  if (stat.isSymbolicLink() || !stat.isDirectory() || comparable(await fs.realpath(directory)) !== comparable(directory)) fail("LINK_INVALID");
  if (!await maybeStat(fs, stagePath(LINK_FILE))) fail("LINK_MISSING");
  return readStrictJSON(fs, stagePath(LINK_FILE), validateLink, "LINK_INVALID");
}
function excluded(name, relative) {
  return EXCLUDED.has(name.toLowerCase()) || envName(name) || nextOutput(name) || toolMarker(name)
    || (!relative && ["wrangler.jsonc", "netlify.toml", "vercel.json", CONFIG_NAME].includes(name.toLowerCase()));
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
      const rel = relative ? `${relative}/${name}` : name;
      if (excluded(name, relative) || (ignoredForUpload(rel) && ignoredForUpload(rel, true))) continue;
      const file = path.join(directory, name);
      const stat = await context.fs.lstat(file);
      safeEntry(stat);
      if (ignoredForUpload(rel, stat.isDirectory())) continue;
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
      // These fixed Windows paths may be returned by readdir with different casing.
      if (rel.toLowerCase() === OWNER_MARKER || rel.toLowerCase() === LINK_FILE) continue;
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
async function verifyIgnore(fs) {
  if (!await maybeStat(fs, stagePath(CONFIG_NAME))) fail("IGNORE_MISSING");
  if ((await readRegular(fs, stagePath(CONFIG_NAME))).toString("utf8") !== GENERATED_VERCELIGNORE) fail("IGNORE_INVALID");
  // No workspace overrides: Vercel detects Next.js and builds remotely with the package build script.
  if (await maybeStat(fs, stagePath("vercel.json"))) fail("CONFIG_UNEXPECTED");
}
export async function syncStage(options = {}) {
  const context = dependencies(options);
  const exists = await verifyStageRoot(context.fs, true);
  if (exists) await verifyOwner(context.fs);
  const previousLink = exists ? await verifyLink(context.fs, true) : null;
  await loadPublicConfig(context); // Bad public input causes no writes.
  const source = await sourceInventory(context);
  const existing = exists ? await stageInventory(context) : new Map();
  if (!exists) {
    await context.fs.mkdir(STAGE_ROOT);
    await verifyStageRoot(context.fs);
    await context.fs.writeFile(stagePath(OWNER_MARKER), `${JSON.stringify(OWNER)}\n`, { flag: "wx" });
  }
  const counts = { copied: 0, updated: 0, removed: 0, unchanged: 0 };
  for (const [relative, entry] of [...existing].sort(([a], [b]) => b.split("/").length - a.split("/").length)) {
    if (relative.toLowerCase() === CONFIG_NAME || relative.toLowerCase() === ".vercel") continue;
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
  await writeChanged(context, CONFIG_NAME, Buffer.from(GENERATED_VERCELIGNORE), counts);
  await verifyNoEnvFiles(context.fs);
  await verifyIgnore(context.fs);
  await verifyOwner(context.fs);
  await verifyLink(context.fs, previousLink === null);
  return counts;
}
const cliArgs = (...args) => ["--yes", `vercel@${VERCEL_CLI_VERSION}`, ...args];
const scopeArgs = (config) => config.VERCEL_SCOPE ? ["--scope", config.VERCEL_SCOPE] : [];
// Only fixed arguments and validated slug values enter cmd.exe. Env values go to stdin, never argv.
async function execute(context, args, { input, capture = false } = {}) {
  try {
    return await new Promise((resolve, reject) => {
      const windows = context.platform === "win32";
      const child = context.spawn(windows ? "cmd.exe" : "npx",
        windows ? ["/d", "/s", "/c", `npx ${args.join(" ")}`] : args, {
          cwd: STAGE_ROOT, env: constructEnvironment(context.environment), shell: false, windowsHide: true,
          stdio: [input === undefined ? "ignore" : "pipe", capture ? "pipe" : "ignore", "ignore"],
        });
      let output = [];
      let size = 0;
      let tooLarge = false;
      if (capture) {
        child.stdout.on("error", () => reject(new VercelStageError("PROCESS_OUTPUT_FAILED")));
        child.stdout.on("data", (chunk) => {
          const bytes = Buffer.from(chunk);
          size += bytes.length;
          if (size > 1024 * 1024) { tooLarge = true; output = []; }
          else if (!tooLarge) output.push(bytes);
        });
      }
      child.once("error", () => reject(new VercelStageError("PROCESS_START_FAILED")));
      child.once("close", (code) => {
        if (!Number.isInteger(code) || code < 0) reject(new VercelStageError("PROCESS_INTERRUPTED"));
        else if (tooLarge) reject(new VercelStageError("PROCESS_OUTPUT_TOO_LARGE"));
        else resolve({ code, output: capture ? Buffer.concat(output).toString("utf8") : "" });
      });
      if (input !== undefined) {
        child.stdin.on("error", () => reject(new VercelStageError("PROCESS_STDIN_FAILED")));
        child.stdin.end(`${input}\n`);
      }
    });
  } catch (error) { if (error instanceof VercelStageError) throw error; fail("PROCESS_START_FAILED"); }
}
async function credentialsFor(context) {
  try { return validateCredentials(await context.credentialLoader(context.fs, context.now()), context.now()); }
  catch { fail("CREDENTIALS_INVALID"); }
}
export async function linkStage(options = {}) {
  const context = dependencies(options);
  await verifyOwner(context.fs);
  const config = await loadPublicConfig(context);
  await verifyLink(context.fs, true);
  await stageInventory(context); // Preflight links before the CLI can write inside the stage.
  const result = await execute(context, cliArgs("link", "--yes", "--project", config.VERCEL_PROJECT_NAME, ...scopeArgs(config)));
  if (result.code !== 0) fail("LINK_PROCESS_FAILED");
  await verifyOwner(context.fs);
  await verifyLink(context.fs);
  return { exitCode: result.code };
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
  await verifyLink(context.fs);
  const validated = await credentialsFor(context);
  // Construct explicitly; never spread credentials or inherited environment variables.
  const values = validatePublicEnvironment({
    NEXT_PUBLIC_SUPABASE_URL: validated.origin,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: validated.anonKey,
    ...(config.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? { NEXT_PUBLIC_TURNSTILE_SITE_KEY: config.NEXT_PUBLIC_TURNSTILE_SITE_KEY } : {}),
  });
  for (const [key, value] of Object.entries(values)) {
    for (const environment of ["preview", "development", "production"]) {
      const result = await execute(context, cliArgs("env", "add", key, environment, "--force", ...scopeArgs(config)), { input: value });
      context.report({ key, environment, exitCode: result.code });
      if (result.code !== 0) fail("PUBLIC_ENV_PROCESS_FAILED");
    }
  }
}
export function ignoredForUpload(relative, directory = false) {
  // Match the generated rules case-sensitively: never skip bytes Vercel could upload on Linux.
  const parts = relative.split("/");
  if (parts.some((name) => !name || name === "." || name === ".." || name.includes("\\")
    || UPLOAD_EXCLUDED.has(name) || name.startsWith(".env") || name.startsWith(".dev.vars")
    || name.startsWith(".next") || name.startsWith(".twa-"))) return true;
  let entry = BUILD_ALLOWLIST;
  for (const name of parts) {
    if (entry === true) return false;
    if (entry === false || !Object.hasOwn(entry, name)) return true;
    entry = entry[name];
  }
  return entry === false ? directory : !directory; // Traversal parents must be directories.
}
async function verifyStageEntryTypes(fs, entries = BUILD_ALLOWLIST, parent = "") {
  for (const [name, entry] of Object.entries(entries)) {
    const relative = parent ? `${parent}/${name}` : name;
    const stat = await maybeStat(fs, stagePath(relative));
    if (!stat) continue;
    if (stat.isSymbolicLink() || (entry === false ? !stat.isFile() : !stat.isDirectory())) fail("STAGE_ENTRY_TYPE_INVALID");
    if (typeof entry === "object") await verifyStageEntryTypes(fs, entry, relative);
  }
}
export async function scanUpload(fs, serviceKey) {
  if (typeof serviceKey !== "string" || !serviceKey) fail("CREDENTIALS_INVALID");
  const needles = [Buffer.from(serviceKey), Buffer.from(TEST_REF)];
  let files = 0;
  await verifyNoEnvFiles(fs); // Even ignored env files are forbidden in this owned source stage.
  // Negations re-include directory names as files too; reject type mismatches before scanning or upload.
  await verifyStageEntryTypes(fs);
  async function visit(relative) {
    for (const name of await fs.readdir(stagePath(relative))) {
      const rel = relative ? `${relative}/${name}` : name;
      const stat = await fs.lstat(stagePath(rel));
      safeEntry(stat);
      if (ignoredForUpload(rel, stat.isDirectory())) continue;
      if (stat.isDirectory()) await visit(rel);
      else {
        const bytes = await readRegular(fs, stagePath(rel));
        if (needles.some((needle) => bytes.includes(needle))) fail("UPLOAD_SCAN_FAILED");
        files += 1;
      }
    }
  }
  await visit("");
  return { files, passed: true };
}
export function parseDeployOutput(text) {
  if (typeof text !== "string") fail("DEPLOY_OUTPUT_INVALID");
  const url = text.trim();
  // CLI stdout must be the single deployment URL, not logs, JSON, ANSI escapes or multiple URLs.
  if (!/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app$/.test(url)) fail("DEPLOY_OUTPUT_INVALID");
  return url;
}
export async function deployStage(options = {}) {
  if (options.production === true) fail("INVALID_ARGUMENTS");
  const context = dependencies(options);
  await verifyOwner(context.fs);
  const config = await loadPublicConfig(context);
  await verifyLink(context.fs);
  await verifyIgnore(context.fs);
  const validated = await credentialsFor(context);
  await scanUpload(context.fs, validated.serviceKey); // Fresh scan immediately before source upload; no local build.
  const result = await execute(context, cliArgs("deploy", "--yes", "--target=preview", ...scopeArgs(config)), { capture: true });
  if (result.code !== 0) fail("DEPLOY_PROCESS_FAILED");
  return parseDeployOutput(result.output);
}
export async function runCli(argv, options = {}) {
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  try {
    const { mode } = parseArguments(argv); // Before ALL dependency access.
    if (mode === "offline") stdout.write(`${JSON.stringify(offlinePlan(), null, 2)}\n`);
    else if (mode === "print-booking-secret") {
      const bytes = (options.random ?? randomBytes)(32);
      if (!Buffer.isBuffer(bytes) || bytes.length !== 32) fail("RANDOM_BYTES_INVALID");
      stdout.write(`${bytes.toString("hex")}\nNot stored anywhere; paste into Vercel UI as BOOKING_VIEW_SECRET.\n`);
    } else if (mode === "sync") stdout.write(`${JSON.stringify(await syncStage(options))}\n`);
    else if (mode === "link") stdout.write(`${JSON.stringify(await linkStage(options))}\n`);
    else if (mode === "push-public-env") await pushPublicEnvironment({ ...options, report: (result) => stdout.write(`${JSON.stringify(result)}\n`) });
    else stdout.write(`${await deployStage(options)}\n`);
    return 0;
  } catch (error) {
    stderr.write(`${JSON.stringify({ errorCode: error instanceof VercelStageError ? error.code : "FILESYSTEM_OPERATION_FAILED" })}\n`);
    return 1;
  }
}
const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) process.exitCode = await runCli(process.argv.slice(2));
