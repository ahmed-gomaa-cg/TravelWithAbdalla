import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import {
  STAGE_ROOT, WORKER_NAME, PRODUCTION_ORIGIN, OWNER_MARKER, TEST_REF, PUBLIC_CONFIG_FILE,
  parseArguments, validateStagePath, constructEnvironment, runCli, createStageConfig, validateStageConfig,
} from "../scripts/prepare-prod-stage.mjs";
import {
  APPROVED_CREDENTIALS_FILE, PROJECT_REF, PROJECT_ORIGIN, parseCredentialsEnv,
} from "../scripts/verify-production-readonly.mjs";

import { CLIENT_FILE, TOKEN_FILE, GMAIL_SEND_SCOPE, MAX_FILE_BYTES } from "../scripts/authorize-gmail-local.mjs";

const NOW = 1_800_000_000_000;
const PUBLIC_CONFIG = {
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0xFictional_public_site_key",
  EMAIL_PROVIDER: "gmail",
  GMAIL_SENDER_EMAIL: "fictional.sender@gmail.com",
};
const GMAIL_VALUES = ["123456789-fictional.apps.googleusercontent.com", "fictional-client-secret", "fictional-refresh-token"];
function clientDocument() {
  return { installed: {
    client_id: GMAIL_VALUES[0], client_secret: GMAIL_VALUES[1],
    auth_uri: "https://accounts.google.com/o/oauth2/auth", token_uri: "https://oauth2.googleapis.com/token",
    redirect_uris: ["http://localhost"],
  } };
}
function tokenDocument(overrides = {}) {
  return { version: 1, client_id: GMAIL_VALUES[0], refresh_token: GMAIL_VALUES[2],
    scope: GMAIL_SEND_SCOPE, created_at: new Date(NOW).toISOString(), testOnly: true, ...overrides };
}
const MUTATIONS = ["writeFile", "mkdir", "unlink", "rmdir"];
function assertNoWrites(f) { assert.ok(!f.ioCalls.some(([name]) => MUTATIONS.includes(name))); }
function jwt(role, ref = PROJECT_REF) {
  return ["eyJhbGciOiJIUzI1NiJ9", Buffer.from(JSON.stringify({ role, ref, exp: 2_000_000_000 })).toString("base64url"), "fictional_signature"].join(".");
}
function fictionalCredentials(overrides = {}) {
  return parseCredentialsEnv(Object.entries({
    NEXT_PUBLIC_SUPABASE_URL: PROJECT_ORIGIN,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon"),
    SUPABASE_SERVICE_ROLE_KEY: jwt("service_role"),
    ...overrides,
  }).map(([name, value]) => `${name}=${value}`).join("\n"));
}
function collector() {
  let text = "";
  return { write: (chunk) => { text += String(chunk); }, text: () => text };
}
const directoryStat = { isSymbolicLink: () => false, isDirectory: () => true, isFile: () => false };

