import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import http from "node:http";
import path from "node:path";
import test from "node:test";

import {
  ALLOWED_CLIENT_AUTH_URIS,
  AUTHORIZATION_ENDPOINT,
  AUTHORIZATION_ISSUER,
  CALLBACK_PATH,
  CLIENT_FILE,
  GMAIL_SEND_SCOPE,
  GmailOAuthLocalError,
  MAX_FILE_BYTES,
  MAX_TOKEN_RESPONSE_BYTES,
  TOKEN_ENDPOINT,
  TOKEN_FILE,
  authorizeLocal,
  buildAuthorizationUrl,
  createOAuthSecrets,
  evaluateCallbackRequest,
  exchangeAuthorizationCode,
  loadAndValidateClient,
  parseArguments,
  parseInstalledClientJson,
  persistRefreshToken,
  readBoundedJsonResponse,
  runCli,
  startNodeLoopbackSession,
  validateFixedConfiguration,
  validateTokenResponse,
} from "../scripts/authorize-gmail-local.mjs";

const CLIENT_ID = "123456789012-fictionaldesktopclient.apps.googleusercontent.com";
const CLIENT_SECRET = "GOCSPX-fictional-secret-for-tests-only";
const STATE = Buffer.alloc(32, 7).toString("base64url");
const VERIFIER = Buffer.alloc(32, 8).toString("base64url");
const CHALLENGE = createHash("sha256").update(VERIFIER, "ascii").digest("base64url");
const REDIRECT_URI = `http://127.0.0.1:43123${CALLBACK_PATH}`;
const TOKEN_PAYLOAD = Object.freeze({
  access_token: "fictional-access-token",
  expires_in: 3_599,
  refresh_token: "fictional-refresh-token",
  scope: GMAIL_SEND_SCOPE,
  token_type: "Bearer",
});

function clientJson(overrides = {}, topLevelKey = "installed") {
  return JSON.stringify({
    [topLevelKey]: {
      client_id: CLIENT_ID,
      project_id: "fictional-local-project",
      auth_uri: AUTHORIZATION_ENDPOINT,
      token_uri: TOKEN_ENDPOINT,
      auth_provider_x509_cert_url: "https://www.googleapis.com/oauth2/v1/certs",
      client_secret: CLIENT_SECRET,
      redirect_uris: ["http://localhost"],
      ...overrides,
    },
  });
}

function fakeStat(kind, { size = 1, dev = 10, ino = 20 } = {}) {
  return {
    size,
    dev,
    ino,
    isFile: () => kind === "file",
    isDirectory: () => kind === "directory",
    isSymbolicLink: () => kind === "symlink",
  };
}

function notFound() {
  return Object.assign(new Error("not found"), { code: "ENOENT" });
}

function createMemoryIo({
  inputText = clientJson(),
  inputKind = "file",
  inputSize = Buffer.byteLength(inputText),
  inputOpenedStat = null,
  inputFinalStat = null,
  parentKind = "directory",
  replaceParentAfterCreate = false,
  outputExists = false,
  writeFailure = null,
  replaceBeforeCleanup = false,
} = {}) {
  const parent = path.win32.dirname(TOKEN_FILE);
  const state = {
    outputExists,
    outputText: "",
    openCalls: [],
    inputOpenCalls: 0,
    unlinkCalls: 0,
    handleClosed: false,
    inputHandleClosed: false,
    syncCalls: 0,
    writeAttempted: false,
  };
  const inputStat = fakeStat(inputKind, { size: inputSize, dev: 1, ino: 2 });
  const openedInputStat = inputOpenedStat ?? inputStat;
  const finalInputStat = inputFinalStat ?? openedInputStat;
  const parentStat = fakeStat(parentKind, { dev: 3, ino: 4 });
  const replacementParentStat = fakeStat("directory", { dev: 3, ino: 999 });
  const createdStat = fakeStat("file", { size: 0, dev: 5, ino: 6 });
  const replacementStat = fakeStat("file", { size: 0, dev: 5, ino: 999 });

  const io = {
    async lstat(filePath) {
      if (filePath === CLIENT_FILE) return inputStat;
      if (filePath === parent) {
        return replaceParentAfterCreate && state.outputExists ? replacementParentStat : parentStat;
      }
      if (filePath === TOKEN_FILE) {
        if (!state.outputExists) throw notFound();
        return replaceBeforeCleanup && state.writeAttempted ? replacementStat : createdStat;
      }
      throw new Error("unexpected path");
    },
    async open(filePath, flags, mode) {
      if (filePath === CLIENT_FILE) {
        assert.equal(flags, "r");
        state.inputOpenCalls += 1;
        let statCalls = 0;
        return {
          async stat() {
            statCalls += 1;
            return statCalls === 1 ? openedInputStat : finalInputStat;
          },
          async readFile() {
            return Buffer.from(inputText, "utf8");
          },
          async close() {
            state.inputHandleClosed = true;
          },
        };
      }
      assert.equal(filePath, TOKEN_FILE);
      state.openCalls.push({ filePath, flags, mode });
      if (state.outputExists) throw Object.assign(new Error("exists"), { code: "EEXIST" });
      state.outputExists = true;
      return {
        async stat() {
          return createdStat;
        },
        async writeFile(text, options) {
          state.writeAttempted = true;
          state.outputText = text;
          assert.deepEqual(options, { encoding: "utf8" });
          if (writeFailure) throw writeFailure;
        },
        async sync() {
          state.syncCalls += 1;
        },
        async close() {
          state.handleClosed = true;
        },
      };
    },
    async unlink(filePath) {
      assert.equal(filePath, TOKEN_FILE);
      state.unlinkCalls += 1;
      state.outputExists = false;
    },
  };
  return { io, state };
}

