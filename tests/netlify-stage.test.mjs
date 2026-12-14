import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import {
  STAGE_ROOT, PUBLIC_CONFIG_FILE, OWNER_MARKER, BUILD_STAMP, GENERATED_TOML,
  NETLIFY_CLI_VERSION, TEST_REF, parseArguments, validateStagePath, validatePublicConfig,
  buildEnvironment, validatePublicEnvironment, parseDeployOutput, runCli,
} from "../scripts/prepare-netlify-stage.mjs";
import {
  APPROVED_CREDENTIALS_FILE, PROJECT_REF, PROJECT_ORIGIN,
} from "../scripts/verify-production-readonly.mjs";

const NOW = 1_800_000_000_000;
const PUBLIC = {
  NETLIFY_SITE_ID: "12345678-1234-4abc-8def-123456789abc",
  NETLIFY_SITE_URL: "https://fictional-travel.netlify.app",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0xFictional_public_key",
};
const DEPLOY = { deploy_id: "1234567890abcdef12345678", deploy_url: "https://fictional-draft.netlify.app" };
const MUTATIONS = new Set(["writeFile", "mkdir", "unlink", "rmdir"]);
const directoryStat = { isSymbolicLink: () => false, isDirectory: () => true, isFile: () => false };
const linkStat = { ...directoryStat, isSymbolicLink: () => true };
const OUTPUT_DEPENDENCIES = [
  ".netlify/functions-internal/___netlify-server-handler/node_modules/pkg/index.js",
  ".next/server/node_modules/pkg/index.js",
];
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
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "twa-netlify-tooling-"));
  t.after(async () => {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith("twa-netlify-tooling-"));
    await fs.rm(root, { recursive: true, force: true });
  });
  const source = path.join(root, "workspace");
  const stage = path.join(root, "stage");
  const publicFile = path.join(root, "public.json");
  await fs.mkdir(source);
  await fs.writeFile(publicFile, JSON.stringify(PUBLIC));
  const calls = [];
  const ioCalls = [];
  let reads = 0;
  let randomCalls = 0;
  let currentCredentials = credentials();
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
        assert.fail("ancestor must not be read or changed");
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
    if (call.command === "npm") await fs.mkdir(stagePath("node_modules"), { recursive: true });
    else if (call.args.includes("build")) {
      await stagePut(".next/server/app.js", "safe next output");
      await stagePut(".netlify/functions-internal/server.zip", Buffer.from([0, 1, 255]));
      await fs.mkdir(stagePath(".netlify/static/_next/static"), { recursive: true });
    }
    return { code: 0, output: JSON.stringify({ ...DEPLOY, ignored_secret: jwt("service_role") }) };
  };
  function fakeSpawn(executable, args, options) {
    assert.equal(options.cwd, STAGE_ROOT);
    assert.equal(options.shell, false);
    assert.equal(options.windowsHide, true);
    assert.equal(options.stdio[0], "ignore");
    assert.equal(options.stdio[2], "ignore");
    const windows = executable === "cmd.exe";
    if (windows) assert.deepEqual(args.slice(0, 3), ["/d", "/s", "/c"]);
    const words = windows ? args[3].split(" ") : [executable, ...args];
    const call = { executable, rawArgs: args, command: words[0], args: words.slice(1), options };
    calls.push(call);
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    setImmediate(async () => {
      try {
        const result = await behavior(call);
        if (options.stdio[1] === "pipe") child.stdout.emit("data", result.output ?? "");
        child.emit("close", result.code);
      } catch (error) { child.emit("error", error); }
    });
    return child;
  }
  const options = {
    fs: injectedFS, spawn: fakeSpawn, workspaceRoot: source, platform: "win32", now: () => NOW,
    credentialLoader: async (io, now) => {
      assert.equal(io, injectedFS); assert.equal(now, NOW); reads += 1; return currentCredentials;
    },
    random: (size) => { randomCalls += 1; assert.equal(size, 32); return Buffer.alloc(32, 0xab); },
    environment: {
      pAtH: "fictional-path", SystemRoot: "C:\\Windows", TEMP: "fictional-temp",
      SUPABASE_SERVICE_ROLE_KEY: "inherited-secret", NETLIFY_AUTH_TOKEN: "inherited-netlify-secret",
      NEXT_PUBLIC_SUPABASE_URL: "test-origin", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-key",
      NEXT_PUBLIC_SITE_URL: "test-site", BOOKING_VIEW_SECRET: "inherited-booking-secret",
      TURNSTILE_SECRET_KEY: "inherited-turnstile-secret", NODE_OPTIONS: "--require evil",
      npm_config_registry: "untrusted-registry", EMAIL_FROM: "test-email", TURNSTILE_BYPASS_FOR_LOCAL_TESTING: "1",
    },
    ...overrides,
  };
  async function cli(flags) {
    const stdout = collector(); const stderr = collector();
    const code = await runCli(flags, { ...options, stdout, stderr });
    return { code, stdout: stdout.text(), stderr: stderr.text() };
  }
  return {
    root, source, stage, options, calls, ioCalls, cli, put, stagePut, stagePath, sourcePath,
    reads: () => reads, randomCalls: () => randomCalls,
    setCredentials: (value) => { currentCredentials = value; },
    setSpawn: (value) => { behavior = value; },
    publicPut: (value) => fs.writeFile(publicFile, typeof value === "string" || Buffer.isBuffer(value) ? value : JSON.stringify(value)),
  };
}
function assertSafe(result) {
  for (const secret of [jwt("service_role"), "inherited-secret", "inherited-netlify-secret", "inherited-booking-secret", "inherited-turnstile-secret"]) {
    assert.ok(!(result.stdout + result.stderr).includes(secret), "secret must not be logged");
  }
}
function assertNoWrites(f) { assert.ok(!f.ioCalls.some(([name]) => MUTATIONS.has(name))); }
async function expectCode(f, flags, expected) {
  const result = await f.cli(flags);
  assert.equal(result.code, 1);
  assert.equal(JSON.parse(result.stderr).errorCode, expected);
  assertSafe(result);
  return result;
}
async function synced(f) { const r = await f.cli(["--sync"]); assert.equal(r.code, 0, r.stderr); }
async function built(f) { await synced(f); const r = await f.cli(["--build"]); assert.equal(r.code, 0, r.stderr); }