async function fixture(t, overrides = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "twa-prod-tooling-"));
  // Verify the resolved cleanup target is exactly the temp fixture we created.
  t.after(async () => {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith("twa-prod-tooling-"));
    await fs.rm(root, { recursive: true, force: true });
  });
  const source = path.join(root, "workspace");
  const stage = path.join(root, "stage");
  const external = new Map([
    [PUBLIC_CONFIG_FILE, path.join(root, "public.json")],
    [CLIENT_FILE, path.join(root, "client.json")],
    [TOKEN_FILE, path.join(root, "token.json")],
  ]);
  await fs.mkdir(source);
  const calls = [];
  const ioCalls = [];
  let credentialReads = 0;
  let randomCalls = 0;
  let currentCredentials = fictionalCredentials();
  const sourcePath = (...parts) => path.join(source, ...parts);
  const stagePath = (...parts) => path.join(stage, ...parts);
  const ancestors = new Set(["E:\\", "E:\\ZadLoop"]);
  for (let ancestor = path.dirname(source); ; ancestor = path.dirname(ancestor)) {
    ancestors.add(ancestor); // Synthetic source ancestors: no reads outside the temp fixture.
    if (ancestor === path.dirname(ancestor)) break;
  }
  function translate(file) {
    assert.notEqual(file, APPROVED_CREDENTIALS_FILE, "real credential I/O is forbidden");
    if (external.has(file)) return external.get(file);
    if (file === STAGE_ROOT) return stage;
    if (file.startsWith(`${STAGE_ROOT}\\`)) return path.join(stage, ...file.slice(STAGE_ROOT.length + 1).split("\\"));
    const relative = path.relative(source, file);
    assert.ok(relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative)), `outside fictional source: ${file}`);
    return file;
  }
  const injectedFS = {};
  for (const name of ["lstat", "open", "readFile", "writeFile", "mkdir", "readdir", "rmdir", "unlink", "realpath"]) {
    injectedFS[name] = async (file, ...args) => {
      ioCalls.push([name, file]);
      if (ancestors.has(file)) {
        if (name === "lstat") return directoryStat;
        if (name === "realpath") return file;
        assert.fail("ancestor must not be changed");
      }
      const translated = translate(file);
      const result = await fs[name](translated, ...args);
      if (name === "realpath" && (file === STAGE_ROOT || file.startsWith(`${STAGE_ROOT}\\`))) {
        const rel = path.relative(stage, result);
        if (rel.startsWith("..") || path.isAbsolute(rel)) return "E:\\elsewhere";
        return rel ? path.win32.join(STAGE_ROOT, ...rel.split(path.sep)) : STAGE_ROOT;
      }
      return result;
    };
  }
  let spawnBehavior = async (call) => {
    if (call.command === "npm" && call.args[0] === "ci") await fs.mkdir(stagePath("node_modules"), { recursive: true });
    if (call.command === "npm" && call.args[0] === "run") {
      await fs.mkdir(stagePath(".cloudflare-build", ".open-next"), { recursive: true });
      await fs.writeFile(stagePath(".cloudflare-build", ".open-next", "worker.js"), "fictional safe worker");
    }
    return 0;
  };
  function fakeSpawn(executable, args, options) {
    assert.equal(options.cwd, STAGE_ROOT);
    assert.equal(options.shell, false);
    assert.deepEqual(options.stdio.slice(1), ["ignore", "ignore"]);
    const windows = executable === "cmd.exe";
    const words = windows ? args[3].split(" ") : [executable, ...args];
    if (windows) assert.deepEqual(args.slice(0, 3), ["/d", "/s", "/c"]);
    const call = { executable, rawArgs: args, command: words[0], args: words.slice(1), options, input: undefined };
    calls.push(call);
    const child = new EventEmitter();
    child.stdin = new EventEmitter();
    child.stdin.end = (input) => { call.input = input; };
    setImmediate(async () => {
      try { child.emit("close", await spawnBehavior(call)); }
      catch (error) { child.emit("error", error); }
    });
    return child;
  }
  const options = {
    fs: injectedFS, workspaceRoot: source, spawn: fakeSpawn, platform: "win32",
    now: () => NOW, stdin: { isTTY: true },
    credentialLoader: async (io, now) => {
      assert.equal(io, injectedFS);
      assert.equal(now, NOW);
      credentialReads += 1;
      return currentCredentials;
    },
    random: (size) => { randomCalls += 1; assert.equal(size, 32); return Buffer.alloc(32, 0xab); },
    environment: {
      Path: "fictional-path", SystemRoot: "C:\\Windows", ComSpec: "C:\\Windows\\System32\\cmd.exe", TEMP: "fictional-temp",
      SUPABASE_SERVICE_ROLE_KEY: "inherited-secret", NEXT_PUBLIC_SUPABASE_URL: "test-url",
      RESEND_API_KEY: "resend-secret", TURNSTILE_SECRET_KEY: "turnstile-secret", GMAIL_CLIENT_SECRET: "gmail-secret",
      BOOKING_VIEW_SECRET: "old-secret", NODE_OPTIONS: "--require evil", npm_config_registry: "bad-registry",
    },
    ...overrides,
  };
  async function cli(flags) {
    const stdout = collector();
    const stderr = collector();
    const code = await runCli(flags, { ...options, stdout, stderr });
    return { code, stdout: stdout.text(), stderr: stderr.text() };
  }
  async function put(relative, text = "fixture") {
    const file = sourcePath(relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
  }
  async function stagePut(relative, text = "fixture") {
    const file = stagePath(relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
  }
  return {
    root, source, stage, options, calls, ioCalls, cli, put, stagePut, sourcePath, stagePath,
    reads: () => credentialReads, randomCalls: () => randomCalls,
    setCredentials: (value) => { currentCredentials = value; },
    setSpawn: (value) => { spawnBehavior = value; },
    externalPut: (file, value) => fs.writeFile(external.get(file), typeof value === "string" || Buffer.isBuffer(value) ? value : JSON.stringify(value)),
    gmailFiles: async () => {
      await fs.writeFile(external.get(CLIENT_FILE), JSON.stringify(clientDocument()));
      await fs.writeFile(external.get(TOKEN_FILE), JSON.stringify(tokenDocument()));
    },
    readConfig: async () => JSON.parse(await fs.readFile(stagePath("wrangler.jsonc"), "utf8")),
  };
}
function assertSafeOutput(result, extra = []) {
  const text = result.stdout + result.stderr;
  for (const value of [jwt("service_role"), "ab".repeat(32), "inherited-secret", "resend-secret", "gmail-secret", ...GMAIL_VALUES, ...extra]) {
    assert.ok(!text.includes(value), "secret must not be logged");
  }
}
async function expectCode(f, flags, errorCode) {
  const result = await f.cli(flags);
  assert.equal(result.code, 1);
  assert.equal(JSON.parse(result.stderr).errorCode, errorCode);
  assertSafeOutput(result);
  return result;
}

test("fresh import is side-effect-free and exposes testable helpers", async () => {
  const imported = await import("../scripts/prepare-prod-stage.mjs?import-only=1");
  assert.equal(typeof imported.runCli, "function");
  assert.equal(typeof imported.syncStage, "function");
  assert.equal(typeof imported.buildStage, "function");
  assert.equal(typeof imported.pushSecrets, "function");
});

test("production origin is exact and used by the generated stage config", () => {
  assert.equal(PRODUCTION_ORIGIN, "https://travel-with-abdallah.travelwithabdalla.workers.dev");
  const config = createStageConfig({ origin: PROJECT_ORIGIN, anonKey: jwt("anon") });
  assert.equal(config.vars.NEXT_PUBLIC_SITE_URL, PRODUCTION_ORIGIN);
});

test("offline plan uses fixed constants and performs no dependency I/O", async () => {
  const forbidden = new Proxy({}, { get() { throw new Error("unexpected I/O"); } });
  const stdout = collector();
  const stderr = collector();
  assert.equal(await runCli([], {
    fs: forbidden, spawn: () => assert.fail("spawn"), credentialLoader: () => assert.fail("credentials"),
    random: () => assert.fail("random"), now: () => assert.fail("clock"), stdout, stderr,
  }), 0);
  const plan = JSON.parse(stdout.text());
  assert.equal(plan.stage, STAGE_ROOT);
  assert.equal(plan.worker, WORKER_NAME);
  assert.equal(plan.productionOrigin, PRODUCTION_ORIGIN);
  assert.equal(plan.credentialsFile, APPROVED_CREDENTIALS_FILE);
  assert.equal(plan.optionalPublicConfigFile, PUBLIC_CONFIG_FILE);
  assert.equal(plan.gmailClientFile, CLIENT_FILE);
  assert.equal(plan.gmailTokenFile, TOKEN_FILE);
  const commands = plan.orderedLiveSteps.map((step) => step.command);
  assert.ok(commands.includes("node scripts/prepare-prod-stage.mjs --push-gmail-secrets"));
  assert.ok(commands.includes("node scripts/prepare-prod-stage.mjs --push-turnstile-secret"));
  assert.equal(plan.workersDevDefault, false);
  assert.equal(plan.liveStepsExecuted, false);
  assert.equal(plan.orderedLiveSteps[0].command, "node scripts/prepare-prod-stage.mjs --sync");
  assert.equal(stderr.text(), "");
});

test("unknown, duplicate, conflicting and misplaced flags fail before any I/O", async () => {
  const invalid = [
    ["--wat"], ["--sync", "--sync"], ["--build", "--build"], ["--push-secrets", "--push-secrets"],
    ["--sync", "--enable-workers-dev", "--enable-workers-dev"], ["--sync", "--build"],
    ["--sync", "--push-secrets"], ["--build", "--push-secrets"], ["--enable-workers-dev"],
    ["--build", "--enable-workers-dev"], ["--push-secrets", "--enable-workers-dev"],
    ["--stage", STAGE_ROOT], ["--sync=1"],
  ];
  const modes = ["--sync", "--build", "--push-secrets", "--push-gmail-secrets", "--push-turnstile-secret"];
  for (const mode of modes) {
    invalid.push([mode, mode]);
    if (mode !== "--sync") invalid.push([mode, "--enable-workers-dev"]);
    for (const other of modes) if (mode !== other) invalid.push([mode, other]);
  }
  for (const flags of invalid) {
    const stderr = collector();
    assert.equal(await runCli(flags, {
      fs: new Proxy({}, { get() { assert.fail("I/O before argument validation"); } }),
      credentialLoader: () => assert.fail("secret read"), stderr,
    }), 1);
    assert.equal(JSON.parse(stderr.text()).errorCode, "INVALID_ARGUMENTS");
  }
  assert.deepEqual(parseArguments(["--enable-workers-dev", "--sync"]), { mode: "sync", enableWorkersDev: true });
});

test("stage path rejects overrides and traversal", () => {
  assert.equal(validateStagePath(STAGE_ROOT), STAGE_ROOT);
  for (const file of ["E:\\other", "E:\\ZadLoop\\..\\ZadLoop\\TravelWithAbdalla-prod-stage", ".", `${STAGE_ROOT}\\child`, ` ${STAGE_ROOT}`]) {
    assert.throws(() => validateStagePath(file), { code: "STAGE_PATH_REJECTED" });
  }
});

test("sync creates marker, excludes sensitive/generated entries at every depth, generates PROD-only config", async (t) => {
  const f = await fixture(t);
  await f.put("app/page.tsx", "public source");
  await f.put("package.json", '{"type":"module"}');
  await f.put("wrangler.jsonc", TEST_REF);
  for (const name of ["node_modules", ".next", ".cloudflare-build", ".open-next", ".wrangler", "artifacts", ".git", ".env", ".env.local", ".env.production", ".dev.vars", ".dev.vars.production"]) {
    await f.put(`${name}/do-not-copy`, "excluded");
    await f.put(`nested/${name}/do-not-copy`, "excluded");
  }
  const result = await f.cli(["--sync"]);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { copied: 3, updated: 0, removed: 0, unchanged: 0 });
  assert.equal(f.reads(), 1);
  assert.deepEqual(f.calls, []);
  assert.equal(await fs.readFile(f.stagePath("app/page.tsx"), "utf8"), "public source");
  assert.ok(await fs.stat(f.stagePath(OWNER_MARKER)));
  assert.deepEqual(await fs.readdir(f.stagePath("nested")), []);
  const config = await f.readConfig();
  assert.equal(config.name, WORKER_NAME);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.vars.NEXT_PUBLIC_SITE_URL, PRODUCTION_ORIGIN);
  assert.equal(config.vars.NEXT_PUBLIC_SUPABASE_URL, PROJECT_ORIGIN);
  assert.equal(config.vars.NEXT_PUBLIC_SUPABASE_ANON_KEY, jwt("anon"));
  assert.deepEqual(config.compatibility_flags, ["nodejs_compat", "global_fetch_strictly_public"]);
  assert.equal(config.compatibility_date, "2026-10-30");
  assert.deepEqual(config.assets, { directory: ".cloudflare-build/.open-next/assets", binding: "ASSETS" });
  assert.deepEqual(config.images, { binding: "IMAGES" });
  assert.equal(config.main, ".cloudflare-build/.open-next/worker.js");
  for (const name of ["NEXT_PUBLIC_TURNSTILE_SITE_KEY", "TURNSTILE_BYPASS_FOR_LOCAL_TESTING", "EMAIL_FROM"]) assert.equal(config.vars[name], "");
  assert.equal(config.vars.VERCEL_ENV, "production");
  assert.ok(!Object.hasOwn(config.vars, "EMAIL_PROVIDER"));
  assert.ok(!Object.hasOwn(config.vars, "GMAIL_SENDER_EMAIL"));
  assert.ok(!JSON.stringify(config).includes(TEST_REF));
  assert.ok(!JSON.stringify(config).includes("travel-with-abdallah-test"));
  assert.ok(!JSON.stringify(config).includes(jwt("service_role")));
  assertSafeOutput(result, [jwt("anon"), PROJECT_ORIGIN]);
});