function tokenResponse(payload = TOKEN_PAYLOAD, init = {}) {
  return new Response(JSON.stringify(payload), {
    status: init.status ?? 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(init.headers ?? {}),
    },
  });
}

function errorCode(error) {
  return error instanceof GmailOAuthLocalError ? error.code : undefined;
}

async function expectCode(promise, code) {
  await assert.rejects(promise, (error) => errorCode(error) === code);
}

function captureStream() {
  let text = "";
  return {
    stream: { write(chunk) { text += chunk; } },
    read: () => text,
  };
}

test("fixed configuration exports only the approved immutable endpoints and external paths", () => {
  assert.deepEqual(ALLOWED_CLIENT_AUTH_URIS, [
    "https://accounts.google.com/o/oauth2/auth",
    "https://accounts.google.com/o/oauth2/v2/auth",
  ]);
  assert.equal(AUTHORIZATION_ISSUER, "https://accounts.google.com");
  assert.equal(AUTHORIZATION_ENDPOINT, `${AUTHORIZATION_ISSUER}/o/oauth2/v2/auth`);
  assert.equal(TOKEN_ENDPOINT, "https://oauth2.googleapis.com/token");
  assert.equal(GMAIL_SEND_SCOPE, "https://www.googleapis.com/auth/gmail.send");
  assert.equal(CLIENT_FILE, String.raw`E:\ZadLoop\TravelWithAbdalla-gmail-oauth-client.json`);
  assert.equal(TOKEN_FILE, String.raw`E:\ZadLoop\TravelWithAbdalla-gmail-oauth-token.json`);
  assert.doesNotThrow(() => validateFixedConfiguration(String.raw`D:\Technical\VibeCoding\ZadLoop\TravelWithAbdalla`));
  assert.throws(
    () => validateFixedConfiguration(String.raw`E:\ZadLoop`),
    (error) => errorCode(error) === "FIXED_PATH_NOT_EXTERNAL",
  );
});

test("argument parsing permits only offline default or one --authorize flag", () => {
  assert.deepEqual(parseArguments([]), { mode: "offline" });
  assert.deepEqual(parseArguments(["--authorize"]), { mode: "authorize" });
  for (const argv of [["--help"], ["--authorize", "--authorize"], ["--authorize", "x"], ["x"]]) {
    assert.throws(() => parseArguments(argv), (error) => errorCode(error) === "INVALID_ARGUMENTS");
  }
});

test("default CLI prints an offline plan without touching files, network, random, or loopback", async () => {
  const stdout = captureStream();
  const stderr = captureStream();
  const forbidden = () => { throw new Error("forbidden I/O"); };
  const exitCode = await runCli([], {
    stdout: stdout.stream,
    stderr: stderr.stream,
    io: new Proxy({}, { get: () => forbidden }),
    fetchImpl: forbidden,
    randomBytesImpl: forbidden,
    loopbackFactory: forbidden,
  });
  assert.equal(exitCode, 0);
  assert.equal(stderr.read(), "");
  const report = JSON.parse(stdout.read());
  assert.equal(report.mode, "OFFLINE_PLAN_ONLY");
  assert.equal(report.externalFileRead, false);
  assert.equal(report.networkUsed, false);
  assert.equal(report.loopbackServerStarted, false);
  assert.equal(report.browserOpened, false);
});

test("unknown and duplicate flags are rejected before any I/O", async () => {
  const stderr = captureStream();
  let touched = false;
  const exitCode = await runCli(["--authorize", "--authorize"], {
    stdout: captureStream().stream,
    stderr: stderr.stream,
    io: new Proxy({}, { get: () => { touched = true; throw new Error("I/O"); } }),
  });
  assert.equal(exitCode, 1);
  assert.equal(touched, false);
  assert.deepEqual(JSON.parse(stderr.read()), {
    authorized: false,
    tokenStored: false,
    errorCode: "INVALID_ARGUMENTS",
    usage: "node scripts/authorize-gmail-local.mjs [--authorize]",
  });
});

test("installed desktop client JSON accepts either official authorization URI", () => {
  for (const auth_uri of ALLOWED_CLIENT_AUTH_URIS) {
    assert.deepEqual(parseInstalledClientJson(clientJson({ auth_uri })), {
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
    });
  }
});

test("client JSON rejects web clients and non-installed wrappers", () => {
  assert.throws(
    () => parseInstalledClientJson(clientJson({}, "web")),
    (error) => errorCode(error) === "CLIENT_TYPE_WEB_REFUSED",
  );
  assert.throws(
    () => parseInstalledClientJson(JSON.stringify({ installed: {}, extra: {} })),
    (error) => errorCode(error) === "CLIENT_TYPE_INSTALLED_REQUIRED",
  );
});