// These tests inject every filesystem/child operation; no live mode or deployment CLI runs.
test("fresh import is safe and exposes helpers", async () => {
  const imported = await import("../scripts/prepare-netlify-stage.mjs?import-only=1");
  for (const name of ["runCli", "syncStage", "buildStage", "deployStage", "pushPublicEnvironment"]) assert.equal(typeof imported[name], "function");
});
test("offline plan has fixed constants and no dependency access", async () => {
  const stdout = collector(); const stderr = collector();
  const forbidden = () => assert.fail("dependency called");
  assert.equal(await runCli([], {
    fs: new Proxy({}, { get: forbidden }), spawn: forbidden, credentialLoader: forbidden,
    random: forbidden, now: forbidden, stdout, stderr,
  }), 0);
  const plan = JSON.parse(stdout.text());
  assert.equal(plan.stage, STAGE_ROOT);
  assert.equal(plan.publicConfigFile, PUBLIC_CONFIG_FILE);
  assert.equal(plan.credentialsFile, APPROVED_CREDENTIALS_FILE);
  assert.equal(plan.projectOrigin, PROJECT_ORIGIN);
  assert.equal(plan.netlifyCliVersion, "27.19.0");
  assert.equal(plan.productionDefault, false);
  assert.equal(plan.liveStepsExecuted, false);
  assert.deepEqual(plan.orderedLiveSteps.filter((s) => s.command).map((s) => s.command), [
    "node scripts/prepare-netlify-stage.mjs --push-public-env",
    "node scripts/prepare-netlify-stage.mjs --sync", "node scripts/prepare-netlify-stage.mjs --build",
    "node scripts/prepare-netlify-stage.mjs --deploy", "node scripts/prepare-netlify-stage.mjs --deploy --prod",
  ]);
  assert.equal(stderr.text(), "");
});
test("all duplicate, conflicting, misplaced and unknown flags fail before dependency I/O", async () => {
  const modes = ["--sync", "--build", "--deploy", "--push-public-env", "--print-booking-secret"];
  const invalid = [["--stage", STAGE_ROOT], ["--wat"], ["--prod"], ["--deploy", "--prod", "--prod"], ["--sync=1"]];
  for (const mode of modes) {
    invalid.push([mode, mode]);
    if (mode !== "--deploy") invalid.push([mode, "--prod"]);
    for (const other of modes) if (mode !== other) invalid.push([mode, other]);
  }
  for (const flags of invalid) {
    const stderr = collector();
    assert.equal(await runCli(flags, {
      fs: new Proxy({}, { get: () => assert.fail("I/O") }), spawn: () => assert.fail("spawn"),
      credentialLoader: () => assert.fail("secrets"), random: () => assert.fail("random"), stderr,
    }), 1);
    assert.equal(JSON.parse(stderr.text()).errorCode, "INVALID_ARGUMENTS");
  }
  assert.deepEqual(parseArguments(["--prod", "--deploy"]), { mode: "deploy", production: true });
});
test("stage root cannot be overridden or traversed", () => {
  assert.equal(validateStagePath(STAGE_ROOT), STAGE_ROOT);
  for (const value of ["E:\\other", `${STAGE_ROOT}\\child`, ` ${STAGE_ROOT}`, "E:\\ZadLoop\\..\\ZadLoop\\TravelWithAbdalla-netlify-stage", "."]) {
    assert.throws(() => validateStagePath(value), { code: "STAGE_PATH_REJECTED" });
  }
});
test("booking secret uses exactly 32 random bytes and no other I/O", async () => {
  const stdout = collector();
  let calls = 0;
  const forbidden = () => assert.fail("I/O");
  assert.equal(await runCli(["--print-booking-secret"], {
    fs: new Proxy({}, { get: forbidden }), spawn: forbidden, credentialLoader: forbidden, now: forbidden,
    random: (size) => { calls += 1; assert.equal(size, 32); return Buffer.alloc(32, 0xab); }, stdout,
  }), 0);
  assert.equal(calls, 1);
  assert.equal(stdout.text().split("\n")[0], "ab".repeat(32));
  assert.match(stdout.text(), /Not stored anywhere/);
  for (const random of [() => Buffer.alloc(31), () => "fictional", () => { throw new Error("raw-secret"); }]) {
    const stderr = collector();
    assert.equal(await runCli(["--print-booking-secret"], { random, stdout: collector(), stderr }), 1);
    assert.ok(!stderr.text().includes("raw-secret"));
  }
});
test("sync excludes sensitive/generated paths at every depth and writes only minimal TOML", async (t) => {
  const f = await fixture(t);
  await f.put("app/page.tsx", "public app");
  await f.put("package.json", '{"type":"module"}');
  await f.put("wrangler.jsonc", TEST_REF);
  await f.put("netlify.toml", "untrusted custom config");
  await f.put(OWNER_MARKER, "untrusted owner");
  await f.put(BUILD_STAMP, "untrusted stamp");
  const excluded = ["node_modules", ".next", ".cloudflare-build", ".open-next", ".wrangler", ".netlify", "artifacts", ".git", ".env", ".env.local", ".ENV.production", ".dev.vars", ".dev.vars.backup"];
  for (const name of excluded) {
    await f.put(`${name}/never-copy`, "excluded");
    await f.put(`nested/${name}/never-copy`, "excluded");
  }
  const stat = f.options.fs.lstat;
  f.options.fs.lstat = async (file, ...args) => {
    if (excluded.some((name) => file === f.sourcePath(name) || file === f.sourcePath("nested", name))) assert.fail("excluded entry inspected");
    return stat(file, ...args);
  };
  const result = await f.cli(["--sync"]);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { copied: 3, updated: 0, removed: 0, unchanged: 0 });
  assert.equal(await fs.readFile(f.stagePath("netlify.toml"), "utf8"), GENERATED_TOML);
  assert.deepEqual(await fs.readdir(f.stagePath("nested")), []);
  assert.equal(f.reads(), 0, "sync never needs the private credential file");
  assert.deepEqual(f.calls, []);
  assertSafe(result);
});
test("sync is hash-based, removes stale files/outputs, retains dependencies, invalidates stamp", async (t) => {
  const f = await fixture(t);
  await f.put("same", "same"); await f.put("changed", "before"); await f.put("old/child", "old");
  await built(f);
  const marker = await fs.readFile(f.stagePath(OWNER_MARKER));
  await f.put("changed", "after!"); await f.put("new", "new");
  await fs.unlink(f.sourcePath("old/child")); await fs.rmdir(f.sourcePath("old"));
  await f.stagePut("node_modules/keep", "keep"); await f.stagePut(".env.local", "stale test env");
  const result = await f.cli(["--sync"]);
  assert.equal(result.code, 0, result.stderr);
  const counts = JSON.parse(result.stdout);
  assert.equal(counts.updated, 1); assert.equal(counts.copied, 1); assert.equal(counts.unchanged, 2);
  assert.equal(counts.removed, 4); // old source, stale env, .next output, .netlify output
  assert.equal(await fs.readFile(f.stagePath("changed"), "utf8"), "after!");
  assert.equal(await fs.readFile(f.stagePath("node_modules/keep"), "utf8"), "keep");
  assert.deepEqual(await fs.readFile(f.stagePath(OWNER_MARKER)), marker);
  await expectCode(f, ["--deploy"], "BUILD_REQUIRED");
});
test("sync handles file/directory replacements without recursive removal", async (t) => {
  const f = await fixture(t);
  await f.put("a", "old"); await f.put("b/child", "old"); await synced(f);
  await fs.unlink(f.sourcePath("a")); await f.put("a/child", "new");
  await fs.unlink(f.sourcePath("b/child")); await fs.rmdir(f.sourcePath("b")); await f.put("b", "new");
  await synced(f);
  assert.equal(await fs.readFile(f.stagePath("a/child"), "utf8"), "new");
  assert.equal(await fs.readFile(f.stagePath("b"), "utf8"), "new");
});
test("unowned and corrupt stages are never adopted or written", async (t) => {
  const f = await fixture(t);
  await f.stagePut("unrelated", "keep");
  await expectCode(f, ["--sync"], "STAGE_OWNER_MISSING"); assertNoWrites(f);
  await f.stagePut(OWNER_MARKER, '{}');
  await expectCode(f, ["--sync"], "STAGE_OWNER_INVALID"); assertNoWrites(f);
  assert.equal(await fs.readFile(f.stagePath("unrelated"), "utf8"), "keep");
});
test("root, ancestor, realpath, source and destination link guards fail closed", async (t) => {
  const f = await fixture(t);
  const stat = f.options.fs.lstat; const realpath = f.options.fs.realpath;
  for (const [file, code] of [[STAGE_ROOT, "STAGE_ROOT_UNSAFE"], ["E:\\ZadLoop", "STAGE_ANCESTOR_UNSAFE"], [f.root, "SOURCE_ROOT_UNSAFE"]]) {
    f.options.fs.lstat = async (candidate, ...args) => candidate === file ? linkStat : stat(candidate, ...args);
    await expectCode(f, ["--sync"], code); assertNoWrites(f);
  }
  f.options.fs.lstat = stat;
  for (const [file, code] of [["E:\\ZadLoop", "STAGE_REALPATH_MISMATCH"], [f.source, "SOURCE_REALPATH_MISMATCH"]]) {
    f.options.fs.realpath = async (candidate) => candidate === file ? "E:\\redirected" : realpath(candidate);
    await expectCode(f, ["--sync"], code); assertNoWrites(f);
  }
  f.options.fs.realpath = realpath;
  await f.put("link/child");
  f.options.fs.lstat = async (file, ...args) => file === f.sourcePath("link") ? linkStat : stat(file, ...args);
  await expectCode(f, ["--sync"], "UNSAFE_FILESYSTEM_ENTRY"); assertNoWrites(f);
  f.options.fs.lstat = stat; await synced(f);
  f.options.fs.realpath = async (file) => file === STAGE_ROOT ? "E:\\redirected" : realpath(file);
  await expectCode(f, ["--sync"], "STAGE_REALPATH_MISMATCH");
  f.options.fs.realpath = realpath;
  f.options.fs.lstat = async (file, ...args) => file === path.win32.join(STAGE_ROOT, "link") ? linkStat : stat(file, ...args);
  await expectCode(f, ["--sync"], "UNSAFE_FILESYSTEM_ENTRY");
});