test("sync hashes files, removes stale entries, preserves generated/dependency subtrees and marker", async (t) => {
  const f = await fixture(t);
  await f.put("same.txt", "same");
  await f.put("changed.txt", "before");
  await f.put("old/sub.txt", "old");
  assert.equal((await f.cli(["--sync"])).code, 0);
  const marker = await fs.readFile(f.stagePath(OWNER_MARKER));
  await f.put("changed.txt", "after!"); // Same length; timestamps/size are insufficient.
  await f.put("new.txt", "new");
  await fs.unlink(f.sourcePath("old/sub.txt"));
  await fs.rmdir(f.sourcePath("old"));
  for (const name of ["node_modules", ".cloudflare-build", ".wrangler", "orphan/node_modules"]) await f.stagePut(`${name}/keep.bin`, "keep");
  await f.stagePut(".env.local", "stale fixture env");
  const result = await f.cli(["--sync"]);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { copied: 1, updated: 1, removed: 2, unchanged: 2 });
  assert.equal(await fs.readFile(f.stagePath("changed.txt"), "utf8"), "after!");
  assert.equal(await fs.readFile(f.stagePath("same.txt"), "utf8"), "same");
  assert.deepEqual(await fs.readFile(f.stagePath(OWNER_MARKER)), marker);
  for (const name of ["node_modules", ".cloudflare-build", ".wrangler", "orphan/node_modules"]) assert.equal(await fs.readFile(f.stagePath(`${name}/keep.bin`), "utf8"), "keep");
  await assert.rejects(fs.stat(f.stagePath("old")), { code: "ENOENT" });
  assert.equal((await f.cli(["--sync", "--enable-workers-dev"])).code, 0);
  assert.equal((await f.readConfig()).workers_dev, true);
  assert.equal((await f.cli(["--sync"])).code, 0);
  assert.equal((await f.readConfig()).workers_dev, false);
});

test("sync supports file/directory replacements without recursive deletion", async (t) => {
  const f = await fixture(t);
  await f.put("file-to-dir", "old");
  await f.put("dir-to-file/child", "old");
  assert.equal((await f.cli(["--sync"])).code, 0);
  await fs.unlink(f.sourcePath("file-to-dir"));
  await f.put("file-to-dir/new-child", "new");
  await fs.unlink(f.sourcePath("dir-to-file/child"));
  await fs.rmdir(f.sourcePath("dir-to-file"));
  await f.put("dir-to-file", "new-file");
  const result = await f.cli(["--sync"]);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(await fs.readFile(f.stagePath("dir-to-file"), "utf8"), "new-file");
  assert.equal(await fs.readFile(f.stagePath("file-to-dir/new-child"), "utf8"), "new");
});