test("client JSON rejects unofficial endpoints and non-localhost redirect declarations", () => {
  const cases = [
    [{ auth_uri: "https://evil.example/auth" }, "CLIENT_AUTH_URI_INVALID"],
    [{ token_uri: "https://evil.example/token" }, "CLIENT_TOKEN_URI_INVALID"],
    [{ redirect_uris: ["http://127.0.0.1"] }, "CLIENT_REDIRECT_URIS_INVALID"],
    [{ redirect_uris: ["https://localhost"] }, "CLIENT_REDIRECT_URIS_INVALID"],
    [{ redirect_uris: ["http://localhost:9999"] }, "CLIENT_REDIRECT_URIS_INVALID"],
    [{ redirect_uris: ["http://localhost/callback"] }, "CLIENT_REDIRECT_URIS_INVALID"],
  ];
  for (const [overrides, code] of cases) {
    assert.throws(() => parseInstalledClientJson(clientJson(overrides)), (error) => errorCode(error) === code);
  }
});

test("client JSON rejects malformed identifiers, secrets, control characters, BOM, and oversized values", () => {
  const cases = [
    [clientJson({ client_id: "not-google" }), "CLIENT_ID_INVALID"],
    [clientJson({ client_secret: "short" }), "CLIENT_SECRET_INVALID"],
    [clientJson({ client_secret: "valid-secret\r\nInjected" }), "CLIENT_JSON_UNSAFE"],
    [`\uFEFF${clientJson()}`, "CLIENT_JSON_INVALID"],
    [clientJson({ client_secret: "x".repeat(1_025) }), "CLIENT_SECRET_INVALID"],
  ];
  for (const [json, code] of cases) {
    assert.throws(() => parseInstalledClientJson(json), (error) => errorCode(error) === code);
  }
});

test("client loader requires a regular non-symlink bounded input file", async () => {
  await expectCode(loadAndValidateClient(createMemoryIo({ inputKind: "symlink" }).io, String.raw`D:\workspace`), "CLIENT_FILE_UNSAFE");
  await expectCode(loadAndValidateClient(createMemoryIo({ inputKind: "directory" }).io, String.raw`D:\workspace`), "CLIENT_FILE_UNSAFE");
  await expectCode(loadAndValidateClient(createMemoryIo({ inputSize: MAX_FILE_BYTES + 1 }).io, String.raw`D:\workspace`), "CLIENT_FILE_SIZE_INVALID");
  const valid = createMemoryIo();
  await loadAndValidateClient(valid.io, String.raw`D:\workspace`);
  assert.equal(valid.state.inputOpenCalls, 1);
  assert.equal(valid.state.inputHandleClosed, true);
});

test("client loader rejects replacement or mutation between lstat, descriptor open, and read", async () => {
  await expectCode(loadAndValidateClient(createMemoryIo({
    inputOpenedStat: fakeStat("file", { size: Buffer.byteLength(clientJson()), dev: 1, ino: 999 }),
  }).io, String.raw`D:\workspace`), "CLIENT_FILE_CHANGED");
  await expectCode(loadAndValidateClient(createMemoryIo({
    inputFinalStat: fakeStat("file", { size: Buffer.byteLength(clientJson()) + 1, dev: 1, ino: 2 }),
  }).io, String.raw`D:\workspace`), "CLIENT_FILE_CHANGED");
});

test("client loader refuses unsafe parent directories and every pre-existing output", async () => {
  await expectCode(loadAndValidateClient(createMemoryIo({ parentKind: "symlink" }).io, String.raw`D:\workspace`), "TOKEN_PARENT_UNSAFE");
  await expectCode(loadAndValidateClient(createMemoryIo({ parentKind: "file" }).io, String.raw`D:\workspace`), "TOKEN_PARENT_UNSAFE");
  await expectCode(loadAndValidateClient(createMemoryIo({ outputExists: true }).io, String.raw`D:\workspace`), "TOKEN_FILE_ALREADY_EXISTS");
});

test("OAuth state and PKCE verifier each use independent 32-byte randomness and S256", () => {
  const calls = [];
  const secrets = createOAuthSecrets((size) => {
    calls.push(size);
    return Buffer.alloc(size, calls.length);
  });
  assert.deepEqual(calls, [32, 32]);
  assert.equal(secrets.state, Buffer.alloc(32, 1).toString("base64url"));
  assert.equal(secrets.verifier, Buffer.alloc(32, 2).toString("base64url"));
  assert.equal(
    secrets.challenge,
    createHash("sha256").update(secrets.verifier, "ascii").digest("base64url"),
  );
  assert.equal(secrets.state.length, 43);
  assert.equal(secrets.verifier.length, 43);
});

test("authorization URL has the exact endpoint, scope, offline consent, state, and PKCE parameters", () => {
  const url = new URL(buildAuthorizationUrl({ clientId: CLIENT_ID, redirectUri: REDIRECT_URI, state: STATE, challenge: CHALLENGE }));
  assert.equal(url.origin + url.pathname, AUTHORIZATION_ENDPOINT);
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: GMAIL_SEND_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state: STATE,
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    include_granted_scopes: "false",
  });
  assert.equal(url.searchParams.has("login_hint"), false);
});

