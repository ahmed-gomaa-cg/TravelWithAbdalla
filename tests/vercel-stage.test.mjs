import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import {
  STAGE_ROOT, PUBLIC_CONFIG_FILE, OWNER_MARKER, GENERATED_VERCELIGNORE, VERCEL_CLI_VERSION,
  TEST_REF, parseArguments, validateStagePath, validatePublicConfig, validateLink,
  validatePublicEnvironment, ignoredForUpload, scanUpload, parseDeployOutput, deployStage, runCli,
} from "../scripts/prepare-vercel-stage.mjs";
import { APPROVED_CREDENTIALS_FILE, PROJECT_ORIGIN, PROJECT_REF } from "../scripts/verify-production-readonly.mjs";

const NOW = 1_800_000_000_000;
const PUBLIC = { VERCEL_PROJECT_NAME: "fictional-travel", VERCEL_SCOPE: "fictional-owner", NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0xFictional_public_key" };
const LINK = { projectId: "prj_fictional", orgId: "team_fictional" };
const URL = "https://fictional-preview.vercel.app";
const MUTATIONS = new Set(["writeFile", "mkdir", "unlink", "rmdir"]);
const BUILD_DIRECTORIES = ["app", "components", "i18n", "lib", "messages", "public", "styles", "types"];
const BUILD_ROOT_FILES = ["package.json", "package-lock.json", "next.config.ts", "tsconfig.json", "postcss.config.mjs", "proxy.ts", "global.d.ts", "next-env.d.ts"];
const OWNER_FILES = [
  "supabase_logs.json", "README.md", "design-option-a.html", "design-option-b.html",
  "TRANSLATIONS_TO_REVIEW.md", "Warm Traveler Portrait Banner.png", "tsconfig.tsbuildinfo",
  "open-next.config.ts", "eslint.config.mjs", ".wrangler-dry-run/x", "assets/x.png",
  "supabase/migrations/x.sql", "supabase/tests/x.sql", "supabase/seed.sql", "supabase/seed/unimported.mjs",
];
const directoryStat = { isSymbolicLink: () => false, isDirectory: () => true, isFile: () => false };
const linkStat = { ...directoryStat, isSymbolicLink: () => true };
function jwt(role, ref = PROJECT_REF) {
  return ["eyJhbGciOiJIUzI1NiJ9", Buffer.from(JSON.stringify({ role, ref, exp: 2_000_000_000 })).toString("base64url"), "fictional_signature"].join(".");
}
function credentials() {
  return { NEXT_PUBLIC_SUPABASE_URL: PROJECT_ORIGIN, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon"), SUPABASE_SERVICE_ROLE_KEY: jwt("service_role") };
}
function collector() {
  let text = "";
  return { write: (value) => { text += String(value); }, text: () => text };
}
async function fixture(t, overrides = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "twa-vercel-tooling-"));
  t.after(async () => {
    // Resolve and check the exact temporary target before recursive cleanup; never touch E:\ZadLoop.
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith("twa-vercel-tooling-"));
    await fs.rm(root, { recursive: true, force: true });
  });
  const source = path.join(root, "workspace");
  const stage = path.join(root, "stage");
  const publicFile = path.join(root, "public.json");
  await fs.mkdir(source);
  await fs.writeFile(publicFile, JSON.stringify(PUBLIC));
  const calls = []; const ioCalls = [];
  let reads = 0; let currentCredentials = credentials();
  const sourcePath = (...parts) => path.join(source, ...parts);
  const stagePath = (...parts) => path.join(stage, ...parts);
  const ancestors = new Set(["E:\\", "E:\\ZadLoop"]);
  for (let ancestor = path.dirname(source); ; ancestor = path.dirname(ancestor)) {
    ancestors.add(ancestor);
    if (ancestor === path.dirname(ancestor)) break;
  }
  function translate(file) {
    assert.notEqual(file, APPROVED_CREDENTIALS_FILE, "real credential I/O is forbidden");
    if (file === PUBLIC_CONFIG_FILE) return publicFile;
    if (file === STAGE_ROOT) return stage;
    if (file.startsWith(`${STAGE_ROOT}\\`)) {
      const relative = file.slice(STAGE_ROOT.length + 1).split("\\");
      assert.ok(!relative.includes(".."));
      return path.join(stage, ...relative);
    }
    const relative = path.relative(source, file);
    assert.ok(relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative)), "I/O outside fictional fixture is forbidden");
    return file;
  }
  const injectedFS = {};
  for (const name of ["lstat", "open", "readFile", "writeFile", "mkdir", "readdir", "rmdir", "unlink", "realpath"]) {
    injectedFS[name] = async (file, ...args) => {
      ioCalls.push([name, file, ...args]);
      if (ancestors.has(file)) {
        if (name === "lstat") return directoryStat;
        if (name === "realpath") return file;
        assert.fail("ancestors must not be read or changed");
      }
      const result = await fs[name](translate(file), ...args);
      if (name === "realpath" && (file === STAGE_ROOT || file.startsWith(`${STAGE_ROOT}\\`))) {
        const relative = path.relative(stage, result);
        if (relative.startsWith("..") || path.isAbsolute(relative)) return "E:\\redirected";
        return relative ? path.win32.join(STAGE_ROOT, ...relative.split(path.sep)) : STAGE_ROOT;
      }
      return result;
    };
  }
  async function putAt(base, relative, bytes = "fixture") {
    const file = path.join(base, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, bytes);
  }
  const put = (relative, bytes) => putAt(source, relative, bytes);
  const stagePut = (relative, bytes) => putAt(stage, relative, bytes);
  let behavior = async (call) => {
    if (call.args.includes("link")) await stagePut(".vercel/project.json", JSON.stringify(LINK));
    return { code: 0, output: `${URL}\n` };
  };
  function fakeSpawn(executable, args, options) {
    assert.equal(options.cwd, STAGE_ROOT); assert.equal(options.shell, false); assert.equal(options.windowsHide, true);
    assert.equal(options.stdio[2], "ignore");
    const windows = executable === "cmd.exe";
    if (windows) assert.deepEqual(args.slice(0, 3), ["/d", "/s", "/c"]);
    const words = windows ? args[3].split(" ") : [executable, ...args];
    assert.equal(words[0], "npx");
    assert.deepEqual(words.slice(1, 3), ["--yes", `vercel@${VERCEL_CLI_VERSION}`]);
    assert.ok(!words.some((word) => ["--prod", "--prebuilt", "build", "ci"].includes(word)), "never build locally or deploy production");
    const call = { executable, rawArgs: args, args: words.slice(1), options, input: undefined };
    calls.push(call);
    const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stdin = new EventEmitter();
    child.stdin.end = (value) => { call.input = value; };
    setImmediate(async () => {
      try {
        const result = await behavior(call, child);
        if (options.stdio[1] === "pipe") child.stdout.emit("data", result.output ?? "");
        child.emit("close", result.code);
      } catch (error) { child.emit("error", error); }
    });
    return child;
  }
  const options = {
    fs: injectedFS, spawn: fakeSpawn, workspaceRoot: source, platform: "win32", now: () => NOW,
    credentialLoader: async (io, now) => { assert.equal(io, injectedFS); assert.equal(now, NOW); reads += 1; return currentCredentials; },
    random: (size) => { assert.equal(size, 32); return Buffer.alloc(32, 0xab); },
    environment: {
      pAtH: "fictional-path", SystemRoot: "C:\\Windows", TEMP: "fictional-temp",
      VERCEL_ENV: "production", VERCEL_ORG_ID: "untrusted-org", VERCEL_PROJECT_ID: "untrusted-project", VERCEL_TOKEN: "inherited-token",
      SUPABASE_SERVICE_ROLE_KEY: "inherited-secret", BOOKING_VIEW_SECRET: "inherited-booking-secret", TURNSTILE_SECRET_KEY: "inherited-turnstile-secret",
      NEXT_PUBLIC_SITE_URL: "test-site", NEXT_PUBLIC_SUPABASE_URL: "test-origin", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-key",
      NODE_OPTIONS: "--require evil", npm_config_registry: "untrusted-registry", TURNSTILE_BYPASS_FOR_LOCAL_TESTING: "1",
    }, ...overrides,
  };
  async function cli(flags) {
    const stdout = collector(); const stderr = collector();
    const code = await runCli(flags, { ...options, stdout, stderr });
    return { code, stdout: stdout.text(), stderr: stderr.text() };
  }
  return {
    root, source, stage, options, calls, ioCalls, cli, put, stagePut, stagePath, sourcePath, reads: () => reads,
    setCredentials: (value) => { currentCredentials = value; }, setSpawn: (value) => { behavior = value; },
    publicPut: (value) => fs.writeFile(publicFile, typeof value === "string" || Buffer.isBuffer(value) ? value : JSON.stringify(value)),
  };
}
function assertSafe(result) {
  for (const secret of [jwt("service_role"), "inherited-secret", "inherited-token", "inherited-booking-secret", "inherited-turnstile-secret"]) {
    assert.ok(!(result.stdout + result.stderr).includes(secret), "secret must not be logged");
  }
}
function assertNoWrites(f) { assert.ok(!f.ioCalls.some(([name]) => MUTATIONS.has(name))); }
async function expectCode(f, flags, expected) {
  const result = await f.cli(flags);
  assert.equal(result.code, 1, result.stdout);
  assert.equal(JSON.parse(result.stderr).errorCode, expected); assertSafe(result);
  return result;
}
async function synced(f) { const result = await f.cli(["--sync"]); assert.equal(result.code, 0, result.stderr); }
async function linked(f) { await synced(f); const result = await f.cli(["--link"]); assert.equal(result.code, 0, result.stderr); }