test("existing unowned or corrupt stage is never adopted or modified", async (t) => {
  const f = await fixture(t);
  await f.stagePut("unrelated.txt", "leave alone");
  await expectCode(f, ["--sync"], "STAGE_OWNER_MISSING");
  assert.equal(f.reads(), 0);
  assert.deepEqual(await fs.readdir(f.stage), ["unrelated.txt"]);
  await f.stagePut(OWNER_MARKER, '{"worker":"someone-else"}');
  await expectCode(f, ["--sync"], "STAGE_OWNER_INVALID");
  assert.equal(await fs.readFile(f.stagePath("unrelated.txt"), "utf8"), "leave alone");
});

test("stage root, ancestors, realpath mismatches and non-excluded source junctions fail closed", async (t) => {
  const f = await fixture(t);
  const realLstat = f.options.fs.lstat;
  const linkStat = { ...directoryStat, isSymbolicLink: () => true };
  f.options.fs.lstat = async (file) => file === STAGE_ROOT ? linkStat : realLstat(file);
  await expectCode(f, ["--sync"], "STAGE_ROOT_UNSAFE");
  f.options.fs.lstat = async (file) => file === "E:\\ZadLoop" ? linkStat : realLstat(file);
  await expectCode(f, ["--sync"], "STAGE_ANCESTOR_UNSAFE");
  f.options.fs.lstat = realLstat;
  const realRealpath = f.options.fs.realpath;
  f.options.fs.realpath = async (file) => file === "E:\\ZadLoop" ? "E:\\redirected" : realRealpath(file);
  await expectCode(f, ["--sync"], "STAGE_REALPATH_MISMATCH");
  f.options.fs.realpath = realRealpath;
  await f.put("junction/child.txt");
  f.options.fs.lstat = async (file) => file === f.sourcePath("junction") ? linkStat : realLstat(file);
  await expectCode(f, ["--sync"], "UNSAFE_FILESYSTEM_ENTRY");
  assert.equal(f.reads(), 0);
  assert.deepEqual(f.calls, []);
});

test("excluded source symlinks are skipped without inspection; destination junctions are refused", async (t) => {
  const f = await fixture(t);
  await f.put(".env.local", "not read");
  await f.put("nested/node_modules/test", "not read");
  const realLstat = f.options.fs.lstat;
  f.options.fs.lstat = async (file) => {
    if (file === f.sourcePath(".env.local") || file === f.sourcePath("nested/node_modules")) assert.fail("excluded entry inspected");
    return realLstat(file);
  };
  assert.equal((await f.cli(["--sync"])).code, 0);
  await f.stagePut("destination-link/child");
  f.options.fs.lstat = async (file) => file === path.win32.join(STAGE_ROOT, "destination-link")
    ? { ...directoryStat, isSymbolicLink: () => true } : realLstat(file);
  await expectCode(f, ["--sync"], "UNSAFE_FILESYSTEM_ENTRY");
});

test("invalid credentials use reviewed validation and cannot create a stage", async (t) => {
  const f = await fixture(t);
  for (const overrides of [
    { NEXT_PUBLIC_SUPABASE_URL: "https://wrong.supabase.co" },
    { NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon", TEST_REF) },
    { NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("service_role") },
    { SUPABASE_SERVICE_ROLE_KEY: "fictional-not-a-jwt" },
  ]) {
    f.setCredentials(fictionalCredentials(overrides));
    await expectCode(f, ["--sync"], "CREDENTIALS_INVALID");
  }
  await assert.rejects(fs.stat(f.stage), { code: "ENOENT" });
  assert.deepEqual(f.calls, []);
});

test("env files under retained build/cache trees fail sync verification (node_modules excepted)", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.cli(["--sync"])).code, 0);
  await f.stagePut("node_modules/fixture/.env", "allowed dependency fixture");
  assert.equal((await f.cli(["--sync"])).code, 0);
  await f.stagePut(".cloudflare-build/nested/.dev.vars.backup", "forbidden fixture");
  await expectCode(f, ["--sync"], "STAGE_ENV_FILE_FOUND");
});

test("build requires marker and exact generated config before any process", async (t) => {
  const f = await fixture(t);
  await expectCode(f, ["--build"], "STAGE_MISSING");
  assert.equal((await f.cli(["--sync"])).code, 0);
  await fs.unlink(f.stagePath("wrangler.jsonc"));
  await expectCode(f, ["--build"], "CONFIG_MISSING");
  assert.deepEqual(f.calls, []);
  assert.equal((await f.cli(["--sync"])).code, 0);
  const original = await f.readConfig();
  for (const mutate of [
    (config) => { config.vars.RESEND_API_KEY = "fake-secret"; },
    (config) => { config.vars.NEXT_PUBLIC_SUPABASE_URL = `https://${TEST_REF}.supabase.co`; },
    (config) => { config.name = "travel-with-abdallah-test"; },
    (config) => { config.vars.EXTRA = "unexpected"; },
    (config) => { config.vars.NEXT_PUBLIC_SUPABASE_ANON_KEY = jwt("anon", "wrong"); },
  ]) {
    const config = structuredClone(original);
    mutate(config);
    await f.stagePut("wrangler.jsonc", JSON.stringify(config));
    const result = await f.cli(["--build"]);
    assert.equal(result.code, 1);
    assert.match(JSON.parse(result.stderr).errorCode, /^CONFIG_/);
  }
  assert.deepEqual(f.calls, []);
});

test("build installs missing dependencies, forwards only OS/public vars and scans every output file", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.cli(["--sync"])).code, 0);
  const result = await f.cli(["--build"]);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { files: 1, passed: true });
  assert.equal(f.calls.length, 2);
  assert.deepEqual(f.calls[0].args, ["ci", "--include=dev"]);
  assert.deepEqual(f.calls[1].args, ["run", "build:cloudflare"]);
  const buildEnv = f.calls[1].options.env;
  assert.equal(buildEnv.Path, "fictional-path");
  assert.equal(buildEnv.SystemRoot, "C:\\Windows");
  assert.equal(buildEnv.NODE_ENV, "production");
  assert.equal(buildEnv.NEXT_TELEMETRY_DISABLED, "1");
  assert.equal(buildEnv.NEXT_PUBLIC_SUPABASE_URL, PROJECT_ORIGIN);
  assert.equal(buildEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY, jwt("anon"));
  for (const name of ["SUPABASE_SERVICE_ROLE_KEY", "RESEND_API_KEY", "TURNSTILE_SECRET_KEY", "GMAIL_CLIENT_SECRET", "BOOKING_VIEW_SECRET", "NODE_OPTIONS", "npm_config_registry"]) {
    for (const call of f.calls) assert.ok(!Object.hasOwn(call.options.env, name));
  }
  assert.ok(!Object.hasOwn(f.calls[0].options.env, "NEXT_PUBLIC_SUPABASE_ANON_KEY"));
  assertSafeOutput(result);
  const second = await f.cli(["--build"]);
  assert.equal(second.code, 0);
  assert.equal(f.calls.length, 3, "existing node_modules avoids another npm ci");
});