test("callback accepts exact state and code with optional exact scope and Google issuer", () => {
  const base = {
    method: "GET",
    host: "127.0.0.1:43123",
    boundPort: 43123,
    expectedState: STATE,
  };
  assert.deepEqual(evaluateCallbackRequest({
    ...base,
    rawUrl: `${CALLBACK_PATH}?state=${STATE}&code=fictional-code`,
  }), { kind: "success", status: 200, code: "fictional-code" });
  const realisticFourParameterCallback = new URLSearchParams({
    state: STATE,
    iss: AUTHORIZATION_ISSUER,
    code: "fictional-code-with-scope-and-issuer",
    scope: GMAIL_SEND_SCOPE,
  });
  assert.deepEqual(evaluateCallbackRequest({
    ...base,
    rawUrl: `${CALLBACK_PATH}?${realisticFourParameterCallback}`,
  }), { kind: "success", status: 200, code: "fictional-code-with-scope-and-issuer" });
});

test("wrong state, host, method, path, and absolute-form URLs never become valid callbacks", () => {
  const base = { method: "GET", host: "127.0.0.1:43123", boundPort: 43123, expectedState: STATE };
  const cases = [
    { rawUrl: `${CALLBACK_PATH}?state=${"X".repeat(43)}&code=c` },
    { rawUrl: `${CALLBACK_PATH}?state=${STATE}&code=c`, host: "localhost:43123" },
    { rawUrl: `${CALLBACK_PATH}?state=${STATE}&code=c`, method: "POST" },
    { rawUrl: `/favicon.ico?state=${STATE}&code=c` },
    { rawUrl: `http://127.0.0.1:43123${CALLBACK_PATH}?state=${STATE}&code=c` },
  ];
  for (const item of cases) {
    assert.equal(evaluateCallbackRequest({ ...base, ...item }).kind, "reject");
  }
});

test("callback rejects every duplicate, mixed, missing, case-changed, and unexpected parameter", () => {
  const base = { method: "GET", host: "127.0.0.1:43123", boundPort: 43123, expectedState: STATE };
  const issuer = encodeURIComponent(AUTHORIZATION_ISSUER);
  const urls = [
    `${CALLBACK_PATH}?state=${STATE}&state=${STATE}&code=c`,
    `${CALLBACK_PATH}?state=${STATE}&code=c&code=c`,
    `${CALLBACK_PATH}?state=${STATE}&code=c&iss=${issuer}&iss=${issuer}`,
    `${CALLBACK_PATH}?state=${STATE}&error=access_denied&error=access_denied`,
    `${CALLBACK_PATH}?state=${STATE}&code=c&error=access_denied`,
    `${CALLBACK_PATH}?state=${STATE}&code=c&extra=x`,
    `${CALLBACK_PATH}?state=${STATE}&code=c&ISS=${issuer}`,
    `${CALLBACK_PATH}?state=${STATE}`,
    `${CALLBACK_PATH}?code=c`,
  ];
  for (const rawUrl of urls) assert.equal(evaluateCallbackRequest({ ...base, rawUrl }).kind, "reject");
});

test("callback accepts only the exact Google issuer string when iss is present", () => {
  const base = { method: "GET", host: "127.0.0.1:43123", boundPort: 43123, expectedState: STATE };
  const rejectedIssuers = [
    "",
    `${AUTHORIZATION_ISSUER}/`,
    "HTTPS://accounts.google.com",
    "https://accounts.google.com.evil.example",
    "https://accounts.google.com@evil.example",
    "https://subdomain.accounts.google.com",
    "https://accounts.google.com?query=1",
    "https%3A%2F%2Faccounts.google.com",
    "https://accounts.googlе.com",
    ` ${AUTHORIZATION_ISSUER}`,
    `${AUTHORIZATION_ISSUER} `,
    `${AUTHORIZATION_ISSUER}\n`,
  ];
  for (const iss of rejectedIssuers) {
    const query = new URLSearchParams({ state: STATE, code: "fictional-code", iss });
    assert.equal(evaluateCallbackRequest({
      ...base,
      rawUrl: `${CALLBACK_PATH}?${query}`,
    }).kind, "reject");
  }
});

test("callback rejects added, duplicate, injected, error-path, and untrusted metadata scopes", () => {
  const base = { method: "GET", host: "127.0.0.1:43123", boundPort: 43123, expectedState: STATE };
  const exactScope = encodeURIComponent(GMAIL_SEND_SCOPE);
  const urls = [
    `${CALLBACK_PATH}?state=${STATE}&code=c&scope=openid`,
    `${CALLBACK_PATH}?state=${STATE}&code=c&scope=${encodeURIComponent(`${GMAIL_SEND_SCOPE} openid`)}`,
    `${CALLBACK_PATH}?state=${STATE}&code=c&scope=${exactScope}&scope=${exactScope}`,
    `${CALLBACK_PATH}?state=${STATE}&code=c&scope=${exactScope}%0Aopenid`,
    `${CALLBACK_PATH}?state=${STATE}&error=access_denied&scope=${exactScope}`,
    `${CALLBACK_PATH}?state=${STATE}&code=c&authuser=0`,
    `${CALLBACK_PATH}?state=${STATE}&code=c&prompt=consent`,
  ];
  for (const rawUrl of urls) assert.equal(evaluateCallbackRequest({ ...base, rawUrl }).kind, "reject");
});

