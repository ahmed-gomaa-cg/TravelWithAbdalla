import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  ANONYMOUS_TABLE_PROBES,
  APPROVED_CREDENTIALS_FILE,
  EXPECTED_REQUEST_COUNT,
  MAX_CREDENTIAL_BYTES,
  PRODUCTION_TABLES,
  ProductionReadonlyError,
  loadApprovedCredentials,
  parseArguments,
  parseCredentialsEnv,
  runCli,
  runRemoteAudit,
  validateCredentials,
} from "../scripts/verify-production-readonly.mjs";
import { prepareArtifacts } from "../scripts/prepare-production-schema.mjs";

const FIXED_NOW = 1_800_000_000_000;
const SECRET_SENTINEL = "DO-NOT-PRINT-THIS-FAKE-KEY";

function jwt(payload, signature = "fake-signature-for-tests-only") {
  return [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify(payload)).toString("base64url"),
    signature,
  ].join(".");
}

function credentials(overrides = {}) {
  return {
    NEXT_PUBLIC_SUPABASE_URL: "https://wvcuegumvlwbsxwhzxqz.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt({ ref: "wvcuegumvlwbsxwhzxqz", role: "anon", exp: 2_000_000_000 }),
    SUPABASE_SERVICE_ROLE_KEY: jwt({ ref: "wvcuegumvlwbsxwhzxqz", role: "service_role", exp: 2_000_000_000 }),
    ...overrides,
  };
}

function credentialsText(value = credentials()) {
  return [
    "# test-only fake JWTs",
    `NEXT_PUBLIC_SUPABASE_URL='${value.NEXT_PUBLIC_SUPABASE_URL}'`,
    `NEXT_PUBLIC_SUPABASE_ANON_KEY=\"${value.NEXT_PUBLIC_SUPABASE_ANON_KEY}\"`,
    `SUPABASE_SERVICE_ROLE_KEY=${value.SUPABASE_SERVICE_ROLE_KEY}`,
    "",
  ].join("\r\n");
}

function outputCollector() {
  let value = "";
  return {
    stream: { write(chunk) { value += String(chunk); return true; } },
    value: () => value,
  };
}

function errorCode(error) {
  return error instanceof ProductionReadonlyError ? error.code : undefined;
}

function restResponse(status, onCancel = () => {}) {
  return {
    status,
    headers: { get: () => null },
    body: {
      async cancel() { onCancel(); },
      async getReader() { throw new Error("REST body must never be read"); },
    },
    async json() { throw new Error("REST body must never be parsed"); },
    async text() { throw new Error("REST body must never be read"); },
  };
}

function jsonResponse(payload, { status = 200, contentType = "application/json" } = {}) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  return new Response(body, { status, headers: { "content-type": contentType } });
}

function successfulFetch({ bucketPayload, authPayload, override } = {}) {
  const calls = [];
  let canceledRestBodies = 0;
  const buckets = bucketPayload ?? [
    { id: "public-media", public: true, file_size_limit: 5_242_880 },
    { id: "payment-receipts", public: false, file_size_limit: 5_242_880 },
  ];
  const auth = authPayload ?? {
    disable_signup: false,
    mailer_autoconfirm: false,
    external: { email: true, phone: false },
  };
  const fetchImpl = async (input, init) => {
    const index = calls.length;
    calls.push({ url: String(input), init });
    if (override) {
      const replacement = await override({ index, input: String(input), init });
      if (replacement !== undefined) return replacement;
    }
    if (index < PRODUCTION_TABLES.length) {
      return restResponse(200, () => { canceledRestBodies += 1; });
    }
    const anonIndex = index - PRODUCTION_TABLES.length;
    if (anonIndex >= 0 && anonIndex < ANONYMOUS_TABLE_PROBES.length) {
      const status = anonIndex === 0 ? 200 : (anonIndex % 2 === 0 ? 403 : 401);
      return restResponse(status, () => { canceledRestBodies += 1; });
    }
    if (index === EXPECTED_REQUEST_COUNT - 2) return jsonResponse(buckets);
    if (index === EXPECTED_REQUEST_COUNT - 1) return jsonResponse(auth);
    throw new Error("unexpected request");
  };
  return { fetchImpl, calls, canceledRestBodies: () => canceledRestBodies };
}