for (const [label, forbidden] of [["service-role value", jwt("service_role")], ["TEST ref", TEST_REF]]) {
  test(`build scans binary assets for ${label} without logging matches or paths`, async (t) => {
    const f = await fixture(t);
    assert.equal((await f.cli(["--sync"])).code, 0);
    await fs.mkdir(f.stagePath("node_modules"));
    f.setSpawn(async () => {
      await f.stagePut(".cloudflare-build/a.js", "safe");
      await f.stagePut(".cloudflare-build/deep/secret-named-file.bin", Buffer.concat([Buffer.from([0, 255]), Buffer.from(forbidden), Buffer.from([0])]));
      await f.stagePut(".cloudflare-build/z.map", "safe map");
      return 0;
    });
    const result = await expectCode(f, ["--build"], "BUILD_SCAN_FAILED");
    assert.deepEqual(JSON.parse(result.stdout), { files: 3, passed: false });
    assertSafeOutput(result, [forbidden, "secret-named-file"]);
  });
}

test("build rejects env files and unsafe output links instead of following them", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.cli(["--sync"])).code, 0);
  await f.stagePut(".env.production", "fixture");
  await expectCode(f, ["--build"], "STAGE_ENV_FILE_FOUND");
  assert.deepEqual(f.calls, []);
  await fs.unlink(f.stagePath(".env.production"));
  f.setSpawn(async (call) => {
    if (call.args[0] === "ci") await fs.mkdir(f.stagePath("node_modules"));
    else await f.stagePut(".cloudflare-build/unsafe-link", "fixture");
    return 0;
  });
  const realLstat = f.options.fs.lstat;
  f.options.fs.lstat = async (file) => file === path.win32.join(STAGE_ROOT, ".cloudflare-build", "unsafe-link")
    ? { ...directoryStat, isSymbolicLink: () => true } : realLstat(file);
  await expectCode(f, ["--build"], "UNSAFE_FILESYSTEM_ENTRY");
});

test("npm failures stop the build with stable codes and no raw child errors", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.cli(["--sync"])).code, 0);
  f.setSpawn(async () => 17);
  await expectCode(f, ["--build"], "NPM_CI_FAILED");
  assert.equal(f.calls.length, 1);
  await fs.mkdir(f.stagePath("node_modules"));
  await expectCode(f, ["--build"], "BUILD_PROCESS_FAILED");
  f.setSpawn(async () => { throw new Error(jwt("service_role")); });
  await expectCode(f, ["--build"], "PROCESS_START_FAILED");
});

test("push sends exactly two secret values through stdin, never args/env/disk/logs", async (t) => {
  const f = await fixture(t);
  await expectCode(f, ["--push-secrets"], "STAGE_MISSING");
  assert.equal(f.reads(), 0);
  assert.equal((await f.cli(["--sync"])).code, 0);
  f.ioCalls.length = 0;
  f.setSpawn(async () => 0);
  const result = await f.cli(["--push-secrets"]);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(result.stdout.trim().split("\n").map((line) => JSON.parse(line)), [
    { name: "SUPABASE_SERVICE_ROLE_KEY", exitCode: 0 }, { name: "BOOKING_VIEW_SECRET", exitCode: 0 },
  ]);
  assert.equal(f.randomCalls(), 1);
  assert.equal(f.calls.length, 2);
  assert.deepEqual(f.calls[0].args, ["wrangler", "secret", "put", "SUPABASE_SERVICE_ROLE_KEY", "--name", WORKER_NAME]);
  assert.deepEqual(f.calls[1].args, ["wrangler", "secret", "put", "BOOKING_VIEW_SECRET", "--name", WORKER_NAME]);
  assert.equal(f.calls[0].input, `${jwt("service_role")}\n`);
  assert.equal(f.calls[1].input, `${"ab".repeat(32)}\n`);
  for (const call of f.calls) {
    assert.ok(!JSON.stringify(call.rawArgs).includes(jwt("service_role")));
    assert.ok(!JSON.stringify(call.options.env).includes(jwt("service_role")));
    assert.ok(!JSON.stringify(call.options.env).includes("ab".repeat(32)));
    assert.equal(call.options.stdio[0], "pipe");
  }
  assert.ok(!f.ioCalls.some(([name]) => ["writeFile", "mkdir", "unlink", "rmdir"].includes(name)));
  assertSafeOutput(result);
});

test("push refuses tampered config and stage env files before invoking Wrangler", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.cli(["--sync"])).code, 0);
  const config = await f.readConfig();
  config.account_id = "fictional-other-account";
  await f.stagePut("wrangler.jsonc", JSON.stringify(config));
  await expectCode(f, ["--push-secrets"], "CONFIG_INVALID");
  assert.deepEqual(f.calls, []);
  assert.equal((await f.cli(["--sync"])).code, 0);
  await f.stagePut(".dev.vars", "fictional-env");
  await expectCode(f, ["--push-secrets"], "STAGE_ENV_FILE_FOUND");
  assert.deepEqual(f.calls, []);
});

test("source ancestor junctions and canonical-path redirection are refused", async (t) => {
  const f = await fixture(t);
  const originalLstat = f.options.fs.lstat;
  f.options.fs.lstat = async (file) => file === f.root
    ? { ...directoryStat, isSymbolicLink: () => true } : originalLstat(file);
  await expectCode(f, ["--sync"], "SOURCE_ROOT_UNSAFE");
  f.options.fs.lstat = originalLstat;
  const originalRealpath = f.options.fs.realpath;
  f.options.fs.realpath = async (file) => file === f.source ? path.join(f.root, "redirected") : originalRealpath(file);
  await expectCode(f, ["--sync"], "SOURCE_REALPATH_MISMATCH");
  assert.equal(f.reads(), 0);
  assert.deepEqual(f.calls, []);
});