test("access_denied accepts absent or exact issuer and rejects scope or a wrong issuer", () => {
  const base = {
    method: "GET",
    host: "127.0.0.1:43123",
    boundPort: 43123,
    expectedState: STATE,
  };
  assert.deepEqual(evaluateCallbackRequest({
    ...base,
    rawUrl: `${CALLBACK_PATH}?error=access_denied&state=${STATE}`,
  }), { kind: "access_denied", status: 200 });
  const exactIssuer = new URLSearchParams({
    error: "access_denied",
    state: STATE,
    iss: AUTHORIZATION_ISSUER,
  });
  assert.deepEqual(evaluateCallbackRequest({
    ...base,
    rawUrl: `${CALLBACK_PATH}?${exactIssuer}`,
  }), { kind: "access_denied", status: 200 });
  for (const query of [
    new URLSearchParams({ error: "access_denied", state: STATE, iss: `${AUTHORIZATION_ISSUER}/` }),
    new URLSearchParams({ error: "access_denied", state: STATE, scope: GMAIL_SEND_SCOPE }),
  ]) {
    assert.equal(evaluateCallbackRequest({ ...base, rawUrl: `${CALLBACK_PATH}?${query}` }).kind, "reject");
  }
});

test("callback rejects replay and control characters", () => {
  assert.equal(evaluateCallbackRequest({
    method: "GET",
    rawUrl: `${CALLBACK_PATH}?state=${STATE}&code=c`,
    host: "127.0.0.1:43123",
    boundPort: 43123,
    expectedState: STATE,
    alreadyAccepted: true,
  }).status, 409);
  assert.equal(evaluateCallbackRequest({
    method: "GET",
    rawUrl: `${CALLBACK_PATH}?state=${STATE}&code=line%0Abreak`,
    host: "127.0.0.1:43123",
    boundPort: 43123,
    expectedState: STATE,
  }).kind, "reject");
});

test("token exchange sends exactly one fixed form POST and validates a strict successful response", async () => {
  const calls = [];
  const result = await exchangeAuthorizationCode(
    { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET },
    { code: "fictional-code", redirectUri: REDIRECT_URI, verifier: VERIFIER },
    {
      timeoutSignal(ms) {
        assert.equal(ms, 20_000);
        return new AbortController().signal;
      },
      async fetchImpl(url, options) {
        calls.push({ url, options });
        return tokenResponse();
      },
    },
  );
  assert.deepEqual(result, { refreshToken: TOKEN_PAYLOAD.refresh_token });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, TOKEN_ENDPOINT);
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.redirect, "manual");
  assert.deepEqual(calls[0].options.headers, { "content-type": "application/x-www-form-urlencoded" });
  assert.deepEqual(Object.fromEntries(new URLSearchParams(calls[0].options.body)), {
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    code: "fictional-code",
    grant_type: "authorization_code",
    redirect_uri: REDIRECT_URI,
    code_verifier: VERIFIER,
  });
});

test("token exchange refuses redirects and denied HTTP responses without retries", async () => {
  for (const [status, code] of [[302, "TOKEN_REDIRECT_REFUSED"], [400, "TOKEN_REQUEST_DENIED"]]) {
    let calls = 0;
    await expectCode(exchangeAuthorizationCode(
      { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET },
      { code: "fictional-code", redirectUri: REDIRECT_URI, verifier: VERIFIER },
      {
        timeoutSignal: () => new AbortController().signal,
        fetchImpl: async () => {
          calls += 1;
          return tokenResponse({ error: "do-not-echo-this-body" }, { status });
        },
      },
    ), code);
    assert.equal(calls, 1);
  }
});

test("token exchange distinguishes bounded timeout from transport failure", async () => {
  const controller = new AbortController();
  controller.abort();
  await expectCode(exchangeAuthorizationCode(
    { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET },
    { code: "fictional-code", redirectUri: REDIRECT_URI, verifier: VERIFIER },
    { timeoutSignal: () => controller.signal, fetchImpl: async () => { throw new Error("private timeout detail"); } },
  ), "TOKEN_REQUEST_TIMEOUT");
  await expectCode(exchangeAuthorizationCode(
    { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET },
    { code: "fictional-code", redirectUri: REDIRECT_URI, verifier: VERIFIER },
    { timeoutSignal: () => new AbortController().signal, fetchImpl: async () => { throw new Error("private network detail"); } },
  ), "TOKEN_REQUEST_FAILED");
});