function fakeLoadIO(text = credentialsText()) {
  const bytes = Buffer.from(text, "utf8");
  return {
    async lstat(file) {
      assert.equal(file, APPROVED_CREDENTIALS_FILE);
      return { isSymbolicLink: () => false, isFile: () => true, size: bytes.length };
    },
    async readFile(file) {
      assert.equal(file, APPROVED_CREDENTIALS_FILE);
      return bytes;
    },
  };
}

test("module import is side-effect free", async () => {
  let output = "";
  const originalWrite = process.stdout.write;
  process.stdout.write = function capture(chunk) {
    output += String(chunk);
    return true;
  };
  try {
    const imported = await import(`../scripts/verify-production-readonly.mjs?purity=${Date.now()}`);
    assert.equal(typeof imported.runRemoteAudit, "function");
    assert.equal(typeof imported.runCli, "function");
  } finally {
    process.stdout.write = originalWrite;
  }
  assert.equal(output, "");
});

test("frozen 27-table inventory exactly matches the trusted migration builder order", async () => {
  const artifacts = await prepareArtifacts();
  assert.equal(Object.isFrozen(PRODUCTION_TABLES), true);
  assert.equal(PRODUCTION_TABLES.length, 27);
  assert.deepEqual(PRODUCTION_TABLES, artifacts.objects.tables);
});

test("arguments allow only offline default or one explicit remote flag", () => {
  assert.deepEqual(parseArguments([]), { mode: "offline" });
  assert.deepEqual(parseArguments(["--check-remote"]), { mode: "remote" });
  for (const argv of [
    ["--check-remote", "--check-remote"],
    ["--file", "other.env"],
    ["--check-remote", "other"],
    ["--help"],
  ]) {
    assert.throws(() => parseArguments(argv), (error) => errorCode(error) === "INVALID_ARGUMENTS");
  }
});

test("strict dotenv parser supports BOM, comments, blanks, and safe quotes", () => {
  const source = `\uFEFF# comment\n\nNEXT_PUBLIC_SUPABASE_URL = 'https://wvcuegumvlwbsxwhzxqz.supabase.co' # fixed\nNEXT_PUBLIC_SUPABASE_ANON_KEY = \"${credentials().NEXT_PUBLIC_SUPABASE_ANON_KEY}\"\nSUPABASE_SERVICE_ROLE_KEY=${credentials().SUPABASE_SERVICE_ROLE_KEY}\n`;
  const parsed = parseCredentialsEnv(source);
  assert.equal(parsed.NEXT_PUBLIC_SUPABASE_URL, "https://wvcuegumvlwbsxwhzxqz.supabase.co");
  assert.equal(Object.keys(parsed).length, 3);
});

test("strict dotenv parser rejects unknown, duplicate, malformed, empty, interpolated, and missing values", () => {
  const valid = credentialsText();
  const invalidCases = [
    `${valid}FUTURE_KEY=value\n`,
    `${valid}NEXT_PUBLIC_SUPABASE_URL=https://wvcuegumvlwbsxwhzxqz.supabase.co\n`,
    valid.replace("NEXT_PUBLIC_SUPABASE_URL=", "not valid "),
    valid.replace(/NEXT_PUBLIC_SUPABASE_URL='[^']*'/, "NEXT_PUBLIC_SUPABASE_URL="),
    valid.replace(/NEXT_PUBLIC_SUPABASE_URL='[^']*'/, "NEXT_PUBLIC_SUPABASE_URL=${PROJECT_URL}"),
    valid.replace(/^SUPABASE_SERVICE_ROLE_KEY=.*\r?\n/m, ""),
  ];
  for (const source of invalidCases) {
    assert.throws(() => parseCredentialsEnv(source), (error) => Boolean(errorCode(error)));
  }
});