// All live-mode calls below use translated temporary files and fake spawn, never a real CLI.
test("fresh import exposes helpers without work", async () => {
  const imported = await import("../scripts/prepare-vercel-stage.mjs?import-only=1");
  for (const name of ["runCli", "syncStage", "linkStage", "pushPublicEnvironment", "deployStage", "scanUpload"]) assert.equal(typeof imported[name], "function");
});
test("offline JSON plan has fixed paths, remote builds, preview only, and zero dependency access", async () => {
  const stdout = collector(); const stderr = collector(); const forbidden = () => assert.fail("dependency called");
  assert.equal(await runCli([], { fs: new Proxy({}, { get: forbidden }), spawn: forbidden, credentialLoader: forbidden, now: forbidden, random: forbidden, stdout, stderr }), 0);
  const plan = JSON.parse(stdout.text());
  assert.equal(plan.stage, STAGE_ROOT); assert.equal(plan.publicConfigFile, PUBLIC_CONFIG_FILE);
  assert.equal(plan.credentialsFile, APPROVED_CREDENTIALS_FILE); assert.equal(plan.projectRef, PROJECT_REF);
  assert.equal(plan.vercelCliVersion, "65.16.0"); assert.equal(plan.previewOnly, true); assert.equal(plan.remoteBuild, true); assert.equal(plan.liveStepsExecuted, false);
  assert.ok(!stdout.text().includes("--prod")); assert.equal(stderr.text(), "");
});
test("unknown, duplicate and conflicting flags including every production/local build option fail before I/O", async () => {
  const modes = ["--sync", "--link", "--push-public-env", "--deploy", "--print-booking-secret"];
  const invalid = [["--prod"], ["--deploy", "--prod"], ["--production"], ["--deploy", "--target=production"], ["--deploy", "--target", "production"], ["--build"], ["--prebuilt"], ["--stage", STAGE_ROOT], ["--sync=1"], ["--wat"]];
  for (const a of modes) for (const b of modes) invalid.push([a, b]);
  for (const flags of invalid) {
    const forbidden = () => assert.fail("dependency access"); const stderr = collector();
    assert.equal(await runCli(flags, { fs: new Proxy({}, { get: forbidden }), spawn: forbidden, credentialLoader: forbidden, now: forbidden, random: forbidden, stdout: collector(), stderr }), 1);
    assert.equal(JSON.parse(stderr.text()).errorCode, "INVALID_ARGUMENTS");
  }
  assert.deepEqual(parseArguments([]), { mode: "offline" });
  await assert.rejects(deployStage({ production: true, fs: new Proxy({}, { get: () => assert.fail("I/O") }) }), { code: "INVALID_ARGUMENTS" });
});
test("stage path cannot be overridden or traversed", () => {
  assert.equal(validateStagePath(STAGE_ROOT), STAGE_ROOT);
  for (const value of ["E:\\other", `${STAGE_ROOT}\\child`, ` ${STAGE_ROOT}`, "E:\\ZadLoop\\..\\ZadLoop\\TravelWithAbdalla-vercel-stage", "."]) assert.throws(() => validateStagePath(value), { code: "STAGE_PATH_REJECTED" });
});
test("booking secret consumes only 32 random bytes, never files, credentials, clock or spawn", async () => {
  const stdout = collector(); const forbidden = () => assert.fail("I/O"); let calls = 0;
  assert.equal(await runCli(["--print-booking-secret"], {
    fs: new Proxy({}, { get: forbidden }), spawn: forbidden, now: forbidden, credentialLoader: forbidden, stdout,
    random: (size) => { assert.equal(size, 32); calls += 1; return Buffer.alloc(32, 0xab); },
  }), 0);
  assert.equal(calls, 1); assert.equal(stdout.text().split("\n")[0], "ab".repeat(32)); assert.match(stdout.text(), /Not stored anywhere/);
  for (const random of [() => Buffer.alloc(31), () => "fictional", () => { throw new Error("raw-secret"); }]) {
    const stderr = collector(); assert.equal(await runCli(["--print-booking-secret"], { random, stdout: collector(), stderr }), 1); assert.ok(!stderr.text().includes("raw-secret"));
  }
});
test("sync excludes credentials, links, local output and host configs at every depth but keeps build imports", async (t) => {
  const f = await fixture(t);
  const allowed = [...BUILD_DIRECTORIES.map((name) => `${name}/nested/build-input`), ...BUILD_ROOT_FILES, "supabase/seed/demo-data.mjs"];
  for (const relative of allowed) await f.put(relative, "safe build input");
  const excluded = ["node_modules", ".next", ".next-smoke", ".open-next", ".cloudflare-build", ".wrangler", ".netlify", ".vercel", "artifacts", ".git", ".env", ".ENV.local", ".env.backup", ".dev.vars", ".dev.vars.backup", ".twa-foreign"];
  for (const name of excluded) { await f.put(`${name}/never-copy`); await f.put(`app/nested/${name}/never-copy`); }
  for (const name of ["wrangler.jsonc", "netlify.toml", "vercel.json", ".vercelignore"]) await f.put(name, "untrusted config");
  const stat = f.options.fs.lstat;
  f.options.fs.lstat = async (file, ...args) => {
    assert.ok(!excluded.some((name) => file === f.sourcePath(name) || file === f.sourcePath("app", "nested", name)), "excluded source entries must not be inspected");
    return stat(file, ...args);
  };
  const result = await f.cli(["--sync"]); assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { copied: allowed.length + 1, updated: 0, removed: 0, unchanged: 0 });
  assert.equal(await fs.readFile(f.stagePath(".vercelignore"), "utf8"), GENERATED_VERCELIGNORE);
  await assert.rejects(fs.stat(f.stagePath("vercel.json")), { code: "ENOENT" });
  for (const relative of allowed) assert.equal(await fs.readFile(f.stagePath(relative), "utf8"), "safe build input");
  assert.equal(f.reads(), 0); assert.deepEqual(f.calls, []); assertSafe(result);
});
test("sync never copies unknown owner files and removes them from an existing stage", async (t) => {
  const f = await fixture(t);
  for (const relative of OWNER_FILES) await f.put(relative, TEST_REF);
  const lstat = f.options.fs.lstat;
  f.options.fs.lstat = async (file, ...args) => {
    assert.ok(!OWNER_FILES.some((relative) => file === f.sourcePath(relative)), "non-allowlisted source files must not be inspected");
    return lstat(file, ...args);
  };
  await linked(f);
  for (const relative of OWNER_FILES) {
    await assert.rejects(fs.stat(f.stagePath(relative)), { code: "ENOENT" });
    await f.stagePut(relative, TEST_REF);
  }
  const marker = await fs.readFile(f.stagePath(OWNER_MARKER));
  const link = await fs.readFile(f.stagePath(".vercel/project.json"));
  f.ioCalls.length = 0; f.calls.length = 0;
  const result = await f.cli(["--sync"]); assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).removed, OWNER_FILES.length);
  for (const relative of OWNER_FILES) await assert.rejects(fs.stat(f.stagePath(relative)), { code: "ENOENT" });
  for (const relative of ["assets", ".wrangler-dry-run", "supabase/migrations", "supabase/tests"]) await assert.rejects(fs.stat(f.stagePath(relative)), { code: "ENOENT" });
  assert.deepEqual(await fs.readdir(f.stagePath("supabase/seed")), [], "only the allowlisted parent directories may remain");
  assert.deepEqual(await fs.readFile(f.stagePath(OWNER_MARKER)), marker);
  assert.deepEqual(await fs.readFile(f.stagePath(".vercel/project.json")), link);
  assert.ok(f.ioCalls.filter(([name]) => name === "unlink" || name === "rmdir").every((call) => call.length === 2), "no recursive removals");
  assert.deepEqual(f.calls, []);
});
test("allowed directory names never permit regular files to be copied or uploaded", async (t) => {
  for (const relative of [...BUILD_DIRECTORIES, "supabase", "supabase/seed"]) {
    const f = await fixture(t); await f.put(relative, TEST_REF); await linked(f);
    await assert.rejects(fs.stat(f.stagePath(relative)), { code: "ENOENT" });
    await f.stagePut(relative, TEST_REF); f.calls.length = 0; f.ioCalls.length = 0;
    assert.equal(ignoredForUpload(relative), true, relative);
    assert.equal(ignoredByRules(relative), false, "Vercel cannot distinguish a file with an allowed directory name");
    assert.equal(ignoredForUpload(relative, true), false, relative);
    assert.equal(ignoredByRules(relative, true), false, relative);
    await assert.rejects(scanUpload(f.options.fs, jwt("service_role")), { code: "STAGE_ENTRY_TYPE_INVALID" });
    await expectCode(f, ["--deploy"], "STAGE_ENTRY_TYPE_INVALID");
    assert.deepEqual(f.calls, []); assertNoWrites(f);
    assert.ok(!f.ioCalls.some(([name, file]) => name === "readFile" && file === path.win32.join(STAGE_ROOT, relative)), "reject the type before reading content");
    await synced(f); await assert.rejects(fs.stat(f.stagePath(relative)), { code: "ENOENT" });
  }
});
test("exact allowed files never permit replacement directories or their descendants", async (t) => {
  for (const relative of [...BUILD_ROOT_FILES, "supabase/seed/demo-data.mjs"]) {
    const f = await fixture(t); await f.put(`${relative}/child`, TEST_REF); await linked(f);
    await assert.rejects(fs.stat(f.stagePath(relative)), { code: "ENOENT" });
    await f.stagePut(`${relative}/child`, TEST_REF); f.calls.length = 0; f.ioCalls.length = 0;
    assert.equal(ignoredForUpload(relative, true), true, relative);
    assert.equal(ignoredByRules(relative, true), true, relative);
    assert.equal(ignoredByRules(`${relative}/child`), true, relative);
    await assert.rejects(scanUpload(f.options.fs, jwt("service_role")), { code: "STAGE_ENTRY_TYPE_INVALID" });
    await expectCode(f, ["--deploy"], "STAGE_ENTRY_TYPE_INVALID");
    assert.deepEqual(f.calls, []); assertNoWrites(f);
    assert.ok(!f.ioCalls.some(([name, file]) => name === "readFile" && file === path.win32.join(STAGE_ROOT, relative, "child")), "reject the type before reading descendants");
    await synced(f); await assert.rejects(fs.stat(f.stagePath(relative)), { code: "ENOENT" });
  }
});
test("hash sync preserves link bytes and marker, removes stale outputs and supports file/directory replacements", async (t) => {
  const f = await fixture(t); await f.put("app/same", "same"); await f.put("app/change", "before"); await f.put("app/a", "old"); await f.put("app/b/child", "old"); await linked(f);
  const marker = await fs.readFile(f.stagePath(OWNER_MARKER)); const link = await fs.readFile(f.stagePath(".vercel/project.json"));
  await f.stagePut(".vercel/README.txt", "stale"); await f.stagePut("node_modules/pkg/old", "stale"); await f.stagePut(".next/old", "stale"); await f.stagePut(".env.local", "stale");
  await f.put("app/change", "after"); await fs.unlink(f.sourcePath("app/a")); await f.put("app/a/child", "new");
  await fs.unlink(f.sourcePath("app/b/child")); await fs.rmdir(f.sourcePath("app/b")); await f.put("app/b", "new");
  f.ioCalls.length = 0;
  const result = await f.cli(["--sync"]); assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { copied: 2, updated: 1, removed: 6, unchanged: 2 });
  assert.deepEqual(await fs.readFile(f.stagePath(OWNER_MARKER)), marker); assert.deepEqual(await fs.readFile(f.stagePath(".vercel/project.json")), link);
  assert.equal(await fs.readFile(f.stagePath("app/a/child"), "utf8"), "new"); assert.equal(await fs.readFile(f.stagePath("app/b"), "utf8"), "new");
  assert.ok(f.ioCalls.filter(([name]) => name === "unlink" || name === "rmdir").every((call) => call.length === 2), "no recursive removals");
  const again = await f.cli(["--sync"]); assert.equal(again.code, 0, again.stderr); assert.deepEqual(JSON.parse(again.stdout), { copied: 0, updated: 0, removed: 0, unchanged: 5 });
});
test("sync preserves owner and project link with case-variant Windows directory entries", async (t) => {
  const f = await fixture(t); await linked(f);
  const marker = await fs.readFile(f.stagePath(OWNER_MARKER));
  const link = await fs.readFile(f.stagePath(".vercel/project.json"));
  const original = { ...f.options.fs };
  const canonical = (file) => file.startsWith(`${STAGE_ROOT}\\`) ? path.win32.join(STAGE_ROOT,
    ...file.slice(STAGE_ROOT.length + 1).split("\\").map((name) => [".vercel", "project.json", OWNER_MARKER].includes(name.toLowerCase()) ? name.toLowerCase() : name)) : file;
  // Model a case-insensitive filesystem on any host without renaming real files.
  for (const [name, operation] of Object.entries(original)) {
    f.options.fs[name] = async (file, ...args) => {
      const result = await operation(canonical(file), ...args);
      if (name === "readdir" && (file === STAGE_ROOT || file.toLowerCase() === path.win32.join(STAGE_ROOT, ".vercel").toLowerCase())) {
        return result.map((entry) => [".vercel", "project.json", OWNER_MARKER].includes(entry.toLowerCase()) ? entry.toUpperCase() : entry);
      }
      return result;
    };
  }
  const result = await f.cli(["--sync"]); assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(await fs.readFile(f.stagePath(OWNER_MARKER)), marker);
  assert.deepEqual(await fs.readFile(f.stagePath(".vercel/project.json")), link);
  assert.equal(JSON.parse(result.stdout).removed, 0);
});
test("unowned/corrupt stages are never adopted", async (t) => {
  const f = await fixture(t); await f.stagePut("unrelated", "keep");
  await expectCode(f, ["--sync"], "STAGE_OWNER_MISSING"); assertNoWrites(f);
  await f.stagePut(OWNER_MARKER, "{}"); await expectCode(f, ["--sync"], "STAGE_OWNER_INVALID"); assertNoWrites(f);
  assert.equal(await fs.readFile(f.stagePath("unrelated"), "utf8"), "keep");
});
test("ancestor/root/source/destination links and realpath redirections fail closed before writes", async (t) => {
  const f = await fixture(t); const stat = f.options.fs.lstat; const realpath = f.options.fs.realpath;
  for (const [target, code] of [[STAGE_ROOT, "STAGE_ROOT_UNSAFE"], ["E:\\ZadLoop", "STAGE_ANCESTOR_UNSAFE"], [f.root, "SOURCE_ROOT_UNSAFE"]]) {
    f.options.fs.lstat = async (file, ...args) => file === target ? linkStat : stat(file, ...args);
    await expectCode(f, ["--sync"], code); assertNoWrites(f);
  }
  f.options.fs.lstat = stat;
  for (const [target, code] of [["E:\\ZadLoop", "STAGE_REALPATH_MISMATCH"], [f.source, "SOURCE_REALPATH_MISMATCH"]]) {
    f.options.fs.realpath = async (file) => file === target ? "E:\\redirected" : realpath(file);
    await expectCode(f, ["--sync"], code); assertNoWrites(f);
  }
  f.options.fs.realpath = realpath; await f.put("app/nested/link", "fixture");
  f.options.fs.lstat = async (file, ...args) => file === f.sourcePath("app/nested/link") ? linkStat : stat(file, ...args);
  await expectCode(f, ["--sync"], "UNSAFE_FILESYSTEM_ENTRY"); assertNoWrites(f);
  f.options.fs.lstat = stat; await synced(f); f.ioCalls.length = 0;
  f.options.fs.lstat = async (file, ...args) => file === path.win32.join(STAGE_ROOT, "app/nested/link") ? linkStat : stat(file, ...args);
  await expectCode(f, ["--sync"], "UNSAFE_FILESYSTEM_ENTRY"); assertNoWrites(f);
  f.options.fs.lstat = stat;
  f.options.fs.realpath = async (file) => file === STAGE_ROOT ? "E:\\redirected" : realpath(file);
  await expectCode(f, ["--sync"], "STAGE_REALPATH_MISMATCH"); assertNoWrites(f);
});
const INVALID_PUBLIC = [
  ["unknown", { ...PUBLIC, EXTRA: "no" }], ["secret", { ...PUBLIC, SUPABASE_SERVICE_ROLE_KEY: "fictional" }], ["missing name", {}],
  ["null", null], ["array", []], ["malformed", "{"], ["invalid UTF8", Buffer.from([255])], ["BOM", `\uFEFF${JSON.stringify(PUBLIC)}`], ["oversize", " ".repeat(16385)],
  ["duplicates", '{"VERCEL_PROJECT_NAME":"a","VERCEL_PROJECT_NAME":"a"}'], ["escaped duplicates", '{"VERCEL_PROJECT_NAME":"a","VERCEL_PROJECT_\\u004eAME":"b"}'],
  ...["bad & evil", "-a", "a-", "Uppercase", "a.b", "a\n", "x".repeat(101), 1].map((value) => [`name ${value}`, { ...PUBLIC, VERCEL_PROJECT_NAME: value }]),
  ["scope injection", { ...PUBLIC, VERCEL_SCOPE: "x & evil" }], ["turnstile", { ...PUBLIC, NEXT_PUBLIC_TURNSTILE_SITE_KEY: "bad" }],
];
for (const [label, value] of INVALID_PUBLIC) {
  test(`invalid public JSON (${label}) blocks every live mode without writes or spawn`, async (t) => {
    const f = await fixture(t); await linked(f); await f.publicPut(value); f.calls.length = 0; f.ioCalls.length = 0;
    for (const mode of ["--sync", "--link", "--push-public-env", "--deploy"]) { await expectCode(f, [mode], "PUBLIC_CONFIG_INVALID"); assertNoWrites(f); assert.deepEqual(f.calls, []); }
  });
}
test("public slug boundaries, optional keys and plain objects are strictly validated", () => {
  for (const value of ["a", "a-b", "a".repeat(100)]) assert.equal(validatePublicConfig({ VERCEL_PROJECT_NAME: value }).VERCEL_PROJECT_NAME, value);
  assert.throws(() => validatePublicConfig(Object.create({ VERCEL_PROJECT_NAME: "a" })), { code: "PUBLIC_CONFIG_INVALID" });
});
for (const change of ["link", "directory", "identity", "growth", "empty", "oversize"]) {
  test(`bounded public reader rejects ${change}, closes handles and never creates the stage`, async (t) => {
    const f = await fixture(t); const stat = f.options.fs.lstat; const open = f.options.fs.open;
    let opened = false; let closed = false; let readBytes = 0;
    f.options.fs.lstat = async (file, ...args) => {
      const result = await stat(file, ...args);
      if (file !== PUBLIC_CONFIG_FILE) return result;
      if (change === "link") return linkStat;
      if (change === "directory") return directoryStat;
      if (change === "empty" || change === "oversize") return { ...result, isFile: () => true, isSymbolicLink: () => false, size: change === "empty" ? 0n : 16385n };
      return result;
    };
    f.options.fs.open = async (...args) => {
      opened = true; const handle = await open(...args);
      return {
        stat: async (options) => {
          const result = await handle.stat(options);
          return change === "identity" ? { ...result, isFile: () => true, isSymbolicLink: () => false, ino: result.ino + 1n } : result;
        },
        read: async (buffer, offset, length) => { assert.ok(buffer.length <= 16385); readBytes += length; buffer.fill(0x61, offset, offset + length); return { bytesRead: length }; },
        close: async () => { closed = true; await handle.close(); },
      };
    };
    await expectCode(f, ["--sync"], "PUBLIC_CONFIG_INVALID"); assertNoWrites(f);
    assert.equal(opened, ["identity", "growth"].includes(change)); assert.equal(closed, opened);
    if (change === "identity") assert.equal(readBytes, 0);
    if (change === "growth") assert.equal(readBytes, Buffer.byteLength(JSON.stringify(PUBLIC)) + 1);
    await assert.rejects(fs.stat(f.stage), { code: "ENOENT" });
  });
}
for (const target of ["public", "link"]) {
  for (const change of ["partial", "pathname identity", "final handle size", "truncation"]) {
    test(`strict ${target} reader handles ${change} and closes its descriptor`, async (t) => {
      const f = await fixture(t); if (target === "link") await linked(f);
      const fileTarget = target === "public" ? PUBLIC_CONFIG_FILE : path.win32.join(STAGE_ROOT, ".vercel/project.json");
      const open = f.options.fs.open; const lstat = f.options.fs.lstat;
      let opened = false; let closed = false;
      f.options.fs.lstat = async (file, ...args) => {
        const stat = await lstat(file, ...args);
        return file === fileTarget && opened && change === "pathname identity" ? { ...stat, isFile: () => true, isSymbolicLink: () => false, ino: stat.ino + 1n } : stat;
      };
      f.options.fs.open = async (file, ...args) => {
        const handle = await open(file, ...args); if (file !== fileTarget) return handle;
        opened = true; let statCalls = 0;
        return {
          stat: async (options) => {
            const stat = await handle.stat(options); statCalls += 1;
            return change === "final handle size" && statCalls > 1 ? { ...stat, isFile: () => true, isSymbolicLink: () => false, size: stat.size + 1n } : stat;
          },
          read: async (buffer, offset, length, position) => {
            if (change === "truncation" && position >= buffer.length - 2) return { bytesRead: 0 };
            return handle.read(buffer, offset, Math.min(length, change === "partial" ? 3 : change === "truncation" ? buffer.length - 2 : length), position);
          },
          close: async () => { closed = true; await handle.close(); },
        };
      };
      f.ioCalls.length = 0; f.calls.length = 0;
      if (change === "partial") { const result = await f.cli(["--sync"]); assert.equal(result.code, 0, result.stderr); }
      else { await expectCode(f, ["--sync"], target === "public" ? "PUBLIC_CONFIG_INVALID" : "LINK_INVALID"); assertNoWrites(f); }
      assert.equal(opened, true); assert.equal(closed, true); assert.deepEqual(f.calls, []);
    });
  }
}
for (const platform of ["win32", "linux"]) {
  for (const scope of [true, false]) {
    test(`link uses pinned CLI and verifies result (${platform}, scope=${scope})`, async (t) => {
      const f = await fixture(t, { platform }); if (!scope) await f.publicPut({ VERCEL_PROJECT_NAME: PUBLIC.VERCEL_PROJECT_NAME });
      await synced(f); const result = await f.cli(["--link"]); assert.equal(result.code, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), { exitCode: 0 });
      assert.deepEqual(f.calls[0].args, ["--yes", `vercel@${VERCEL_CLI_VERSION}`, "link", "--yes", "--project", PUBLIC.VERCEL_PROJECT_NAME, ...(scope ? ["--scope", PUBLIC.VERCEL_SCOPE] : [])]);
      assert.deepEqual(f.calls[0].options.stdio, ["ignore", "ignore", "ignore"]); assert.equal(f.reads(), 0);
      assert.deepEqual(JSON.parse(await fs.readFile(f.stagePath(".vercel/project.json"), "utf8")), LINK);
    });
  }
}
const INVALID_LINK = ["{", null, [], {}, { projectId: "a" }, { ...LINK, extra: "no" }, { ...LINK, orgId: 42 }, { ...LINK, projectId: "" }, { ...LINK, projectId: "x\n" }, '{"projectId":"a","orgId":"b","orgId":"c"}'];
for (const value of INVALID_LINK) {
  test(`invalid project link ${JSON.stringify(value)} prevents sync, env push and deploy`, async (t) => {
    const f = await fixture(t); await linked(f);
    await f.stagePut(".vercel/project.json", typeof value === "string" ? value : JSON.stringify(value)); f.calls.length = 0; f.ioCalls.length = 0;
    for (const mode of ["--sync", "--link", "--push-public-env", "--deploy"]) { await expectCode(f, [mode], "LINK_INVALID"); assertNoWrites(f); assert.deepEqual(f.calls, []); }
  });
}
test("link requires ownership, zero exit and a newly valid regular project file", async (t) => {
  const f = await fixture(t); await expectCode(f, ["--link"], "STAGE_MISSING"); await synced(f);
  f.setSpawn(async () => ({ code: 19, output: jwt("service_role") })); await expectCode(f, ["--link"], "LINK_PROCESS_FAILED");
  f.setSpawn(async () => ({ code: 0 })); await expectCode(f, ["--link"], "LINK_MISSING");
  f.setSpawn(async () => { await f.stagePut(".vercel/project.json", "{}"); return { code: 0 }; }); await expectCode(f, ["--link"], "LINK_INVALID");
});
test("link directory and file guards reject mocked junctions and redirected realpaths without opening them", async (t) => {
  const f = await fixture(t); await linked(f); f.calls.length = 0; f.ioCalls.length = 0;
  const stat = f.options.fs.lstat; const realpath = f.options.fs.realpath;
  for (const relative of [".vercel", ".vercel/project.json"]) {
    const target = path.win32.join(STAGE_ROOT, relative);
    f.options.fs.lstat = async (file, ...args) => file === target ? linkStat : stat(file, ...args);
    for (const mode of ["--sync", "--link", "--deploy"]) await expectCode(f, [mode], "LINK_INVALID");
    assert.ok(!f.ioCalls.some(([name, file]) => name === "open" && file === target));
  }
  f.options.fs.lstat = stat;
  f.options.fs.realpath = async (file) => file === path.win32.join(STAGE_ROOT, ".vercel") ? "E:\\redirected" : realpath(file);
  await expectCode(f, ["--deploy"], "LINK_INVALID"); assertNoWrites(f); assert.deepEqual(f.calls, []);
  assert.equal(validateLink(LINK), LINK);
  const withName = { ...LINK, projectName: "travel-with-abdallah" };
  assert.equal(validateLink(withName), withName);
  for (const bad of [{ ...LINK, projectName: "Bad Name" }, { ...LINK, projectName: 7 }, { ...LINK, projectName: "ok", extra: "no" }]) assert.throws(() => validateLink(bad));
});
test("public environment guard matches the exact browser allowlist, excluding SITE_URL and VERCEL_ENV", () => {
  const allowed = { NEXT_PUBLIC_SUPABASE_URL: "origin", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", NEXT_PUBLIC_TURNSTILE_SITE_KEY: "key" };
  assert.equal(validatePublicEnvironment(allowed), allowed);
  for (const key of ["NEXT_PUBLIC_SITE_URL", "SUPABASE_SERVICE_ROLE_KEY", "BOOKING_VIEW_SECRET", "TURNSTILE_SECRET_KEY", "VERCEL_ENV", "VERCEL_PROJECT_NAME", "NEXT_PUBLIC_UNKNOWN", "NODE_OPTIONS"]) assert.throws(() => validatePublicEnvironment({ ...allowed, [key]: "forbidden" }), { code: "PUBLIC_ENV_KEY_REJECTED" });
  for (const value of [null, [], "not object", Object.create({ evil: true })]) assert.throws(() => validatePublicEnvironment(value), { code: "PUBLIC_ENV_KEY_REJECTED" });
});
for (const platform of ["win32", "linux"]) {
  for (const turnstile of [true, false]) {
    test(`public env uses stdin only in all three environments (${platform}, Turnstile=${turnstile})`, async (t) => {
      const f = await fixture(t, { platform }); await linked(f); f.calls.length = 0; f.ioCalls.length = 0;
      if (!turnstile) await f.publicPut({ VERCEL_PROJECT_NAME: PUBLIC.VERCEL_PROJECT_NAME });
      const values = [["NEXT_PUBLIC_SUPABASE_URL", PROJECT_ORIGIN], ["NEXT_PUBLIC_SUPABASE_ANON_KEY", jwt("anon")], ...(turnstile ? [["NEXT_PUBLIC_TURNSTILE_SITE_KEY", PUBLIC.NEXT_PUBLIC_TURNSTILE_SITE_KEY]] : [])];
      const expected = values.flatMap(([key, value]) => ["preview", "development", "production"].map((environment) => ({ key, value, environment })));
      f.setSpawn(async () => ({ code: 0, output: `${jwt("service_role")} ${jwt("anon")}` }));
      const result = await f.cli(["--push-public-env"]); assert.equal(result.code, 0, result.stderr);
      assert.deepEqual(result.stdout.trim().split("\n").map(JSON.parse), expected.map(({ key, environment }) => ({ key, environment, exitCode: 0 })));
      assert.deepEqual(f.calls.map((call) => call.args), expected.map(({ key, environment }) => ["--yes", `vercel@${VERCEL_CLI_VERSION}`, "env", "add", key, environment, "--force", ...(turnstile ? ["--scope", PUBLIC.VERCEL_SCOPE] : [])]));
      for (let i = 0; i < expected.length; i += 1) {
        const call = f.calls[i]; assert.equal(call.input, `${expected[i].value}\n`); assert.deepEqual(call.options.stdio, ["pipe", "ignore", "ignore"]);
        assert.deepEqual(call.options.env, { pAtH: "fictional-path", SystemRoot: "C:\\Windows", TEMP: "fictional-temp", NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" });
        for (const [, value] of values) { assert.ok(!JSON.stringify(call.rawArgs).includes(value)); assert.ok(!result.stdout.includes(value)); }
        assert.ok(!JSON.stringify(call).includes(jwt("service_role")));
      }
      assert.equal(f.reads(), 1); assertSafe(result); assertNoWrites(f);
    });
  }
}
for (const index of [0, 1, 5]) {
  test(`public env stops immediately on failed call ${index + 1}`, async (t) => {
    const f = await fixture(t); await linked(f); f.calls.length = 0;
    f.setSpawn(async () => ({ code: f.calls.length === index + 1 ? 17 : 0, output: jwt("service_role") }));
    const result = await expectCode(f, ["--push-public-env"], "PUBLIC_ENV_PROCESS_FAILED"); assert.equal(f.calls.length, index + 1);
    assert.equal(JSON.parse(result.stdout.trim().split("\n").at(-1)).exitCode, 17);
  });
}
test("invalid credentials/loader exceptions block env push and deploy without secret output", async (t) => {
  const f = await fixture(t); await linked(f); f.calls.length = 0; f.ioCalls.length = 0;
  for (const changes of [{ NEXT_PUBLIC_SUPABASE_URL: "https://wrong.supabase.co" }, { NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("service_role") }, { NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon", TEST_REF) }, { SUPABASE_SERVICE_ROLE_KEY: "invalid" }]) {
    f.setCredentials({ ...credentials(), ...changes });
    for (const mode of ["--push-public-env", "--deploy"]) await expectCode(f, [mode], "CREDENTIALS_INVALID");
  }
  f.options.credentialLoader = async () => { throw new Error(jwt("service_role")); };
  await expectCode(f, ["--deploy"], "CREDENTIALS_INVALID"); assert.deepEqual(f.calls, []); assertNoWrites(f);
});
test("generated ignore is the exact default-deny build allowlist with nested exclusions", () => {
  assert.equal(GENERATED_VERCELIGNORE, [
    "/*", ...BUILD_DIRECTORIES.map((name) => `!/${name}`),
    "!/supabase", "/supabase/*", "!/supabase/seed", "/supabase/seed/*",
    "!/supabase/seed/demo-data.mjs", "/supabase/seed/demo-data.mjs/",
    ...BUILD_ROOT_FILES.flatMap((name) => [`!/${name}`, `/${name}/`]),
    "**/.env*", "**/.dev.vars*", "**/node_modules", "**/.next*", "**/artifacts",
    "**/tests", "**/docs", "**/supabase-setup", "**/.twa-*", "**/scripts",
    "**/.vercel", "**/.netlify", "**/.open-next", "**/.cloudflare-build", "**/.wrangler", "**/.git",
  ].join("\n") + "\n");
});
// Independently evaluate this ignore file's anchored and **/ basename globs in order.
// An excluded parent cannot be traversed, even if a descendant has a negation rule.
function ignoredByRules(relative, directory = false) {
  const rules = GENERATED_VERCELIGNORE.trim().split("\n").map((line) => {
    const negate = line.startsWith("!");
    const pattern = negate ? line.slice(1) : line;
    const directoryOnly = pattern.endsWith("/");
    const glob = directoryOnly ? pattern.slice(0, -1) : pattern;
    const nested = glob.startsWith("**/");
    const body = glob.slice(nested ? 3 : 1).replaceAll(".", "\\.").replaceAll("*", "[^/]*");
    return { negate, directoryOnly, expression: new RegExp(`^${nested ? "(?:.*/)?" : ""}${body}$`) };
  });
  const parts = relative.split("/");
  for (let depth = 1; depth <= parts.length; depth += 1) {
    const prefix = parts.slice(0, depth).join("/");
    const isDirectory = depth < parts.length || directory;
    let ignored = false;
    for (const { negate, directoryOnly, expression } of rules) {
      if ((!directoryOnly || isDirectory) && expression.test(prefix)) ignored = !negate;
    }
    if (ignored) return true;
  }
  return false;
}
test("upload calculator agrees with ignore rules for root entries, nested paths and exact-file descendants", () => {
  const paths = [...BUILD_DIRECTORIES, ...BUILD_ROOT_FILES, ...OWNER_FILES, "supabase", "supabase/seed", "supabase/seed/demo-data.mjs", OWNER_MARKER, ".vercel/project.json"];
  for (const name of [...BUILD_DIRECTORIES, ...BUILD_ROOT_FILES, "supabase", "public", "app", "docs", "tests", "scripts", "node_modules", ".vercel", ".env.local", ".dev.vars.bak", ".twa-owned", ".next-smoke", "artifacts", "supabase-setup", ".netlify", ".open-next", ".cloudflare-build", ".wrangler", ".git"]) {
    for (const segment of [name, name.toUpperCase(), `${name}-other`]) {
      for (const prefix of ["", "app/", "public/nested/", "supabase/", "supabase/seed/", "unknown/"]) {
        paths.push(`${prefix}${segment}`, `${prefix}${segment}/child.bin`, `${prefix}${segment}/nested/child.bin`);
      }
    }
  }
  for (const file of [...BUILD_ROOT_FILES, "supabase/seed/demo-data.mjs"]) paths.push(`${file}/child.bin`);
  const directoryEntries = new Set([...BUILD_DIRECTORIES, "supabase", "supabase/seed"]);
  for (const relative of paths) {
    for (const directory of [false, true]) {
      // Wrong-type files at these paths are rejected by preflight, not distinguishable by ignore rules.
      if (!directory && directoryEntries.has(relative)) continue;
      assert.equal(ignoredForUpload(relative, directory), ignoredByRules(relative, directory), `${relative} (directory=${directory})`);
    }
  }
});
test("upload matcher allows only build entries, is case-sensitive and retains per-entry exclusions", () => {
  for (const relative of [...BUILD_ROOT_FILES, ...BUILD_DIRECTORIES.map((name) => `${name}/nested/input`), "supabase/seed/demo-data.mjs", "app/DOCS/file", "public/SCRIPTS/file"]) assert.equal(ignoredForUpload(relative), false, relative);
  for (const relative of [...OWNER_FILES, "DOCS/file", "SCRIPTS/file", "APP/page.tsx", "Supabase/seed/demo-data.mjs", "supabase/seed/DEMO-DATA.MJS", "app/nested/.env.local", "public/.dev.vars.backup", "app/node_modules/pkg/a", "app/.next/server/a", "app/artifacts/a", "app/tests/a", "app/docs/a", "app/supabase-setup/a", "app/.twa-file", "app/scripts/a", ".vercel/project.json", "package.json/child", "supabase/seed/demo-data.mjs/child"]) assert.equal(ignoredForUpload(relative), true, relative);
});
for (const [label, value] of [["service key", jwt("service_role")], ["TEST ref", TEST_REF]]) {
  for (const relative of ["app/a.tsx", "public/font.bin", "supabase/seed/demo-data.mjs", "app/DOCS/file", "styles/nested/style.css", "types/a.d.ts", "package.json"]) {
    test(`fresh deploy scan rejects ${label} in ${relative}, including binary bytes`, async (t) => {
      const f = await fixture(t); await linked(f); f.calls.length = 0; f.ioCalls.length = 0;
      await f.stagePut(relative, Buffer.concat([Buffer.from([0, 255]), Buffer.from(value)]));
      const result = await expectCode(f, ["--deploy"], "UPLOAD_SCAN_FAILED"); assert.equal(result.stdout, ""); assert.deepEqual(f.calls, []); assertNoWrites(f);
    });
  }
}
for (const relative of [".env.production", "nested/.dev.vars.backup", "node_modules/pkg/.ENV.local", "docs/.dev.vars"]) {
  test(`env filename ${relative} blocks deploy even under ignored material`, async (t) => {
    const f = await fixture(t); await linked(f); f.calls.length = 0; await f.stagePut(relative, "forbidden");
    await expectCode(f, ["--deploy"], "STAGE_ENV_FILE_FOUND"); assert.deepEqual(f.calls, []);
  });
}
for (const platform of ["win32", "linux"]) {
  test(`deploy uploads source, prints only URL and rescans every invocation (${platform})`, async (t) => {
    const f = await fixture(t, { platform }); await linked(f); f.calls.length = 0; f.ioCalls.length = 0;
    const ignored = [...OWNER_FILES, "tests/private.bin", "docs/private.bin", "scripts/private.bin", "node_modules/pkg/a", ".twa-local", "unexpected/nested/file", "DOCS/file", "new.bin"];
    for (const relative of ignored) await f.stagePut(relative, `${jwt("service_role")} ${TEST_REF}`);
    const allowed = ["app/page.tsx", "public/nested/font.bin", "supabase/seed/demo-data.mjs", "package.json"];
    for (const relative of allowed) await f.stagePut(relative, "safe build input");
    assert.deepEqual(await scanUpload(f.options.fs, jwt("service_role")), { files: allowed.length, passed: true });
    for (const relative of ignored) {
      assert.equal(ignoredByRules(relative), true, `${relative} must not be uploaded`);
      assert.ok(!f.ioCalls.some(([name, file]) => name === "readFile" && file === path.win32.join(STAGE_ROOT, relative)), `${relative} is outside the upload scan`);
    }
    const result = await f.cli(["--deploy"]); assert.equal(result.code, 0, result.stderr); assert.equal(result.stdout, `${URL}\n`); assert.equal(result.stderr, "");
    const call = f.calls[0]; assert.deepEqual(call.args, ["--yes", `vercel@${VERCEL_CLI_VERSION}`, "deploy", "--yes", "--target=preview", "--scope", PUBLIC.VERCEL_SCOPE]);
    assert.deepEqual(call.options.stdio, ["ignore", "pipe", "ignore"]);
    assert.deepEqual(call.options.env, { pAtH: "fictional-path", SystemRoot: "C:\\Windows", TEMP: "fictional-temp", NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" });
    assert.ok(!JSON.stringify(call).includes(jwt("service_role"))); assertNoWrites(f); assertSafe(result);
    await f.stagePut("app/new.bin", TEST_REF); await expectCode(f, ["--deploy"], "UPLOAD_SCAN_FAILED"); assert.equal(f.calls.length, 1); assert.equal(f.reads(), 2);
  });
}
test("deploy requires marker, link, exact generated ignore and no vercel.json", async (t) => {
  const f = await fixture(t); await expectCode(f, ["--deploy"], "STAGE_MISSING"); await synced(f); await expectCode(f, ["--deploy"], "LINK_MISSING");
  await linked(f); f.calls.length = 0;
  await fs.unlink(f.stagePath(".vercelignore")); await expectCode(f, ["--deploy"], "IGNORE_MISSING");
  await f.stagePut(".vercelignore", `${GENERATED_VERCELIGNORE}app\n`); await expectCode(f, ["--deploy"], "IGNORE_INVALID");
  await f.stagePut(".vercelignore", GENERATED_VERCELIGNORE); await f.stagePut("vercel.json", "{}"); await expectCode(f, ["--deploy"], "CONFIG_UNEXPECTED");
  await fs.unlink(f.stagePath("vercel.json")); await f.stagePut(OWNER_MARKER, "{}"); await expectCode(f, ["--deploy"], "STAGE_OWNER_INVALID"); assert.deepEqual(f.calls, []);
});
test("links in uploaded and ignored stage subtrees stop deploy before reading their content", async (t) => {
  const f = await fixture(t); await linked(f); f.calls.length = 0;
  const stat = f.options.fs.lstat;
  for (const relative of ["app/unsafe", "node_modules/pkg/unsafe", "docs/unsafe"]) {
    await f.stagePut(relative, "mocked link"); const target = path.win32.join(STAGE_ROOT, relative);
    f.options.fs.lstat = async (file, ...args) => file === target ? linkStat : stat(file, ...args);
    await expectCode(f, ["--deploy"], "UNSAFE_FILESYSTEM_ENTRY");
  }
  assert.deepEqual(f.calls, []);
});
test("process errors, interruptions, stdin errors and unsafe deployment stdout are sanitized", async (t) => {
  const f = await fixture(t); await linked(f); f.calls.length = 0;
  for (const [result, code] of [
    [{ code: 9, output: jwt("service_role") }, "DEPLOY_PROCESS_FAILED"], [{ code: null }, "PROCESS_INTERRUPTED"],
    [{ code: 0, output: jwt("service_role") }, "DEPLOY_OUTPUT_INVALID"], [{ code: 0, output: `${URL}\n${URL}` }, "DEPLOY_OUTPUT_INVALID"],
    [{ code: 0, output: "x".repeat(1024 * 1024 + 1) }, "PROCESS_OUTPUT_TOO_LARGE"],
  ]) { f.setSpawn(async () => result); await expectCode(f, ["--deploy"], code); }
  f.setSpawn(async () => { throw new Error(jwt("service_role")); }); await expectCode(f, ["--deploy"], "PROCESS_START_FAILED");
  f.setSpawn(async (call, child) => { child.stdin.emit("error", new Error(jwt("service_role"))); return { code: 0 }; }); await expectCode(f, ["--push-public-env"], "PROCESS_STDIN_FAILED");
  f.setSpawn(async (call, child) => { child.stdout.emit("error", new Error(jwt("service_role"))); return { code: 0 }; }); await expectCode(f, ["--deploy"], "PROCESS_OUTPUT_FAILED");
  f.options.fs.lstat = async () => { throw new Error(jwt("service_role")); }; await expectCode(f, ["--sync"], "FILESYSTEM_OPERATION_FAILED");
});
test("deploy URL parser requires exactly one strict vercel.app URL", () => {
  assert.equal(parseDeployOutput(`  ${URL}\n`), URL);
  for (const value of [null, "", `log\n${URL}`, `${URL}\n${URL}`, `${URL}/`, "http://a.vercel.app", "https://A.vercel.app", "https://-a.vercel.app", "https://a-.vercel.app", "https://user@a.vercel.app", "https://a.b.vercel.app", "https://a.vercel.app?x=1", "https://a.vercel.app.evil.org", `https://${"x".repeat(64)}.vercel.app`, `\u001b[32m${URL}`]) assert.throws(() => parseDeployOutput(value), { code: "DEPLOY_OUTPUT_INVALID" });
});