test("token response requires refresh token, access token, Bearer, exact sole scope, and positive bounded expiry", () => {
  const cases = [
    [{ ...TOKEN_PAYLOAD, refresh_token: undefined }, "TOKEN_REFRESH_TOKEN_MISSING"],
    [{ ...TOKEN_PAYLOAD, access_token: undefined }, "TOKEN_ACCESS_TOKEN_MISSING"],
    [{ ...TOKEN_PAYLOAD, token_type: "bearer" }, "TOKEN_TYPE_INVALID"],
    [{ ...TOKEN_PAYLOAD, scope: undefined }, "TOKEN_SCOPE_INVALID"],
    [{ ...TOKEN_PAYLOAD, scope: `${GMAIL_SEND_SCOPE} openid` }, "TOKEN_SCOPE_INVALID"],
    [{ ...TOKEN_PAYLOAD, expires_in: 0 }, "TOKEN_EXPIRY_INVALID"],
    [{ ...TOKEN_PAYLOAD, expires_in: Number.POSITIVE_INFINITY }, "TOKEN_EXPIRY_INVALID"],
  ];
  for (const [payload, code] of cases) {
    assert.throws(() => validateTokenResponse(payload), (error) => errorCode(error) === code);
  }
});

test("bounded JSON reader rejects oversized declared and streamed bodies", async () => {
  await expectCode(readBoundedJsonResponse(new Response("{}", {
    status: 200,
    headers: { "content-type": "application/json", "content-length": String(MAX_TOKEN_RESPONSE_BYTES + 1) },
  })), "TOKEN_RESPONSE_TOO_LARGE");
  const oversized = `"${"x".repeat(MAX_TOKEN_RESPONSE_BYTES)}"`;
  await expectCode(readBoundedJsonResponse(new Response(oversized, {
    status: 200,
    headers: { "content-type": "application/json" },
  })), "TOKEN_RESPONSE_TOO_LARGE");
});

test("bounded JSON reader rejects unsafe JSON, wrong content type, and invalid UTF-8", async () => {
  await expectCode(readBoundedJsonResponse(new Response(JSON.stringify({ value: "line\nbreak" }), {
    headers: { "content-type": "application/json" },
  })), "TOKEN_RESPONSE_JSON_UNSAFE");
  await expectCode(readBoundedJsonResponse(new Response("{", {
    headers: { "content-type": "application/json" },
  })), "TOKEN_RESPONSE_JSON_INVALID");
  await expectCode(readBoundedJsonResponse(new Response("{}", {
    headers: { "content-type": "text/html" },
  })), "TOKEN_RESPONSE_CONTENT_TYPE_INVALID");
  await expectCode(readBoundedJsonResponse(new Response(Uint8Array.of(0xC3, 0x28), {
    headers: { "content-type": "application/json" },
  })), "TOKEN_RESPONSE_UTF8_INVALID");
});

test("secure persistence uses wx mode 0600 and stores only the strict refresh-token document", async () => {
  const { io, state } = createMemoryIo();
  const result = await persistRefreshToken(
    { clientId: CLIENT_ID, refreshToken: TOKEN_PAYLOAD.refresh_token },
    { io, now: () => Date.parse("2026-11-03T10:00:00.000Z") },
  );
  assert.deepEqual(state.openCalls, [{ filePath: TOKEN_FILE, flags: "wx", mode: 0o600 }]);
  assert.equal(state.handleClosed, true);
  assert.equal(state.syncCalls, 1);
  assert.deepEqual(result, { createdAt: "2026-11-03T10:00:00.000Z" });
  const saved = JSON.parse(state.outputText);
  assert.deepEqual(Object.keys(saved), [
    "version", "client_id", "refresh_token", "scope", "created_at", "testOnly", "warning",
  ]);
  assert.equal(saved.refresh_token, TOKEN_PAYLOAD.refresh_token);
  assert.equal(saved.scope, GMAIL_SEND_SCOPE);
  assert.equal(saved.testOnly, true);
  for (const forbidden of ["access_token", "code", "verifier", "state", "client_secret"]) {
    assert.equal(state.outputText.includes(forbidden), false);
  }
});

test("secure persistence refuses overwrite both at precheck and atomic create", async () => {
  await expectCode(persistRefreshToken(
    { clientId: CLIENT_ID, refreshToken: TOKEN_PAYLOAD.refresh_token },
    { io: createMemoryIo({ outputExists: true }).io },
  ), "TOKEN_FILE_ALREADY_EXISTS");

  const { io } = createMemoryIo();
  const originalLstat = io.lstat;
  let tokenChecks = 0;
  io.lstat = async (filePath) => {
    if (filePath === TOKEN_FILE) tokenChecks += 1;
    return originalLstat(filePath);
  };
  io.open = async () => { throw Object.assign(new Error("race"), { code: "EEXIST" }); };
  await expectCode(persistRefreshToken(
    { clientId: CLIENT_ID, refreshToken: TOKEN_PAYLOAD.refresh_token },
    { io },
  ), "TOKEN_FILE_ALREADY_EXISTS");
  assert.equal(tokenChecks, 1);
});

test("secure persistence detects parent replacement before writing any token", async () => {
  const raced = createMemoryIo({ replaceParentAfterCreate: true });
  await expectCode(persistRefreshToken(
    { clientId: CLIENT_ID, refreshToken: TOKEN_PAYLOAD.refresh_token },
    { io: raced.io },
  ), "TOKEN_FILE_RACE_DETECTED");
  assert.equal(raced.state.writeAttempted, false);
  assert.equal(raced.state.unlinkCalls, 1);
});