test("secret push failure reports only name/exit code and never pushes the next secret", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.cli(["--sync"])).code, 0);
  f.setSpawn(async () => 23);
  const result = await expectCode(f, ["--push-secrets"], "SECRET_PUSH_FAILED");
  assert.deepEqual(JSON.parse(result.stdout), { name: "SUPABASE_SERVICE_ROLE_KEY", exitCode: 23 });
  assert.equal(f.calls.length, 1);
});

test("raw credential/IO exceptions are reduced to stable codes", async (t) => {
  const f = await fixture(t);
  f.options.credentialLoader = async () => { throw new Error(jwt("service_role")); };
  await expectCode(f, ["--sync"], "CREDENTIALS_INVALID");
  f.options.fs.lstat = async () => { throw new Error(jwt("service_role")); };
  await expectCode(f, ["--sync"], "FILESYSTEM_OPERATION_FAILED");
});

test("environment selection is case-insensitive for Windows OS names, not a full inheritance", () => {
  const env = constructEnvironment({ pAtH: "safe", SystemRoot: "safe-root", SECRET: "no", NODE_OPTIONS: "no", NEXT_PUBLIC_FOO: "no" }, { NEXT_PUBLIC_SITE_URL: PRODUCTION_ORIGIN });
  assert.deepEqual(env, { pAtH: "safe", SystemRoot: "safe-root", NEXT_PUBLIC_SITE_URL: PRODUCTION_ORIGIN, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" });
  assert.throws(() => constructEnvironment({}, { GMAIL_CLIENT_SECRET: "no" }), { code: "CONFIG_PRIVATE_VARS" });
});

test("public config supplies exact generated vars and build env, with optional keys independent", async (t) => {
  const f = await fixture(t);
  await f.externalPut(PUBLIC_CONFIG_FILE, PUBLIC_CONFIG);
  assert.equal((await f.cli(["--sync"])).code, 0);
  const config = await f.readConfig();
  for (const [name, value] of Object.entries(PUBLIC_CONFIG)) assert.equal(config.vars[name], value);
  assert.equal((await f.cli(["--build"])).code, 0);
  for (const [name, value] of Object.entries(PUBLIC_CONFIG)) assert.equal(f.calls.at(-1).options.env[name], value);
  assert.ok(!Object.hasOwn(f.calls[0].options.env, "EMAIL_PROVIDER"));
  await f.externalPut(PUBLIC_CONFIG_FILE, { EMAIL_PROVIDER: "resend" });
  f.calls.length = 0;
  await expectCode(f, ["--build"], "CONFIG_INVALID"); // Public edits require re-sync.
  assert.deepEqual(f.calls, []);
  assert.equal((await f.cli(["--sync"])).code, 0);
  const resend = await f.readConfig();
  assert.equal(resend.vars.EMAIL_PROVIDER, "resend");
  assert.equal(resend.vars.NEXT_PUBLIC_TURNSTILE_SITE_KEY, "");
  assert.ok(!Object.hasOwn(resend.vars, "GMAIL_SENDER_EMAIL"));
});

const INVALID_PUBLIC = [
  ["unknown key", { EXTRA: "no" }],
  ["private-looking key", { GMAIL_CLIENT_SECRET: "fictional-client-secret" }],
  ["private client id", { GMAIL_CLIENT_ID: GMAIL_VALUES[0] }],
  ["bad site key", { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "bad" }],
  ["empty site key", { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "" }],
  ["long site key", { NEXT_PUBLIC_TURNSTILE_SITE_KEY: `0x${"a".repeat(101)}` }],
  ["bad provider", { EMAIL_PROVIDER: "smtp" }],
  ["wrong type", { EMAIL_PROVIDER: 1 }],
  ["control character", { GMAIL_SENDER_EMAIL: "sender@gmail.com\n" }],
  ["control key", { "EMAIL_PROVIDER\u0000": "gmail" }],
  ["non-object", []], ["null", null], ["malformed JSON", "{"],
  ["invalid UTF-8", Buffer.from([0xff])], ["BOM", '\uFEFF{}'],
  ["oversize", " ".repeat(16 * 1024 + 1)],
  ...["Upper@gmail.com", ".sender@gmail.com", "sender.@gmail.com", "a..b@gmail.com", "a+tag@gmail.com", "a@other.com", "a@gmail.com,b@gmail.com"]
    .map((sender) => [`bad sender ${sender}`, { GMAIL_SENDER_EMAIL: sender }]),
];
for (const [label, value] of INVALID_PUBLIC) {
  test(`invalid public config (${label}) refuses sync/build without writes or spawn`, async (t) => {
    const f = await fixture(t);
    assert.equal((await f.cli(["--sync"])).code, 0);
    await f.externalPut(PUBLIC_CONFIG_FILE, value);
    f.ioCalls.length = 0;
    for (const flags of [["--sync"], ["--build"]]) {
      await expectCode(f, flags, "PUBLIC_CONFIG_INVALID");
      assertNoWrites(f);
      assert.deepEqual(f.calls, []);
    }
  });
}

test("invalid public file cannot create a fresh stage; symlinks and non-files are refused before read", async (t) => {
  const f = await fixture(t);
  await f.externalPut(PUBLIC_CONFIG_FILE, { TURNSTILE_SECRET_KEY: "fictional" });
  f.ioCalls.length = 0;
  await expectCode(f, ["--sync"], "PUBLIC_CONFIG_INVALID");
  assertNoWrites(f);
  await assert.rejects(fs.stat(f.stage), { code: "ENOENT" });
  const original = f.options.fs.lstat;
  for (const stat of [{ ...directoryStat, isSymbolicLink: () => true }, directoryStat]) {
    f.options.fs.lstat = async (file) => file === PUBLIC_CONFIG_FILE ? stat : original(file);
    f.ioCalls.length = 0;
    await expectCode(f, ["--sync"], "PUBLIC_CONFIG_INVALID");
    assertNoWrites(f);
    assert.ok(!f.ioCalls.some(([name, file]) => name === "open" && file === PUBLIC_CONFIG_FILE));
  }
});

test("GMAIL_SENDER_EMAIL alone is exempt from private vars checks", () => {
  const validated = { origin: PROJECT_ORIGIN, anonKey: jwt("anon"), serviceKey: jwt("service_role") };
  const config = createStageConfig(validated, false, PUBLIC_CONFIG);
  assert.equal(validateStageConfig(config, validated, PUBLIC_CONFIG), config);
  assert.equal(constructEnvironment({}, { GMAIL_SENDER_EMAIL: PUBLIC_CONFIG.GMAIL_SENDER_EMAIL }).GMAIL_SENDER_EMAIL, PUBLIC_CONFIG.GMAIL_SENDER_EMAIL);
  for (const name of ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN", "GMAIL_OTHER", "gmail_sender_email", "GMAIL_SENDER_EMAIL_SECRET", "CRON_SECRET"]) {
    assert.throws(() => validateStageConfig({ ...config, vars: { ...config.vars, [name]: "fictional" } }, validated, PUBLIC_CONFIG), { code: "CONFIG_PRIVATE_VARS" });
    assert.throws(() => constructEnvironment({}, { [name]: "fictional" }), { code: "CONFIG_PRIVATE_VARS" });
  }
});

test("Gmail pushes exactly three names in order via stdin, never args/env/disk/logs", async (t) => {
  const f = await fixture(t);
  await f.externalPut(PUBLIC_CONFIG_FILE, PUBLIC_CONFIG);
  await f.gmailFiles();
  assert.equal((await f.cli(["--sync"])).code, 0);
  f.ioCalls.length = 0;
  const result = await f.cli(["--push-gmail-secrets"]);
  assert.equal(result.code, 0, result.stderr);
  const names = ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"];
  assert.deepEqual(result.stdout.trim().split("\n").map(JSON.parse), names.map((name) => ({ name, exitCode: 0 })));
  assert.equal(f.calls.length, 3);
  for (const [index, call] of f.calls.entries()) {
    assert.deepEqual(call.args, ["wrangler", "secret", "put", names[index], "--name", WORKER_NAME]);
    assert.equal(call.input, `${GMAIL_VALUES[index]}\n`);
    assert.deepEqual(call.options.stdio, ["pipe", "ignore", "ignore"]);
    for (const secret of GMAIL_VALUES) {
      assert.ok(!JSON.stringify(call.rawArgs).includes(secret));
      assert.ok(!JSON.stringify(call.options.env).includes(secret));
    }
  }
  assert.equal(f.randomCalls(), 0);
  assertNoWrites(f);
  assertSafeOutput(result);
});

for (const failedIndex of [0, 1, 2]) {
  test(`Gmail stops on failed push ${failedIndex + 1} and reports names/exit codes only`, async (t) => {
    const f = await fixture(t);
    await f.externalPut(PUBLIC_CONFIG_FILE, PUBLIC_CONFIG);
    await f.gmailFiles();
    assert.equal((await f.cli(["--sync"])).code, 0);
    f.ioCalls.length = 0;
    f.setSpawn(async () => f.calls.length === failedIndex + 1 ? 27 : 0);
    const result = await expectCode(f, ["--push-gmail-secrets"], "SECRET_PUSH_FAILED");
    assert.equal(f.calls.length, failedIndex + 1);
    const reports = result.stdout.trim().split("\n").map(JSON.parse);
    assert.deepEqual(reports.at(-1), { name: ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"][failedIndex], exitCode: 27 });
    assertNoWrites(f);
  });
}

for (const publicConfig of [{}, { EMAIL_PROVIDER: "resend", GMAIL_SENDER_EMAIL: PUBLIC_CONFIG.GMAIL_SENDER_EMAIL }, { EMAIL_PROVIDER: "gmail" }, { GMAIL_SENDER_EMAIL: PUBLIC_CONFIG.GMAIL_SENDER_EMAIL }]) {
  test(`Gmail requires explicit provider and sender: ${JSON.stringify(publicConfig)}`, async (t) => {
    const f = await fixture(t);
    await f.externalPut(PUBLIC_CONFIG_FILE, publicConfig);
    assert.equal((await f.cli(["--sync"])).code, 0);
    f.ioCalls.length = 0;
    await expectCode(f, ["--push-gmail-secrets"], "GMAIL_PUBLIC_CONFIG_REQUIRED");
    assert.deepEqual(f.calls, []);
    assertNoWrites(f);
    assert.ok(!f.ioCalls.some(([, file]) => [CLIENT_FILE, TOKEN_FILE].includes(file)));
  });
}

for (const [label, document] of [
  ["invalid JSON", "{"],
  ["wrong client", tokenDocument({ client_id: "987654321-other.apps.googleusercontent.com" })],
  ["expired", tokenDocument({ created_at: new Date(NOW - 7 * 86400000 - 1).toISOString() })],
  ["future", tokenDocument({ created_at: new Date(NOW + 6 * 60000).toISOString() })],
  ["wrong scope", tokenDocument({ scope: `${GMAIL_SEND_SCOPE} other` })],
  ["invalid token", tokenDocument({ refresh_token: "bad\nvalue" })],
  ["unknown field", { ...tokenDocument(), access_token: "fictional" }],
]) {
  test(`Gmail refuses ${label} token document before spawn`, async (t) => {
    const f = await fixture(t);
    await f.externalPut(PUBLIC_CONFIG_FILE, PUBLIC_CONFIG);
    await f.gmailFiles();
    await f.externalPut(TOKEN_FILE, document);
    assert.equal((await f.cli(["--sync"])).code, 0);
    f.ioCalls.length = 0;
    await expectCode(f, ["--push-gmail-secrets"], "GMAIL_TOKEN_INVALID");
    assert.deepEqual(f.calls, []);
    assertNoWrites(f);
  });
}

for (const file of [CLIENT_FILE, TOKEN_FILE]) {
  for (const kind of ["missing", "symlink", "directory", "oversize", "invalid JSON"]) {
    test(`Gmail refuses ${path.win32.basename(file)}: ${kind}`, async (t) => {
      const f = await fixture(t);
      await f.externalPut(PUBLIC_CONFIG_FILE, PUBLIC_CONFIG);
      if (kind !== "missing") await f.gmailFiles();
      else if (file === TOKEN_FILE) await f.externalPut(CLIENT_FILE, clientDocument());
      if (kind === "oversize") await f.externalPut(file, " ".repeat(MAX_FILE_BYTES + 1));
      if (kind === "invalid JSON") await f.externalPut(file, "{}");
      const original = f.options.fs.lstat;
      if (["symlink", "directory"].includes(kind)) f.options.fs.lstat = async (candidate, ...args) => candidate === file
        ? { ...directoryStat, isSymbolicLink: () => kind === "symlink" } : original(candidate, ...args);
      assert.equal((await f.cli(["--sync"])).code, 0);
      f.ioCalls.length = 0;
      await expectCode(f, ["--push-gmail-secrets"], file === CLIENT_FILE ? "GMAIL_CLIENT_INVALID" : "GMAIL_TOKEN_INVALID");
      assert.deepEqual(f.calls, []);
      assertNoWrites(f);
    });
  }
}

test("Turnstile refuses absent site key and non-TTY stdin without reading a secret", async (t) => {
  const f = await fixture(t, { stdin: { isTTY: false } });
  assert.equal((await f.cli(["--sync"])).code, 0);
  await expectCode(f, ["--push-turnstile-secret"], "TURNSTILE_SITE_KEY_REQUIRED");
  await f.externalPut(PUBLIC_CONFIG_FILE, PUBLIC_CONFIG);
  assert.equal((await f.cli(["--sync"])).code, 0);
  f.ioCalls.length = 0;
  await expectCode(f, ["--push-turnstile-secret"], "INTERACTIVE_TTY_REQUIRED");
  assert.deepEqual(f.calls, []);
  assertNoWrites(f);
  assert.ok(!f.ioCalls.some(([, file]) => [CLIENT_FILE, TOKEN_FILE].includes(file)));
});

for (const platform of ["win32", "linux"]) {
  for (const exitCode of [0, 19]) {
    test(`Turnstile inherits terminal only, hides output and reports exit code (${platform}, ${exitCode})`, async (t) => {
      const stdin = new Proxy({ isTTY: true }, { get(target, key) {
        assert.equal(key, "isTTY", "tool must never read or capture the terminal input");
        return target[key];
      } });
      const f = await fixture(t, { platform, stdin });
      await f.externalPut(PUBLIC_CONFIG_FILE, PUBLIC_CONFIG);
      assert.equal((await f.cli(["--sync"])).code, 0);
      f.ioCalls.length = 0;
      f.setSpawn(async () => exitCode);
      const result = await f.cli(["--push-turnstile-secret"]);
      assert.equal(result.code, exitCode === 0 ? 0 : 1);
      assert.deepEqual(JSON.parse(result.stdout), { exitCode });
      if (exitCode !== 0) assert.equal(JSON.parse(result.stderr).errorCode, "SECRET_PUSH_FAILED");
      else assert.equal(result.stderr, "");
      assert.equal(f.calls.length, 1);
      const call = f.calls[0];
      assert.equal(call.command, "npx");
      assert.deepEqual(call.args, ["wrangler", "secret", "put", "TURNSTILE_SECRET_KEY", "--name", WORKER_NAME]);
      assert.deepEqual(call.rawArgs, platform === "win32"
        ? ["/d", "/s", "/c", "npx wrangler secret put TURNSTILE_SECRET_KEY --name travel-with-abdallah"] : call.args);
      assert.deepEqual(call.options.stdio, ["inherit", "ignore", "ignore"]);
      assert.equal(call.input, undefined);
      assert.ok(!Object.hasOwn(call.options.env, "TURNSTILE_SECRET_KEY"));
      assertNoWrites(f);
      assertSafeOutput(result);
      assert.ok(!f.ioCalls.some(([, file]) => [CLIENT_FILE, TOKEN_FILE].includes(file)));
    });
  }
}

for (const file of [PUBLIC_CONFIG_FILE, CLIENT_FILE, TOKEN_FILE]) {
  for (const change of ["opened identity", "growth during read"]) {
    test(`external input refuses ${change} with bounded reads: ${path.win32.basename(file)}`, async (t) => {
      const f = await fixture(t);
      await f.externalPut(PUBLIC_CONFIG_FILE, PUBLIC_CONFIG);
      await f.gmailFiles();
      assert.equal((await f.cli(["--sync"])).code, 0);
      const size = Number((await f.options.fs.lstat(file, { bigint: true })).size);
      const open = f.options.fs.open;
      let readBytes = 0;
      let closed = false;
      f.options.fs.open = async (candidate, ...args) => {
        const handle = await open(candidate, ...args);
        if (candidate !== file) return handle;
        return {
          stat: async (options) => {
            const stat = await handle.stat(options);
            return change === "opened identity"
              ? { ...stat, isSymbolicLink: () => false, isFile: () => true, ino: stat.ino + 1n } : stat;
          },
          read: async (buffer, offset, length) => {
            assert.ok(buffer.length <= size + 1, "allocation must stay bounded even if input grows");
            readBytes += length;
            buffer.fill(0x61, offset, offset + length);
            return { bytesRead: length };
          },
          close: async () => { closed = true; await handle.close(); },
        };
      };
      f.ioCalls.length = 0;
      await expectCode(f, [file === PUBLIC_CONFIG_FILE ? "--sync" : "--push-gmail-secrets"],
        file === PUBLIC_CONFIG_FILE ? "PUBLIC_CONFIG_INVALID" : file === CLIENT_FILE ? "GMAIL_CLIENT_INVALID" : "GMAIL_TOKEN_INVALID");
      assert.equal(readBytes, change === "opened identity" ? 0 : size + 1);
      assert.equal(closed, true);
      assert.deepEqual(f.calls, []);
      assertNoWrites(f);
    });
  }
}

for (const flag of ["--push-gmail-secrets", "--push-turnstile-secret"]) {
  test(`${flag} preserves marker, exact config, junction and env-file guards`, async (t) => {
    const f = await fixture(t);
    await expectCode(f, [flag], "STAGE_MISSING");
    await f.externalPut(PUBLIC_CONFIG_FILE, PUBLIC_CONFIG);
    await f.gmailFiles();
    assert.equal((await f.cli(["--sync"])).code, 0);
    const original = await f.readConfig();
    await f.stagePut("wrangler.jsonc", JSON.stringify({ ...original, account_id: "fictional" }));
    await expectCode(f, [flag], "CONFIG_INVALID");
    await f.stagePut("wrangler.jsonc", JSON.stringify(original));
    await f.stagePut(".dev.vars", "fictional-env");
    await expectCode(f, [flag], "STAGE_ENV_FILE_FOUND");
    await fs.unlink(f.stagePath(".dev.vars"));
    const lstat = f.options.fs.lstat;
    f.options.fs.lstat = async (file) => file === STAGE_ROOT ? { ...directoryStat, isSymbolicLink: () => true } : lstat(file);
    await expectCode(f, [flag], "STAGE_ROOT_UNSAFE");
    f.options.fs.lstat = lstat;
    await f.stagePut(OWNER_MARKER, "{}");
    await expectCode(f, [flag], "STAGE_OWNER_INVALID");
    assert.deepEqual(f.calls, []);
  });
}