test("credential validation checks fixed origin, project, roles, expiry, and distinct fake JWTs", () => {
  assert.doesNotThrow(() => validateCredentials(credentials(), FIXED_NOW));
  const anon = credentials().NEXT_PUBLIC_SUPABASE_ANON_KEY;
  for (const [overrides, code] of [
    [{ NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid" }, "PROJECT_ORIGIN_MISMATCH"],
    [{ NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt({ ref: "wrongprojectrefwrong", role: "anon" }) }, "JWT_PROJECT_MISMATCH"],
    [{ NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt({ ref: "wvcuegumvlwbsxwhzxqz", role: "service_role" }) }, "JWT_ROLE_MISMATCH"],
    [{ NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt({ ref: "wvcuegumvlwbsxwhzxqz", role: "anon", exp: 1 }) }, "JWT_EXPIRED_OR_INVALID_EXP"],
    [{ SUPABASE_SERVICE_ROLE_KEY: anon }, "JWT_KEYS_NOT_DISTINCT"],
    [{ NEXT_PUBLIC_SUPABASE_ANON_KEY: "not-a-jwt" }, "JWT_INVALID"],
  ]) {
    assert.throws(
      () => validateCredentials(credentials(overrides), FIXED_NOW),
      (error) => errorCode(error) === code,
      code,
    );
  }
});

test("fixed credential reader rejects symlinks and unsafe sizes before reading", async () => {
  let readCalled = false;
  await assert.rejects(
    loadApprovedCredentials({
      lstat: async (file) => {
        assert.equal(file, APPROVED_CREDENTIALS_FILE);
        return { isSymbolicLink: () => true, isFile: () => false, size: 10 };
      },
      readFile: async () => { readCalled = true; return Buffer.alloc(0); },
    }, FIXED_NOW),
    (error) => errorCode(error) === "CREDENTIAL_FILE_UNSAFE",
  );
  assert.equal(readCalled, false);

  for (const size of [0, MAX_CREDENTIAL_BYTES + 1]) {
    await assert.rejects(
      loadApprovedCredentials({
        lstat: async () => ({ isSymbolicLink: () => false, isFile: () => true, size }),
        readFile: async () => { readCalled = true; return Buffer.alloc(0); },
      }, FIXED_NOW),
      (error) => errorCode(error) === "CREDENTIAL_FILE_SIZE_INVALID",
    );
  }
  assert.equal(readCalled, false);
});

test("remote audit performs exactly 36 fixed GETs with role-correct headers and no REST body reads", async () => {
  const mock = successfulFetch();
  const report = await runRemoteAudit(credentials(), {
    fetchImpl: mock.fetchImpl,
    now: () => FIXED_NOW,
  });

  assert.equal(mock.calls.length, EXPECTED_REQUEST_COUNT);
  assert.equal(mock.canceledRestBodies(), 34);
  assert.equal(report.auditComplete, true);
  assert.equal(report.infrastructureChecksPassed, true);
  assert.equal(report.authSignupDisabled, false);
  assert.equal(report.launchReady, false);
  assert.equal(report.status, "NOT_READY");
  assert.equal(report.jwtSignatureVerified, false);
  assert.deepEqual(report.serviceTableReads.map(({ table }) => table), PRODUCTION_TABLES);
  assert.deepEqual(
    report.anonymousReadProbes.map(({ table }) => table),
    ANONYMOUS_TABLE_PROBES.map(({ table }) => table),
  );
  assert.deepEqual(report.anonymousReadProbes.map(({ status }) => status), [200, 401, 403, 401, 403, 401, 403]);
  assert.deepEqual(report.storageBuckets, [
    { id: "payment-receipts", public: false, fileSizeLimit: 5_242_880 },
    { id: "public-media", public: true, fileSizeLimit: 5_242_880 },
  ]);
  assert.deepEqual(report.authSettings, {
    disableSignup: false,
    mailerAutoconfirm: false,
    externalEmail: true,
    externalPhone: false,
  });

  const expectedRestTables = [...PRODUCTION_TABLES, ...ANONYMOUS_TABLE_PROBES.map(({ table }) => table)];
  for (let index = 0; index < mock.calls.length; index += 1) {
    const call = mock.calls[index];
    const url = new URL(call.url);
    assert.equal(url.origin, "https://wvcuegumvlwbsxwhzxqz.supabase.co");
    assert.equal(call.init.method, "GET");
    assert.equal(call.init.redirect, "manual");
    assert.equal("body" in call.init, false);
    assert.ok(call.init.signal instanceof AbortSignal);
    const expectedKey = index < PRODUCTION_TABLES.length || index === EXPECTED_REQUEST_COUNT - 2
      ? credentials().SUPABASE_SERVICE_ROLE_KEY
      : credentials().NEXT_PUBLIC_SUPABASE_ANON_KEY;
    assert.equal(call.init.headers.apikey, expectedKey);
    assert.equal(call.init.headers.authorization, `Bearer ${expectedKey}`);

    if (index < 34) {
      assert.equal(url.pathname, `/rest/v1/${expectedRestTables[index]}`);
      assert.equal(url.search, "?select=*&limit=0");
    } else if (index === 34) {
      assert.equal(url.pathname, "/storage/v1/bucket");
      assert.equal(url.search, "");
    } else {
      assert.equal(url.pathname, "/auth/v1/settings");
      assert.equal(url.search, "");
    }
  }
});

test("open signup is an exit-zero NOT_READY blocker, and disabled signup never makes launch ready", async () => {
  for (const disableSignup of [false, true]) {
    const mock = successfulFetch({
      authPayload: {
        disable_signup: disableSignup,
        mailer_autoconfirm: false,
        external: { email: true, phone: false },
      },
    });
    const stdout = outputCollector();
    const stderr = outputCollector();
    const code = await runCli(["--check-remote"], {
      stdout: stdout.stream,
      stderr: stderr.stream,
      loadIO: fakeLoadIO(),
      fetchImpl: mock.fetchImpl,
      now: () => FIXED_NOW,
    });
    assert.equal(code, 0);
    assert.equal(stderr.value(), "");
    const report = JSON.parse(stdout.value());
    assert.equal(report.authSignupDisabled, disableSignup);
    assert.equal(report.launchReady, false);
    assert.equal(report.status, "NOT_READY");
    assert.equal(report.blockers.includes("AUTH_SIGNUP_STILL_ENABLED"), !disableSignup);
    assert.ok(report.blockers.includes("MANUAL_RLS_CRON_OWNER_EVIDENCE_PENDING"));
  }
});

test("default offline CLI touches neither credential IO nor network", async () => {
  let ioTouched = false;
  let networkTouched = false;
  const stdout = outputCollector();
  const stderr = outputCollector();
  const code = await runCli([], {
    stdout: stdout.stream,
    stderr: stderr.stream,
    loadIO: {
      lstat: async () => { ioTouched = true; throw new Error("must not run"); },
      readFile: async () => { ioTouched = true; throw new Error("must not run"); },
    },
    fetchImpl: async () => { networkTouched = true; throw new Error("must not run"); },
  });
  assert.equal(code, 0);
  assert.equal(ioTouched, false);
  assert.equal(networkTouched, false);
  assert.equal(stderr.value(), "");
  assert.deepEqual(JSON.parse(stdout.value()), {
    auditComplete: false,
    infrastructureChecksPassed: false,
    authSignupDisabled: null,
    launchReady: false,
    status: "NOT_READY",
    remoteVerification: "UNVERIFIED",
    requestCount: 0,
    usage: "node scripts/verify-production-readonly.mjs [--check-remote]",
    blockers: ["REMOTE_CHECK_NOT_RUN", "MANUAL_RLS_CRON_OWNER_EVIDENCE_PENDING"],
  });
});

test("redirects, non-200 service status, anonymous exposure, and unexpected deny statuses fail closed", async () => {
  const scenarios = [
    [0, restResponse(302), "REMOTE_REDIRECT_REFUSED"],
    [0, restResponse(500), "SERVICE_TABLE_STATUS_UNEXPECTED"],
    [PRODUCTION_TABLES.length + 1, restResponse(200), "ANON_SENSITIVE_TABLE_EXPOSED"],
    [PRODUCTION_TABLES.length + 1, restResponse(404), "ANON_SENSITIVE_STATUS_UNEXPECTED"],
  ];
  for (const [target, response, code] of scenarios) {
    const mock = successfulFetch({ override: ({ index }) => index === target ? response : undefined });
    await assert.rejects(
      runRemoteAudit(credentials(), { fetchImpl: mock.fetchImpl, now: () => FIXED_NOW }),
      (error) => errorCode(error) === code,
      code,
    );
  }
});

test("bucket and Auth metadata fail closed on exposure, count, HTML, malformed JSON, oversize, and schema errors", async () => {
  const bucketIndex = EXPECTED_REQUEST_COUNT - 2;
  const authIndex = EXPECTED_REQUEST_COUNT - 1;
  const scenarios = [
    {
      code: "BUCKET_EXPOSURE_MISMATCH",
      override: ({ index }) => index === bucketIndex ? jsonResponse([
        { id: "public-media", public: true, file_size_limit: 5_242_880 },
        { id: "payment-receipts", public: true, file_size_limit: 5_242_880 },
      ]) : undefined,
    },
    {
      code: "BUCKET_COUNT_MISMATCH",
      override: ({ index }) => index === bucketIndex ? jsonResponse([
        { id: "public-media", public: true, file_size_limit: 5_242_880 },
      ]) : undefined,
    },
    {
      code: "METADATA_CONTENT_TYPE_INVALID",
      override: ({ index }) => index === bucketIndex ? jsonResponse("<html>bad</html>", { contentType: "text/html" }) : undefined,
    },
    {
      code: "METADATA_JSON_INVALID",
      override: ({ index }) => index === bucketIndex ? jsonResponse("{", { contentType: "application/json" }) : undefined,
    },
    {
      code: "METADATA_BODY_TOO_LARGE",
      override: ({ index }) => index === bucketIndex ? jsonResponse(`\"${"x".repeat(70_000)}\"`) : undefined,
    },
    {
      code: "AUTH_SETTINGS_SCHEMA_INVALID",
      override: ({ index }) => index === authIndex ? jsonResponse({ disable_signup: "false", external: {} }) : undefined,
    },
  ];
  for (const scenario of scenarios) {
    const mock = successfulFetch({ override: scenario.override });
    await assert.rejects(
      runRemoteAudit(credentials(), { fetchImpl: mock.fetchImpl, now: () => FIXED_NOW }),
      (error) => errorCode(error) === scenario.code,
      scenario.code,
    );
  }

  const badBodySentinel = `${SECRET_SENTINEL}-bad-metadata-body`;
  const badBodyMock = successfulFetch({
    override: ({ index }) => index === bucketIndex
      ? jsonResponse(`{\"unexpected\":\"${badBodySentinel}\"`, { contentType: "application/json" })
      : undefined,
  });
  const stdout = outputCollector();
  const stderr = outputCollector();
  assert.equal(await runCli(["--check-remote"], {
    stdout: stdout.stream,
    stderr: stderr.stream,
    loadIO: fakeLoadIO(),
    fetchImpl: badBodyMock.fetchImpl,
    now: () => FIXED_NOW,
  }), 1);
  assert.equal(stdout.value(), "");
  assert.equal(JSON.parse(stderr.value()).errorCode, "METADATA_JSON_INVALID");
  assert.doesNotMatch(stderr.value(), new RegExp(SECRET_SENTINEL));
  assert.doesNotMatch(stderr.value(), /bad-metadata-body/);
});

test("transport exceptions and timeouts become safe failures without retries or leakage", async () => {
  const stdout = outputCollector();
  const stderr = outputCollector();
  const hostile = `${SECRET_SENTINEL}-transport-and-response`;
  let fetchCalls = 0;
  const code = await runCli(["--check-remote"], {
    stdout: stdout.stream,
    stderr: stderr.stream,
    loadIO: fakeLoadIO(),
    fetchImpl: async () => { fetchCalls += 1; throw new Error(hostile); },
    now: () => FIXED_NOW,
    timeoutSignal: () => ({ aborted: false }),
  });
  assert.equal(code, 1);
  assert.equal(fetchCalls, 1);
  assert.equal(stdout.value(), "");
  assert.deepEqual(JSON.parse(stderr.value()), {
    auditComplete: false,
    infrastructureChecksPassed: false,
    authSignupDisabled: null,
    launchReady: false,
    status: "NOT_READY",
    remoteVerification: "FAILED",
    errorCode: "REMOTE_TRANSPORT_FAILED",
  });
  assert.doesNotMatch(stderr.value(), new RegExp(SECRET_SENTINEL));
  assert.doesNotMatch(stderr.value(), /transport-and-response|fake-signature-for-tests-only/);

  const timeoutError = outputCollector();
  assert.equal(await runCli(["--check-remote"], {
    stdout: outputCollector().stream,
    stderr: timeoutError.stream,
    loadIO: fakeLoadIO(),
    fetchImpl: async () => { throw new Error(hostile); },
    now: () => FIXED_NOW,
    timeoutSignal: () => ({ aborted: true }),
  }), 1);
  assert.equal(JSON.parse(timeoutError.value()).errorCode, "REMOTE_AUDIT_TIMEOUT");
  assert.doesNotMatch(timeoutError.value(), new RegExp(SECRET_SENTINEL));
});

test("invalid arguments and credential parse failures print structured safe errors only", async () => {
  const invalidArgsError = outputCollector();
  const invalidEnvError = outputCollector();
  assert.equal(await runCli(["--check-remote", "--check-remote"], {
    stdout: outputCollector().stream,
    stderr: invalidArgsError.stream,
  }), 1);
  assert.equal(await runCli(["--check-remote"], {
    stdout: outputCollector().stream,
    stderr: invalidEnvError.stream,
    loadIO: fakeLoadIO(`NEXT_PUBLIC_SUPABASE_URL=${SECRET_SENTINEL}\n`),
    now: () => FIXED_NOW,
  }), 1);

  const invalidArgsReport = JSON.parse(invalidArgsError.value());
  const invalidEnvReport = JSON.parse(invalidEnvError.value());
  assert.equal(invalidArgsReport.errorCode, "INVALID_ARGUMENTS");
  assert.ok(typeof invalidEnvReport.errorCode === "string");
  const combined = `${invalidArgsError.value()}\n${invalidEnvError.value()}`;
  assert.doesNotMatch(combined, new RegExp(SECRET_SENTINEL));
});

test("source has no writes, shell, deployment, environment loading, arbitrary path, or mutating HTTP capability", async () => {
  const source = await readFile(new URL("../scripts/verify-production-readonly.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /process\.env|dotenv|child_process|execFile|spawn\s*\(|writeFile|appendFile|createWriteStream|unlink\s*\(|rm\s*\(|wrangler|deploy/i);
  assert.doesNotMatch(source, /method:\s*["'](?:POST|PUT|PATCH|DELETE)["']/i);
  assert.doesNotMatch(source, /auth\/v1\/(?:admin|signup|token)|storage\/v1\/object|\/rpc\//i);
  assert.match(source, /APPROVED_CREDENTIALS_FILE = String\.raw`E:\\ZadLoop\\TravelWithAbdalla-prod-secrets\.env`/);
  assert.equal((source.match(/method: "GET"/g) ?? []).length, 1);
});