test("partial write removes only the inode created by this process", async () => {
  const owned = createMemoryIo({ writeFailure: new Error("partial") });
  await expectCode(persistRefreshToken(
    { clientId: CLIENT_ID, refreshToken: TOKEN_PAYLOAD.refresh_token },
    { io: owned.io },
  ), "TOKEN_FILE_WRITE_FAILED");
  assert.equal(owned.state.unlinkCalls, 1);
  assert.equal(owned.state.outputExists, false);

  const replaced = createMemoryIo({ writeFailure: new Error("partial"), replaceBeforeCleanup: true });
  await expectCode(persistRefreshToken(
    { clientId: CLIENT_ID, refreshToken: TOKEN_PAYLOAD.refresh_token },
    { io: replaced.io },
  ), "TOKEN_FILE_WRITE_FAILED");
  assert.equal(replaced.state.unlinkCalls, 0);
  assert.equal(replaced.state.outputExists, true);
});

test("full authorization orchestration uses fictional injected I/O, closes loopback, and never persists transient secrets", async () => {
  const { io, state } = createMemoryIo();
  const urls = [];
  let closed = 0;
  let fetchCalls = 0;
  const result = await authorizeLocal({
    io,
    workspacePath: String.raw`D:\workspace`,
    randomBytesImpl(size) {
      return Buffer.alloc(size, size === 32 ? 9 : 10);
    },
    loopbackFactory: async ({ expectedState }) => {
      assert.equal(expectedState, Buffer.alloc(32, 9).toString("base64url"));
      return {
        port: 43210,
        waitForCallback: async () => ({ code: "fictional-one-time-code" }),
        close: async () => { closed += 1; },
      };
    },
    onAuthorizationUrl: async (url) => { urls.push(url); },
    timeoutSignal: () => new AbortController().signal,
    fetchImpl: async () => {
      fetchCalls += 1;
      return tokenResponse();
    },
    now: () => Date.parse("2026-11-03T10:00:00.000Z"),
  });
  assert.equal(fetchCalls, 1);
  assert.equal(closed, 2);
  assert.equal(urls.length, 1);
  assert.equal(new URL(urls[0]).hostname, "accounts.google.com");
  assert.deepEqual(result, {
    authorized: true,
    tokenStored: true,
    createdAt: "2026-11-03T10:00:00.000Z",
    scope: GMAIL_SEND_SCOPE,
    testOnly: true,
  });
  assert.equal(state.outputText.includes("fictional-access-token"), false);
  assert.equal(state.outputText.includes("fictional-one-time-code"), false);
  assert.equal(state.outputText.includes(CLIENT_SECRET), false);
});

test("integrated fictional loopback callback with iss makes one token POST and persists no transient callback values", async () => {
  const { io, state } = createMemoryIo();
  let tokenPosts = 0;
  let authorizationUrls = 0;
  let callbackState = "";
  await authorizeLocal({
    io,
    workspacePath: String.raw`D:\workspace`,
    randomBytesImpl: (size) => Buffer.alloc(size, 14),
    loopbackFactory: startNodeLoopbackSession,
    onAuthorizationUrl: async (authorizationUrl) => {
      authorizationUrls += 1;
      const consentUrl = new URL(authorizationUrl);
      const callbackUrl = new URL(consentUrl.searchParams.get("redirect_uri"));
      callbackState = consentUrl.searchParams.get("state");
      callbackUrl.search = new URLSearchParams({
        state: callbackState,
        iss: AUTHORIZATION_ISSUER,
        code: "fictional-integrated-code",
        scope: GMAIL_SEND_SCOPE,
      });
      await new Promise((resolve, reject) => {
        const request = http.get(callbackUrl, (response) => {
          response.resume();
          response.once("end", () => {
            assert.equal(response.statusCode, 200);
            resolve();
          });
        });
        request.once("error", reject);
      });
    },
    timeoutSignal: () => new AbortController().signal,
    fetchImpl: async (url, options) => {
      tokenPosts += 1;
      assert.equal(url, TOKEN_ENDPOINT);
      const body = new URLSearchParams(options.body);
      assert.equal(body.get("code"), "fictional-integrated-code");
      for (const name of ["state", "iss", "scope"]) assert.equal(body.has(name), false);
      return tokenResponse();
    },
    now: () => Date.parse("2026-11-03T10:00:00.000Z"),
  });
  assert.equal(authorizationUrls, 1);
  assert.equal(tokenPosts, 1);
  for (const transient of ["fictional-integrated-code", callbackState, AUTHORIZATION_ISSUER]) {
    assert.equal(state.outputText.includes(transient), false);
  }
});

test("authorization preflight output conflict stops before randomness, loopback, or network", async () => {
  let laterActivity = 0;
  await expectCode(authorizeLocal({
    io: createMemoryIo({ outputExists: true }).io,
    workspacePath: String.raw`D:\workspace`,
    randomBytesImpl: () => { laterActivity += 1; return Buffer.alloc(32); },
    loopbackFactory: async () => { laterActivity += 1; },
    fetchImpl: async () => { laterActivity += 1; },
  }), "TOKEN_FILE_ALREADY_EXISTS");
  assert.equal(laterActivity, 0);
});

