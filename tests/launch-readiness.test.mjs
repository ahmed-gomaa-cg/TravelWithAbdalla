import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  ACCESS_PATHS,
  APPROVED_STAGE,
  LaunchAuditError,
  auditWranglerConfig,
  checkAnonymousAccess,
  parseArguments,
  parseConfigJson,
  readConfigJson,
  validateStageArgument,
} from "../scripts/verify-launch-readiness.mjs";

function jwt(payload) {
  return [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify(payload)).toString("base64url"),
    "signature-for-test-only",
  ].join(".");
}

function validConfig() {
  return {
    name: "travel-with-abdallah-test",
    main: ".cloudflare-build/.open-next/worker.js",
    vars: {
      NEXT_PUBLIC_SITE_URL: "https://travel-with-abdallah-test.ahmed-gomaa-mohammed1995.workers.dev",
      NEXT_PUBLIC_SUPABASE_URL: "https://yeoldqraolbecekrxvfs.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt({ role: "anon", ref: "yeoldqraolbecekrxvfs", filler: "x".repeat(80) }),
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0xTESTPUBLICKEY12345",
      TURNSTILE_BYPASS_FOR_LOCAL_TESTING: "",
      EMAIL_FROM: "",
      VERCEL_ENV: "production",
    },
    assets: { directory: ".cloudflare-build/.open-next/assets", binding: "ASSETS" },
  };
}

function errorCode(error) {
  return error instanceof LaunchAuditError && error.code;
}

test("module import is side-effect free and does not autorun", async () => {
  let output = "";
  const originalWrite = process.stdout.write;
  process.stdout.write = function capture(chunk) {
    output += String(chunk);
    return true;
  };
  try {
    const imported = await import(`../scripts/verify-launch-readiness.mjs?purity=${Date.now()}`);
    assert.equal(typeof imported.runAudit, "function");
  } finally {
    process.stdout.write = originalWrite;
  }
  assert.equal(output, "");
});

test("arguments accept only the fixed stage and optional anonymous access check", () => {
  assert.deepEqual(parseArguments(["--stage", APPROVED_STAGE]), { stage: APPROVED_STAGE, checkAccess: false });
  assert.deepEqual(parseArguments(["--check-access", "--stage", APPROVED_STAGE]), { stage: APPROVED_STAGE, checkAccess: true });
  for (const argv of [
    [],
    ["--stage"],
    ["--stage", "D:\\"],
    ["--stage", String.raw`E:\ZadLoop\TravelWithAbdalla-secret-free-stage\..\other`],
    ["--stage", APPROVED_STAGE, "--output", "report.json"],
    ["--stage", APPROVED_STAGE, "--check-access", "--check-access"],
  ]) assert.throws(() => parseArguments(argv), (error) => Boolean(errorCode(error)), JSON.stringify(argv));
  assert.equal(validateStageArgument(APPROVED_STAGE), APPROVED_STAGE);
});

test("JSON parsing fails closed for malformed, oversized, and non-object input", () => {
  for (const value of ["{", "[]", "null", `{"x":"${"a".repeat(70_000)}"}`]) {
    assert.throws(() => parseConfigJson(value), (error) => Boolean(errorCode(error)));
  }
  assert.deepEqual(parseConfigJson("\uFEFF{\"name\":\"safe\"}"), { name: "safe" });
});

test("config reader rejects symlinks without reading them and handles test-only temp fixtures", async () => {
  let readCalled = false;
  await assert.rejects(
    readConfigJson("ignored", {
      lstat: async () => ({ isSymbolicLink: () => true, isFile: () => false, size: 0 }),
      readFile: async () => { readCalled = true; return "{}"; },
    }),
    (error) => errorCode(error) === "CONFIG_FILE_UNSAFE",
  );
  assert.equal(readCalled, false);

  const directory = await mkdtemp(path.join(tmpdir(), "twa-launch-readiness-"));
  const fixture = path.join(directory, "wrangler.jsonc");
  try {
    await writeFile(fixture, JSON.stringify(validConfig()), "utf8");
    const parsed = await readConfigJson(fixture);
    assert.equal(parsed.name, "travel-with-abdallah-test");
    await writeFile(fixture, "{malformed", "utf8");
    await assert.rejects(readConfigJson(fixture), (error) => errorCode(error) === "CONFIG_JSON_INVALID");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("config audit reports states and private names without echoing any values", () => {
  const config = validConfig();
  const secretSentinel = "DO-NOT-ECHO-PRIVATE-VALUE";
  config.vars.SUPABASE_SERVICE_ROLE_KEY = secretSentinel;
  config.vars.RESEND_API_KEY = `${secretSentinel}-MAIL`;
  const report = auditWranglerConfig(config);
  assert.deepEqual(report.plaintextPrivateNames, ["RESEND_API_KEY", "SUPABASE_SERVICE_ROLE_KEY"]);
  assert.ok(report.violations.some((item) => item.code === "PLAINTEXT_PRIVATE_VARIABLE_NAMES"));
  assert.doesNotMatch(JSON.stringify(report), new RegExp(secretSentinel));
  assert.equal(report.configStates.find((item) => item.name === "EMAIL_FROM")?.state, "MISSING");
  assert.equal(report.configStates.find((item) => item.name === "NEXT_PUBLIC_SUPABASE_ANON_KEY")?.state, "PLAUSIBLE_ANON_FOR_TEST_PROJECT");
});

test("script source has no environment-file loader, shell, deployment, or file-write capability", async () => {
  const source = await readFile(new URL("../scripts/verify-launch-readiness.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /process\.env|dotenv|\.env(?:\.local)?/i);
  assert.doesNotMatch(source, /child_process|execFile|spawn\(|wrangler\s+deploy|fetch\([^)]*,\s*\{[^}]*method:\s*["'](?:POST|PUT|PATCH|DELETE)/is);
  assert.doesNotMatch(source, /writeFile|appendFile|createWriteStream|rm\(|unlink\(/);
});

test("anonymous access check uses only five fixed GETs, never follows redirects, and reads no bodies", async () => {
  const calls = [];
  const fetchStub = async (input, init) => {
    calls.push({ url: String(input), init });
    return new Response(null, {
      status: 302,
      headers: { location: "https://team.cloudflareaccess.com/cdn-cgi/access/login" },
    });
  };
  const results = await checkAnonymousAccess(fetchStub);
  assert.deepEqual(results.map((item) => item.path), ACCESS_PATHS);
  assert.ok(results.every((item) => item.state === "BLOCKED_BY_CLOUDFLARE_ACCESS" && item.status === 302));
  assert.equal(calls.length, 5);
  for (let index = 0; index < calls.length; index += 1) {
    const call = calls[index];
    assert.equal(new URL(call.url).pathname, ACCESS_PATHS[index]);
    assert.equal(new URL(call.url).origin, "https://travel-with-abdallah-test.ahmed-gomaa-mohammed1995.workers.dev");
    assert.equal(call.init.method, "GET");
    assert.equal(call.init.redirect, "manual");
    assert.equal("body" in call.init, false);
  }
});

test("anonymous access check fails closed when a route is not an exact Access redirect", async () => {
  let count = 0;
  const results = await checkAnonymousAccess(async () => {
    count += 1;
    return count === 3
      ? new Response(null, { status: 200 })
      : new Response(null, { status: 302, headers: { location: "https://not-access.example/login" } });
  });
  assert.ok(results.every((item) => item.state === "NOT_STRICTLY_BLOCKED"));
});