const INVALID_PUBLIC = [
  ["unknown", { ...PUBLIC, EXTRA: "no" }], ["private-looking", { ...PUBLIC, SUPABASE_SERVICE_ROLE_KEY: "fictional" }],
  ["missing id", { NETLIFY_SITE_URL: PUBLIC.NETLIFY_SITE_URL }], ["missing URL", { NETLIFY_SITE_ID: PUBLIC.NETLIFY_SITE_ID }],
  ["UUID injection", { ...PUBLIC, NETLIFY_SITE_ID: "id & evil" }], ["wrong type", { ...PUBLIC, NETLIFY_SITE_ID: 1 }],
  ["invalid site key", { ...PUBLIC, NEXT_PUBLIC_TURNSTILE_SITE_KEY: "bad" }],
  ["long site key", { ...PUBLIC, NEXT_PUBLIC_TURNSTILE_SITE_KEY: `0x${"x".repeat(101)}` }],
  ["control", { ...PUBLIC, NETLIFY_SITE_URL: `${PUBLIC.NETLIFY_SITE_URL}\n` }],
  ["null", null], ["array", []], ["malformed JSON", "{"], ["invalid UTF8", Buffer.from([255])],
  ["BOM", `\uFEFF${JSON.stringify(PUBLIC)}`], ["oversize", " ".repeat(16385)],
  ["duplicate keys", `{"NETLIFY_SITE_ID":"${PUBLIC.NETLIFY_SITE_ID}","NETLIFY_SITE_URL":"${PUBLIC.NETLIFY_SITE_URL}","NETLIFY_SITE_URL":"${PUBLIC.NETLIFY_SITE_URL}"}`],
  ...["https://name.netlify.app/", "http://name.netlify.app", "https://Name.netlify.app", "https://-name.netlify.app", "https://name-.netlify.app", "https://name.netlify.app/path", "https://name.netlify.app?x=1", "https://user@name.netlify.app", "https://name.example.org", `https://${"x".repeat(64)}.netlify.app`]
    .map((url) => [url, { ...PUBLIC, NETLIFY_SITE_URL: url }]),
];
for (const [label, value] of INVALID_PUBLIC) {
  test(`invalid public config ${label} fails all modes without writes or spawn`, async (t) => {
    const f = await fixture(t); await synced(f); await f.publicPut(value); f.ioCalls.length = 0;
    for (const flags of [["--sync"], ["--build"], ["--deploy"], ["--push-public-env"]]) {
      await expectCode(f, flags, "PUBLIC_CONFIG_INVALID"); assertNoWrites(f); assert.deepEqual(f.calls, []);
    }
  });
}
test("public config failure cannot create fresh stage; files must be bounded regular non-links", async (t) => {
  const f = await fixture(t); await f.publicPut({ ...PUBLIC, SECRET: "fictional" });
  await expectCode(f, ["--sync"], "PUBLIC_CONFIG_INVALID"); assertNoWrites(f);
  const stat = f.options.fs.lstat;
  for (const unsafe of [directoryStat, linkStat]) {
    f.options.fs.lstat = async (file, ...args) => file === PUBLIC_CONFIG_FILE ? unsafe : stat(file, ...args);
    f.ioCalls.length = 0;
    await expectCode(f, ["--sync"], "PUBLIC_CONFIG_INVALID"); assertNoWrites(f);
    assert.ok(!f.ioCalls.some(([name, file]) => name === "open" && file === PUBLIC_CONFIG_FILE));
  }
  await assert.rejects(fs.stat(f.stage), { code: "ENOENT" });
});
for (const change of ["identity", "growth"]) {
  test(`external config reader rejects ${change}, bounds reads and closes handle`, async (t) => {
    const f = await fixture(t); const open = f.options.fs.open;
    const size = Number((await f.options.fs.lstat(PUBLIC_CONFIG_FILE, { bigint: true })).size);
    let readBytes = 0; let closed = false;
    f.options.fs.open = async (...args) => {
      const handle = await open(...args);
      return {
        stat: async (options) => {
          const stat = await handle.stat(options);
          return change === "identity" ? { ...stat, isFile: () => true, isSymbolicLink: () => false, ino: stat.ino + 1n } : stat;
        },
        read: async (buffer, offset, length) => {
          assert.ok(buffer.length <= size + 1); readBytes += length;
          buffer.fill(0x61, offset, offset + length); return { bytesRead: length };
        },
        close: async () => { closed = true; await handle.close(); },
      };
    };
    await expectCode(f, ["--sync"], "PUBLIC_CONFIG_INVALID");
    assert.equal(readBytes, change === "identity" ? 0 : size + 1); assert.equal(closed, true); assertNoWrites(f);
  });
}
test("public config accepts optional Turnstile key omission and hostname boundary", () => {
  for (const name of ["a", "a-b", "a".repeat(63)]) {
    assert.equal(validatePublicConfig({ NETLIFY_SITE_ID: PUBLIC.NETLIFY_SITE_ID, NETLIFY_SITE_URL: `https://${name}.netlify.app` }).NETLIFY_SITE_ID, PUBLIC.NETLIFY_SITE_ID);
  }
});
test("build needs marker and exact generated TOML before spawn", async (t) => {
  const f = await fixture(t); await expectCode(f, ["--build"], "STAGE_MISSING");
  await synced(f); await fs.unlink(f.stagePath("netlify.toml"));
  await expectCode(f, ["--build"], "CONFIG_MISSING");
  await f.stagePut("netlify.toml", `${GENERATED_TOML}\n[plugins]\n`);
  await expectCode(f, ["--build"], "CONFIG_INVALID"); assert.deepEqual(f.calls, []);
});
for (const platform of ["win32", "linux"]) {
  test(`build uses pinned offline CLI, missing-dependency install and public-only env (${platform})`, async (t) => {
    const f = await fixture(t, { platform }); await synced(f);
    const result = await f.cli(["--build"]);
    assert.equal(result.code, 0, result.stderr); assert.deepEqual(JSON.parse(result.stdout), { files: 2, passed: true });
    assert.equal(f.calls.length, 2);
    assert.deepEqual(f.calls[0].args, ["ci", "--include=dev"]);
    assert.deepEqual(f.calls[1].args, ["--yes", `netlify-cli@${NETLIFY_CLI_VERSION}`, "build", "--offline"]);
    for (const call of f.calls) {
      assert.deepEqual(call.options.stdio, ["ignore", "ignore", "ignore"]);
      for (const name of ["SUPABASE_SERVICE_ROLE_KEY", "NETLIFY_AUTH_TOKEN", "BOOKING_VIEW_SECRET", "TURNSTILE_SECRET_KEY", "NODE_OPTIONS", "npm_config_registry"]) assert.ok(!Object.hasOwn(call.options.env, name));
      assert.ok(!JSON.stringify(call).includes(jwt("service_role")));
    }
    assert.ok(!Object.hasOwn(f.calls[0].options.env, "NEXT_PUBLIC_SUPABASE_ANON_KEY"));
    assert.deepEqual(f.calls[1].options.env, {
      pAtH: "fictional-path", SystemRoot: "C:\\Windows", TEMP: "fictional-temp",
      NEXT_PUBLIC_SITE_URL: PUBLIC.NETLIFY_SITE_URL, NEXT_PUBLIC_SUPABASE_URL: PROJECT_ORIGIN,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon"), NEXT_PUBLIC_TURNSTILE_SITE_KEY: PUBLIC.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
      TURNSTILE_BYPASS_FOR_LOCAL_TESTING: "", EMAIL_FROM: "", VERCEL_ENV: "production", NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
    });
    const stamp = JSON.parse(await fs.readFile(f.stagePath(BUILD_STAMP), "utf8"));
    assert.equal(stamp.builtAt, NOW); assert.match(stamp.publicConfigHash, /^[a-f0-9]{64}$/);
    assert.ok(!JSON.stringify(stamp).includes(jwt("service_role")));
    assertSafe(result);
    assert.equal((await f.cli(["--build"])).code, 0); assert.equal(f.calls.length, 3);
  });
}
test("rebuild fully clears output dependencies and other sync-excluded names before spawning", async (t) => {
  const f = await fixture(t); await built(f);
  await f.stagePut("node_modules/keep.js", "installed dependency");
  for (const relative of OUTPUT_DEPENDENCIES) await f.stagePut(relative, "old bundled dependency");
  for (const root of [".next", ".netlify"]) {
    for (const name of [".next", ".netlify", ".cloudflare-build", ".open-next", ".wrangler", "artifacts", ".git"]) {
      await f.stagePut(`${root}/nested/${name}/old.js`, "old output");
      await fs.mkdir(f.stagePath(`${root}/nested/${name}/empty`));
    }
  }
  f.ioCalls.length = 0;
  f.setSpawn(async (call) => {
    assert.ok(call.args.includes("build"));
    for (const root of [".next", ".netlify"]) await assert.rejects(fs.lstat(f.stagePath(root)), { code: "ENOENT" });
    assert.equal(await fs.readFile(f.stagePath("node_modules/keep.js"), "utf8"), "installed dependency");
    await f.stagePut(".next/server/app.js", "new next output");
    await f.stagePut(".netlify/functions-internal/server.zip", "new function");
    await fs.mkdir(f.stagePath(".netlify/static/_next/static"), { recursive: true });
    return { code: 0 };
  });
  const result = await f.cli(["--build"]);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { files: 2, passed: true });
  const removals = f.ioCalls.filter(([name]) => name === "unlink" || name === "rmdir");
  for (const relative of OUTPUT_DEPENDENCIES) {
    const fileIndex = removals.findIndex(([, file]) => file === path.win32.join(STAGE_ROOT, relative));
    const parentIndex = removals.findIndex(([, file]) => file === path.win32.dirname(path.win32.join(STAGE_ROOT, relative)));
    assert.ok(fileIndex >= 0 && parentIndex > fileIndex, "files must be removed before their directories");
  }
  assert.ok(removals.every(([, , ...args]) => args.length === 0), "no recursive removal options");
});
test("top-level dependencies are never cleared, content-scanned or deployment-hashed", async (t) => {
  const f = await fixture(t); await synced(f);
  await f.stagePut("node_modules/pkg/index.js", `${jwt("service_role")} ${TEST_REF}`);
  const readFile = f.options.fs.readFile;
  const installedRoot = path.win32.join(STAGE_ROOT, "node_modules");
  f.options.fs.readFile = async (file, ...args) => {
    assert.ok(!file.startsWith(`${installedRoot}\\`), "installed dependency content must not be read");
    return readFile(file, ...args);
  };
  f.ioCalls.length = 0;
  for (let build = 0; build < 2; build += 1) {
    const result = await f.cli(["--build"]);
    assert.equal(result.code, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { files: 2, passed: true });
    assert.equal(await fs.readFile(f.stagePath("node_modules/pkg/index.js"), "utf8"), `${jwt("service_role")} ${TEST_REF}`);
  }
  await f.stagePut("node_modules/pkg/index.js", "changed installed dependency");
  const deploy = await f.cli(["--deploy"]); assert.equal(deploy.code, 0, deploy.stderr);
  assert.ok(!f.ioCalls.some(([name, file]) => ["unlink", "rmdir"].includes(name)
    && (file === installedRoot || file.startsWith(`${installedRoot}\\`))));
  assert.equal(f.calls.length, 3, "existing dependencies avoid installation on both builds");
});
test("public environment guard rejects every key outside the exact browser allowlist", () => {
  const allowed = { NEXT_PUBLIC_SITE_URL: "site", NEXT_PUBLIC_SUPABASE_URL: "origin", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site-key" };
  assert.equal(validatePublicEnvironment(allowed), allowed);
  for (const key of ["SUPABASE_SERVICE_ROLE_KEY", "BOOKING_VIEW_SECRET", "TURNSTILE_SECRET_KEY", "NEXT_PUBLIC_UNKNOWN", "NETLIFY_SITE_ID", "TURNSTILE_BYPASS_FOR_LOCAL_TESTING", "EMAIL_FROM", "VERCEL_ENV"]) {
    assert.throws(() => validatePublicEnvironment({ ...allowed, [key]: "forbidden" }), { code: "PUBLIC_ENV_KEY_REJECTED" });
  }
  for (const value of [null, [], "not an object"]) assert.throws(() => validatePublicEnvironment(value), { code: "PUBLIC_ENV_KEY_REJECTED" });
});
for (const platform of ["win32", "linux"]) {
  for (const turnstile of [true, false]) {
    test(`push public env uses only reviewed public values and suppresses child output (${platform}, Turnstile=${turnstile})`, async (t) => {
      const f = await fixture(t, { platform }); await synced(f); f.ioCalls.length = 0;
      if (!turnstile) await f.publicPut({ NETLIFY_SITE_ID: PUBLIC.NETLIFY_SITE_ID, NETLIFY_SITE_URL: PUBLIC.NETLIFY_SITE_URL });
      const expected = [
        ["NEXT_PUBLIC_SITE_URL", PUBLIC.NETLIFY_SITE_URL],
        ["NEXT_PUBLIC_SUPABASE_URL", PROJECT_ORIGIN],
        ["NEXT_PUBLIC_SUPABASE_ANON_KEY", jwt("anon")],
        ...(turnstile ? [["NEXT_PUBLIC_TURNSTILE_SITE_KEY", PUBLIC.NEXT_PUBLIC_TURNSTILE_SITE_KEY]] : []),
      ];
      const result = await f.cli(["--push-public-env"]);
      assert.equal(result.code, 0, result.stderr); assert.equal(result.stderr, "");
      assert.deepEqual(result.stdout.trim().split("\n").map(JSON.parse), expected.map(([key]) => ({ key, exitCode: 0 })));
      assert.deepEqual(f.calls.map((call) => call.args), expected.map(([key, value]) => [
        "--yes", `netlify-cli@${NETLIFY_CLI_VERSION}`, "env:set", key, value, "--site", PUBLIC.NETLIFY_SITE_ID, "--force",
      ]));
      for (const call of f.calls) {
        assert.deepEqual(call.options.stdio, ["ignore", "ignore", "ignore"]);
        assert.deepEqual(call.options.env, {
          pAtH: "fictional-path", SystemRoot: "C:\\Windows", TEMP: "fictional-temp", NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
        });
      }
      for (const secret of [jwt("service_role"), "inherited-secret", "inherited-netlify-secret", "inherited-booking-secret", "inherited-turnstile-secret"]) {
        assert.ok(!(JSON.stringify(f.calls) + result.stdout + result.stderr).includes(secret));
      }
      for (const [, value] of expected) assert.ok(!result.stdout.includes(value), "only key names and exit codes may be printed");
      assert.equal(f.reads(), 1); assertNoWrites(f); assertSafe(result);
    });
  }
}
for (const failureIndex of [0, 1, 3]) {
  test(`push public env stops at failing call ${failureIndex + 1} with a stable code`, async (t) => {
    const f = await fixture(t); await synced(f); f.ioCalls.length = 0;
    f.setSpawn(async () => ({ code: f.calls.length === failureIndex + 1 ? 17 : 0, output: `${jwt("service_role")} ${jwt("anon")}` }));
    const result = await expectCode(f, ["--push-public-env"], "PUBLIC_ENV_PROCESS_FAILED");
    assert.equal(f.calls.length, failureIndex + 1);
    const reports = result.stdout.trim().split("\n").map(JSON.parse);
    assert.equal(reports.length, failureIndex + 1); assert.equal(reports.at(-1).exitCode, 17);
    assert.ok(reports.slice(0, -1).every((report) => report.exitCode === 0));
    assert.ok(!result.stdout.includes(jwt("anon"))); assertNoWrites(f);
  });
}
test("push public env verifies stage ownership and reviewed credentials before any child", async (t) => {
  const f = await fixture(t);
  await expectCode(f, ["--push-public-env"], "STAGE_MISSING"); assert.equal(f.reads(), 0);
  await synced(f); f.ioCalls.length = 0;
  for (const changes of [
    { NEXT_PUBLIC_SUPABASE_URL: "https://wrong.supabase.co" },
    { NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("service_role") },
    { NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon", TEST_REF) },
    { SUPABASE_SERVICE_ROLE_KEY: "invalid" },
  ]) {
    f.setCredentials({ ...credentials(), ...changes });
    await expectCode(f, ["--push-public-env"], "CREDENTIALS_INVALID");
  }
  f.options.credentialLoader = async () => { throw new Error(jwt("service_role")); };
  await expectCode(f, ["--push-public-env"], "CREDENTIALS_INVALID");
  await f.stagePut(OWNER_MARKER, "{}");
  await expectCode(f, ["--push-public-env"], "STAGE_OWNER_INVALID");
  assert.deepEqual(f.calls, []); assertNoWrites(f);
});
test("environment helper clears inherited public values and optional Turnstile defaults empty", () => {
  const env = buildEnvironment({ PATH: "safe", NEXT_PUBLIC_SITE_URL: "test", PRIVATE_KEY: "no" }, { NETLIFY_SITE_URL: PUBLIC.NETLIFY_SITE_URL }, { origin: PROJECT_ORIGIN, anonKey: jwt("anon") });
  assert.equal(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY, ""); assert.equal(env.NEXT_PUBLIC_SITE_URL, PUBLIC.NETLIFY_SITE_URL);
  assert.ok(!Object.hasOwn(env, "PRIVATE_KEY"));
});
for (const [label, value] of [["service key", jwt("service_role")], ["TEST ref", TEST_REF]]) {
  for (const root of [".next", ".netlify", ".netlify/static/_next/static", ...OUTPUT_DEPENDENCIES.map((relative) => path.posix.dirname(relative))]) {
    test(`scan every binary output in ${root} for ${label}, never log values or paths`, async (t) => {
      const f = await fixture(t); await synced(f); await fs.mkdir(f.stagePath("node_modules"));
      f.setSpawn(async () => {
        await f.stagePut(".next/a.js", "safe"); await f.stagePut(".netlify/a.zip", "safe");
        await f.stagePut(`${root}/nested/private-named-file.bin`, Buffer.concat([Buffer.from([0, 255]), Buffer.from(value)]));
        return { code: 0 };
      });
      const result = await expectCode(f, ["--build"], "BUILD_SCAN_FAILED");
      assert.deepEqual(JSON.parse(result.stdout), { files: 3, passed: false });
      assert.ok(!(result.stdout + result.stderr).includes("private-named-file"));
      await expectCode(f, ["--deploy"], "BUILD_REQUIRED"); assert.equal(f.calls.length, 1);
    });
  }
}
test("build rejects invalid reviewed credentials and sanitizes loader/IO exceptions", async (t) => {
  const f = await fixture(t); await synced(f);
  for (const changes of [
    { NEXT_PUBLIC_SUPABASE_URL: "https://wrong.supabase.co" }, { NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon", TEST_REF) },
    { SUPABASE_SERVICE_ROLE_KEY: "invalid" }, { NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("service_role") },
  ]) {
    f.setCredentials({ ...credentials(), ...changes }); await expectCode(f, ["--build"], "CREDENTIALS_INVALID");
  }
  f.options.credentialLoader = async () => { throw new Error(jwt("service_role")); };
  await expectCode(f, ["--build"], "CREDENTIALS_INVALID"); assert.deepEqual(f.calls, []);
  f.options.fs.lstat = async () => { throw new Error(jwt("service_role")); };
  await expectCode(f, ["--sync"], "FILESYSTEM_OPERATION_FAILED");
});
test("env files anywhere including dependencies and unsafe links stop build before spawn", async (t) => {
  const f = await fixture(t); await synced(f);
  for (const relative of [".env.production", "node_modules/fixture/.env", "nested/.dev.vars.backup"]) {
    await f.stagePut(relative, "forbidden");
    await expectCode(f, ["--build"], "STAGE_ENV_FILE_FOUND");
    await fs.unlink(f.stagePath(relative));
  }
  const stat = f.options.fs.lstat;
  f.options.fs.lstat = async (file, ...args) => file === path.win32.join(STAGE_ROOT, "node_modules") ? linkStat : stat(file, ...args);
  await expectCode(f, ["--build"], "UNSAFE_FILESYSTEM_ENTRY"); assert.deepEqual(f.calls, []);
});
test("post-build output links, missing outputs and injected env files fail closed", async (t) => {
  const f = await fixture(t); await synced(f); await fs.mkdir(f.stagePath("node_modules"));
  f.setSpawn(async () => ({ code: 0 }));
  await expectCode(f, ["--build"], "BUILD_DIRECTORY_UNSAFE");
  f.setSpawn(async () => { await fs.mkdir(f.stagePath(".next")); return { code: 0 }; });
  await expectCode(f, ["--build"], "BUILD_OUTPUT_MISSING");
  f.setSpawn(async () => {
    await f.stagePut(".next/a.js", "safe"); await f.stagePut(".netlify/link", "unsafe"); return { code: 0 };
  });
  const stat = f.options.fs.lstat;
  f.options.fs.lstat = async (file, ...args) => file === path.win32.join(STAGE_ROOT, ".netlify", "link") ? linkStat : stat(file, ...args);
  await expectCode(f, ["--build"], "UNSAFE_FILESYSTEM_ENTRY");
  f.options.fs.lstat = stat;
  f.setSpawn(async () => { await f.stagePut(".next/.env", "forbidden"); return { code: 0 }; });
  await expectCode(f, ["--build"], "STAGE_ENV_FILE_FOUND");
});
for (const relative of OUTPUT_DEPENDENCIES) {
  test(`nested output link in ${relative} fails preflight before any output removal or link traversal`, async (t) => {
    const f = await fixture(t); await built(f);
    await f.stagePut(relative, "mocked link");
    const target = path.win32.join(STAGE_ROOT, relative);
    const stat = f.options.fs.lstat; const readFile = f.options.fs.readFile;
    f.options.fs.lstat = async (file, ...args) => file === target ? linkStat : stat(file, ...args);
    f.options.fs.readFile = async (file, ...args) => {
      assert.notEqual(file, target, "links must never be followed");
      return readFile(file, ...args);
    };
    const calls = f.calls.length; f.ioCalls.length = 0;
    await expectCode(f, ["--deploy"], "UNSAFE_FILESYSTEM_ENTRY"); assertNoWrites(f);
    await expectCode(f, ["--build"], "UNSAFE_FILESYSTEM_ENTRY");
    assert.equal(f.calls.length, calls);
    assert.ok(!f.ioCalls.some(([name, file]) => ["unlink", "rmdir"].includes(name)
      && [".next", ".netlify"].some((root) => file.startsWith(path.win32.join(STAGE_ROOT, root)))));
    assert.equal(await fs.readFile(f.stagePath(".next/server/app.js"), "utf8"), "safe next output");
  });
  for (const name of [".env.local", ".dev.vars.backup"]) {
    test(`nested output ${name} in ${relative} fails closed before and after build`, async (t) => {
      const f = await fixture(t); await synced(f); await fs.mkdir(f.stagePath("node_modules"));
      const envFile = `${path.posix.dirname(relative)}/${name}`;
      await f.stagePut(envFile, "forbidden");
      await expectCode(f, ["--build"], "STAGE_ENV_FILE_FOUND"); assert.equal(f.calls.length, 0);
      await fs.unlink(f.stagePath(envFile));
      f.setSpawn(async () => {
        await f.stagePut(".next/a.js", "safe"); await f.stagePut(".netlify/a.js", "safe");
        await f.stagePut(envFile, "forbidden"); return { code: 0 };
      });
      await expectCode(f, ["--build"], "STAGE_ENV_FILE_FOUND");
      await assert.rejects(fs.lstat(f.stagePath(BUILD_STAMP)), { code: "ENOENT" });
    });
  }
}
test("zero-exit no-op rebuild cannot certify old outputs", async (t) => {
  const f = await fixture(t); await built(f);
  await f.stagePut("changed-source.js", "changed");
  f.setSpawn(async () => ({ code: 0 }));
  await expectCode(f, ["--build"], "BUILD_DIRECTORY_UNSAFE");
  await expectCode(f, ["--deploy"], "BUILD_REQUIRED");
});
test("Next-generated type references/cache may change during build but remain deployment-bound", async (t) => {
  const f = await fixture(t); await synced(f); await fs.mkdir(f.stagePath("node_modules"));
  await f.stagePut("next-env.d.ts", 'import "./.next/dev/types/routes.d.ts";');
  f.setSpawn(async (call) => {
    if (call.args.includes("build")) {
      await f.stagePut(".next/a", "safe"); await f.stagePut(".netlify/a", "safe");
      await fs.mkdir(f.stagePath(".netlify/static/_next/static"), { recursive: true });
      await f.stagePut("next-env.d.ts", 'import "./.next/types/routes.d.ts";');
      await f.stagePut("tsconfig.tsbuildinfo", "generated cache");
    }
    return { code: 0, output: JSON.stringify(DEPLOY) };
  });
  const result = await f.cli(["--build"]); assert.equal(result.code, 0, result.stderr);
  assert.equal((await f.cli(["--deploy"])).code, 0);
  await f.stagePut("next-env.d.ts", "modified after build");
  await expectCode(f, ["--deploy"], "BUILD_STAMP_INVALID");
});
test("source mutation during build prevents a mismatched success stamp", async (t) => {
  const f = await fixture(t); await synced(f); await fs.mkdir(f.stagePath("node_modules"));
  await f.stagePut("app.js", "original input");
  f.setSpawn(async () => {
    await f.stagePut(".next/a", "output from original input"); await f.stagePut(".netlify/a", "safe");
    await f.stagePut("app.js", "changed input"); return { code: 0 };
  });
  await expectCode(f, ["--build"], "BUILD_INPUT_CHANGED");
  await expectCode(f, ["--deploy"], "BUILD_REQUIRED");
});
test("public config mutation during build prevents stamp", async (t) => {
  const f = await fixture(t); await synced(f); await fs.mkdir(f.stagePath("node_modules"));
  f.setSpawn(async () => {
    await f.stagePut(".next/a", "safe"); await f.stagePut(".netlify/a", "safe");
    await f.publicPut({ ...PUBLIC, NETLIFY_SITE_URL: "https://changed.netlify.app" }); return { code: 0 };
  });
  await expectCode(f, ["--build"], "PUBLIC_CONFIG_CHANGED");
  await assert.rejects(fs.stat(f.stagePath(BUILD_STAMP)), { code: "ENOENT" });
});
test("install/build/start/interruption errors have stable codes and invalidate previous success", async (t) => {
  const f = await fixture(t); await synced(f);
  f.setSpawn(async () => ({ code: 17 })); await expectCode(f, ["--build"], "NPM_CI_FAILED"); assert.equal(f.calls.length, 1);
  await fs.mkdir(f.stagePath("node_modules"));
  await expectCode(f, ["--build"], "BUILD_PROCESS_FAILED");
  f.setSpawn(async () => { throw new Error(jwt("service_role")); }); await expectCode(f, ["--build"], "PROCESS_START_FAILED");
  f.setSpawn(async () => ({ code: null })); await expectCode(f, ["--build"], "PROCESS_INTERRUPTED");
  f.setSpawn(async () => {
    await f.stagePut(".next/a", "safe"); await f.stagePut(".netlify/a", "safe"); return { code: 0 };
  });
  assert.equal((await f.cli(["--build"])).code, 0);
  f.setSpawn(async () => ({ code: 1 })); await expectCode(f, ["--build"], "BUILD_PROCESS_FAILED");
  await expectCode(f, ["--deploy"], "BUILD_REQUIRED");
});
for (const production of [false, true]) {
  for (const platform of ["win32", "linux"]) {
    test(`deploy is no-build and projects only safe JSON (production=${production}, ${platform})`, async (t) => {
      const f = await fixture(t, { platform }); await built(f); f.ioCalls.length = 0;
      const reads = f.reads();
      const result = await f.cli(production ? ["--deploy", "--prod"] : ["--deploy"]);
      assert.equal(result.code, 0, result.stderr);
      const lines = result.stdout.trim().split("\n").map(JSON.parse);
      if (production) assert.deepEqual(lines.shift(), { warning: "PRODUCTION_DEPLOY_CONSUMES_NETLIFY_CREDITS", credits: 15 });
      assert.deepEqual(lines, [DEPLOY]); assertSafe(result); assertNoWrites(f);
      const call = f.calls.at(-1);
      assert.deepEqual(call.args, ["--yes", `netlify-cli@${NETLIFY_CLI_VERSION}`, "deploy", "--no-build", "--dir", ".netlify/static", "--site", PUBLIC.NETLIFY_SITE_ID, "--json", ...(production ? ["--prod"] : [])]);
      assert.equal(path.win32.resolve(call.options.cwd, call.args[call.args.indexOf("--dir") + 1]), path.win32.join(STAGE_ROOT, ".netlify", "static"));
      assert.deepEqual(call.options.stdio, ["ignore", "pipe", "ignore"]);
      assert.equal(f.reads(), reads, "deploy never reads credentials");
      assert.equal(call.options.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, undefined);
    });
  }
}
test("deploy requires real non-link static output and the _next/static prefix inside the verified stage", async (t) => {
  const f = await fixture(t); await built(f); f.ioCalls.length = 0;
  const stat = f.options.fs.lstat; const realpath = f.options.fs.realpath;
  const fileStat = { ...directoryStat, isDirectory: () => false, isFile: () => true };
  const calls = f.calls.length;
  for (const relative of [".netlify", ".netlify/static", ".netlify/static/_next", ".netlify/static/_next/static"]) {
    const target = path.win32.join(STAGE_ROOT, relative);
    for (const unsafe of [null, linkStat, fileStat]) {
      f.options.fs.lstat = async (file, ...args) => {
        if (file !== target) return stat(file, ...args);
        if (!unsafe) throw Object.assign(new Error("fictional missing directory"), { code: "ENOENT" });
        return unsafe;
      };
      await expectCode(f, ["--deploy"], "DEPLOY_STATIC_INVALID");
    }
    f.options.fs.lstat = stat;
    f.options.fs.realpath = async (file) => file === target ? "E:\\redirected" : realpath(file);
    await expectCode(f, ["--deploy"], "DEPLOY_STATIC_INVALID");
    f.options.fs.realpath = realpath;
  }
  assert.equal(f.calls.length, calls, "invalid CDN roots must never spawn deploy"); assertNoWrites(f);
});
test("the build stamp binds CDN CSS, brand and font bytes and rejects added static output", async (t) => {
  const f = await fixture(t); await synced(f); await fs.mkdir(f.stagePath("node_modules"));
  const outputs = [".netlify/static/_next/static/chunks/main.css", ".netlify/static/brand/logo.svg", ".netlify/static/fonts/site.woff2"];
  f.setSpawn(async () => {
    await f.stagePut(".next/server/app.js", "safe next output");
    await f.stagePut(".netlify/functions-internal/server.zip", "safe function");
    for (const relative of outputs) await f.stagePut(relative, "original CDN bytes");
    return { code: 0 };
  });
  const result = await f.cli(["--build"]); assert.equal(result.code, 0, result.stderr);
  const calls = f.calls.length;
  for (const relative of outputs) {
    await f.stagePut(relative, "changed CDN bytes");
    await expectCode(f, ["--deploy"], "BUILD_STAMP_INVALID");
    await f.stagePut(relative, "original CDN bytes");
  }
  await f.stagePut(".netlify/static/_next/static/chunks/extra.css", "new CDN bytes");
  await expectCode(f, ["--deploy"], "BUILD_STAMP_INVALID");
  assert.equal(f.calls.length, calls, "modified CDN output must never spawn deploy");
});
test("the build stamp binds every nested output dependency file and directory", async (t) => {
  const f = await fixture(t); await synced(f); await fs.mkdir(f.stagePath("node_modules"));
  f.setSpawn(async () => {
    for (const relative of OUTPUT_DEPENDENCIES) await f.stagePut(relative, "original bundled dependency");
    await fs.mkdir(f.stagePath(".netlify/static/_next/static"), { recursive: true });
    return { code: 0, output: JSON.stringify(DEPLOY) };
  });
  const build = await f.cli(["--build"]); assert.equal(build.code, 0, build.stderr);
  assert.deepEqual(JSON.parse(build.stdout), { files: 2, passed: true });
  const deploy = await f.cli(["--deploy"]); assert.equal(deploy.code, 0, deploy.stderr);
  const calls = f.calls.length;
  for (const relative of OUTPUT_DEPENDENCIES) {
    await f.stagePut(relative, "modified bundled dependency");
    await expectCode(f, ["--deploy"], "BUILD_STAMP_INVALID");
    await f.stagePut(relative, "original bundled dependency");
    const added = `${path.posix.dirname(relative)}/extra`;
    await f.stagePut(added, "new bundled dependency");
    await expectCode(f, ["--deploy"], "BUILD_STAMP_INVALID");
    await fs.unlink(f.stagePath(added));
    await fs.mkdir(f.stagePath(added));
    await expectCode(f, ["--deploy"], "BUILD_STAMP_INVALID");
    await fs.rmdir(f.stagePath(added));
  }
  assert.equal(f.calls.length, calls, "modified bundled dependencies must never spawn deploy");
});
test("deploy rejects missing success, modified public config/TOML/source/output and corrupt stamp", async (t) => {
  const f = await fixture(t); await synced(f); await expectCode(f, ["--deploy"], "BUILD_REQUIRED");
  await built(f); const stamp = await fs.readFile(f.stagePath(BUILD_STAMP));
  await f.publicPut({ ...PUBLIC, NETLIFY_SITE_ID: "aaaaaaaa-1234-4abc-8def-123456789abc" });
  await expectCode(f, ["--deploy"], "BUILD_STAMP_INVALID"); await f.publicPut(PUBLIC);
  await f.stagePut("netlify.toml", `${GENERATED_TOML}# extra\n`); await expectCode(f, ["--deploy"], "CONFIG_INVALID");
  await f.stagePut("netlify.toml", GENERATED_TOML);
  await f.stagePut("new-source.js", "modified"); await expectCode(f, ["--deploy"], "BUILD_STAMP_INVALID");
  await fs.unlink(f.stagePath("new-source.js"));
  await f.stagePut(".next/server/app.js", "modified"); await expectCode(f, ["--deploy"], "BUILD_STAMP_INVALID");
  await f.stagePut(".next/server/app.js", "safe next output");
  await f.stagePut(BUILD_STAMP, "{"); await expectCode(f, ["--deploy"], "BUILD_STAMP_INVALID");
  await f.stagePut(BUILD_STAMP, stamp);
  await f.stagePut(".dev.vars", "forbidden"); await expectCode(f, ["--deploy"], "STAGE_ENV_FILE_FOUND");
  assert.equal(f.calls.length, 2, "none of the rejected deploys spawns a child");
});
test("deploy process/output failures never forward raw child output", async (t) => {
  const f = await fixture(t); await built(f);
  for (const [result, code] of [
    [{ code: 9, output: jwt("service_role") }, "DEPLOY_PROCESS_FAILED"],
    [{ code: 0, output: jwt("service_role") }, "DEPLOY_OUTPUT_INVALID"],
    [{ code: 0, output: JSON.stringify({ ...DEPLOY, deploy_url: `https://example.org/${jwt("service_role")}` }) }, "DEPLOY_OUTPUT_INVALID"],
    [{ code: 0, output: "x".repeat(1024 * 1024 + 1) }, "PROCESS_OUTPUT_TOO_LARGE"],
  ]) {
    f.setSpawn(async () => result); await expectCode(f, ["--deploy"], code);
  }
});
test("deploy output parser rejects wrong field types/control chars and ignores unrelated fields", () => {
  assert.deepEqual(parseDeployOutput(JSON.stringify({ ...DEPLOY, unexpected: "ignored" })), DEPLOY);
  for (const value of [null, [], {}, { ...DEPLOY, deploy_id: "bad\n" }, { ...DEPLOY, deploy_url: "https://name.netlify.app/" }, { ...DEPLOY, deploy_url: 123 }]) {
    assert.throws(() => parseDeployOutput(JSON.stringify(value)), { code: "DEPLOY_OUTPUT_INVALID" });
  }
});