test("authorization closes the loopback session when callback waiting fails and makes no token request", async () => {
  const { io } = createMemoryIo();
  let closed = 0;
  let fetchCalls = 0;
  await expectCode(authorizeLocal({
    io,
    workspacePath: String.raw`D:\workspace`,
    randomBytesImpl: (size) => Buffer.alloc(size, 11),
    loopbackFactory: async () => ({
      port: 43211,
      waitForCallback: async () => { throw new GmailOAuthLocalError("OAUTH_ACCESS_DENIED"); },
      close: async () => { closed += 1; },
    }),
    onAuthorizationUrl: async () => {},
    fetchImpl: async () => { fetchCalls += 1; return tokenResponse(); },
  }), "OAUTH_ACCESS_DENIED");
  assert.equal(closed, 1);
  assert.equal(fetchCalls, 0);
});

test("real loopback adapter binds 127.0.0.1 on an ephemeral port, ignores bad state, then accepts once", async () => {
  const session = await startNodeLoopbackSession({ expectedState: STATE });
  assert.ok(session.port > 0);
  const request = (target, host = `127.0.0.1:${session.port}`) => new Promise((resolve, reject) => {
    const req = http.get({
      host: "127.0.0.1",
      port: session.port,
      path: target,
      headers: { host },
    }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => resolve({ response, body }));
    });
    req.on("error", reject);
  });

  try {
    const badHost = await request(`${CALLBACK_PATH}?state=${STATE}&code=never-used`, "localhost");
    assert.equal(badHost.response.statusCode, 400);
    const badState = await request(`${CALLBACK_PATH}?state=${"Z".repeat(43)}&code=never-used`);
    assert.equal(badState.response.statusCode, 400);
    const wrongIssuer = new URLSearchParams({
      state: STATE,
      iss: `${AUTHORIZATION_ISSUER}/`,
      code: "never-used",
      scope: GMAIL_SEND_SCOPE,
    });
    const badIssuer = await request(`${CALLBACK_PATH}?${wrongIssuer}`);
    assert.equal(badIssuer.response.statusCode, 400);
    const realisticCallback = new URLSearchParams({
      state: STATE,
      iss: AUTHORIZATION_ISSUER,
      code: "fictional-loopback-code",
      scope: GMAIL_SEND_SCOPE,
    });
    const good = await request(`${CALLBACK_PATH}?${realisticCallback}`);
    assert.equal(good.response.statusCode, 200);
    assert.equal(good.response.headers["cache-control"], "no-store");
    assert.equal(good.response.headers["referrer-policy"], "no-referrer");
    assert.equal(good.response.headers["x-frame-options"], "DENY");
    assert.equal(good.response.headers["content-security-policy"], "default-src 'none'; frame-ancestors 'none'");
    assert.equal(good.body.includes("fictional-loopback-code"), false);
    assert.deepEqual(await session.waitForCallback(), { code: "fictional-loopback-code" });
  } finally {
    await session.close();
  }
});

test("CLI captures one fictional authorization URL and emits only redacted success metadata", async () => {
  const stdout = captureStream();
  const stderr = captureStream();
  const { io } = createMemoryIo();
  const exitCode = await runCli(["--authorize"], {
    stdout: stdout.stream,
    stderr: stderr.stream,
    io,
    workspacePath: String.raw`D:\workspace`,
    randomBytesImpl: (size) => Buffer.alloc(size, 12),
    loopbackFactory: async () => ({
      port: 43212,
      waitForCallback: async () => ({ code: "fictional-cli-code" }),
      close: async () => {},
    }),
    timeoutSignal: () => new AbortController().signal,
    fetchImpl: async () => tokenResponse(),
    now: () => Date.parse("2026-11-03T10:00:00.000Z"),
  });
  assert.equal(exitCode, 0);
  assert.equal(stderr.read(), "");
  const text = stdout.read();
  assert.equal((text.match(/https:\/\/accounts\.google\.com/g) ?? []).length, 1);
  assert.equal(text.includes(CLIENT_SECRET), false);
  assert.equal(text.includes(TOKEN_PAYLOAD.refresh_token), false);
  assert.equal(text.includes(TOKEN_PAYLOAD.access_token), false);
  assert.equal(text.includes("fictional-cli-code"), false);
});

test("CLI errors expose only stable error codes, never raw exceptions, response bodies, or credentials", async () => {
  const stdout = captureStream();
  const stderr = captureStream();
  const exitCode = await runCli(["--authorize"], {
    stdout: stdout.stream,
    stderr: stderr.stream,
    io: createMemoryIo().io,
    workspacePath: String.raw`D:\workspace`,
    randomBytesImpl: (size) => Buffer.alloc(size, 13),
    loopbackFactory: async () => ({
      port: 43213,
      waitForCallback: async () => { throw new Error(`raw ${CLIENT_SECRET} private-user@example.test`); },
      close: async () => {},
    }),
  });
  assert.equal(exitCode, 1);
  const failure = stderr.read();
  assert.deepEqual(JSON.parse(failure), {
    authorized: false,
    tokenStored: false,
    errorCode: "UNEXPECTED_ERROR",
  });
  assert.equal(failure.includes(CLIENT_SECRET), false);
  assert.equal(failure.includes("private-user@example.test"), false);
  assert.equal(stdout.read().includes(CLIENT_SECRET), false);
});
