import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import {
  AUTHORIZATION_ENDPOINT,
  CLIENT_FILE,
  GMAIL_SEND_SCOPE,
  MAX_FILE_BYTES,
  MAX_TOKEN_RESPONSE_BYTES,
  TOKEN_ENDPOINT,
  TOKEN_FILE,
} from "../scripts/authorize-gmail-local.mjs";
import {
  ATTEMPT_FILE,
  FIXED_BODY,
  FIXED_SUBJECT,
  GMAIL_SEND_ENDPOINT,
  buildMimeMessage,
  parseArguments,
  parseRefreshTokenDocument,
  performSelfTest,
  refreshAccessToken,
  runCli,
  sendGmailMessage,
  validateDedicatedGmailAddress,
  validateFixedConfiguration,
} from "../scripts/send-gmail-self-test.mjs";

const CLIENT_ID = "123456789012-fictionalselftest.apps.googleusercontent.com";
const CLIENT_SECRET = "GOCSPX-fictional-self-test-secret";
const REFRESH_TOKEN = "fictional-refresh-token-value";
const ACCESS_TOKEN = "fictional-access-token-value";
const ADDRESS = "fictional.selftest@gmail.com";
const NOW_MS = Date.parse("2026-11-04T12:00:00.000Z");
const CREATED_AT = "2026-11-03T21:54:20.016Z";

function clientJson(overrides = {}, topLevelKey = "installed") {
  return JSON.stringify({
    [topLevelKey]: {
      client_id: CLIENT_ID,
      project_id: "fictional-project",
      auth_uri: AUTHORIZATION_ENDPOINT,
      token_uri: TOKEN_ENDPOINT,
      auth_provider_x509_cert_url: "https://www.googleapis.com/oauth2/v1/certs",
      client_secret: CLIENT_SECRET,
      redirect_uris: ["http://localhost"],
      ...overrides,
    },
  });
}

function refreshDocument(overrides = {}) {
  return JSON.stringify({
    version: 1,
    client_id: CLIENT_ID,
    refresh_token: REFRESH_TOKEN,
    scope: GMAIL_SEND_SCOPE,
    created_at: CREATED_AT,
    testOnly: true,
    warning: "Fictional bounded warning for tests.",
    ...overrides,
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
  clientText = clientJson(),
  tokenText = refreshDocument(),
  clientKind = "file",
  tokenKind = "file",
  parentKind = "directory",
  clientSize = Buffer.byteLength(clientText),
  tokenSize = Buffer.byteLength(tokenText),
  mutateClientAfterRead = false,
  ledgerExists = false,
  ledgerOpenRace = false,
  ledgerWriteFailure = false,
  ledgerSyncFailure = false,
  ledgerCloseFailure = false,
} = {}) {
  const parent = path.win32.dirname(ATTEMPT_FILE);
  const state = {
    ledgerExists,
    ledgerText: ledgerExists ? "pre-existing-fictional-ledger" : "",
    inputReads: [],
    openCalls: [],
    ledgerWrites: 0,
    ledgerSyncs: 0,
    ledgerCloses: 0,
  };
  const parentStat = fakeStat(parentKind, { dev: 1, ino: 1 });
  const clientStat = fakeStat(clientKind, { size: clientSize, dev: 2, ino: 2 });
  const changedClientStat = fakeStat("file", { size: clientSize, dev: 2, ino: 999 });
  const tokenStat = fakeStat(tokenKind, { size: tokenSize, dev: 3, ino: 3 });
  const ledgerStat = fakeStat("file", { size: Buffer.byteLength(state.ledgerText), dev: 4, ino: 4 });

  const io = {
    async lstat(filePath) {
      if (filePath === parent) return parentStat;
      if (filePath === CLIENT_FILE) return clientStat;
      if (filePath === TOKEN_FILE) return tokenStat;
      if (filePath === ATTEMPT_FILE) {
        if (!state.ledgerExists) throw notFound();
        return ledgerStat;
      }
      throw new Error("unexpected path");
    },
    async open(filePath, flags, mode) {
      state.openCalls.push({ filePath, flags, mode });
      if (filePath === CLIENT_FILE || filePath === TOKEN_FILE) {
        assert.equal(flags, "r");
        const text = filePath === CLIENT_FILE ? clientText : tokenText;
        const originalStat = filePath === CLIENT_FILE ? clientStat : tokenStat;
        let statCalls = 0;
        return {
          async stat() {
            statCalls += 1;
            if (filePath === CLIENT_FILE && mutateClientAfterRead && statCalls > 1) return changedClientStat;
            return originalStat;
          },
          async readFile() {
            state.inputReads.push(filePath);
            return Buffer.from(text, "utf8");
          },
          async close() {},
        };
      }
      assert.equal(filePath, ATTEMPT_FILE);
      assert.equal(flags, "wx");
      assert.equal(mode, 0o600);
      if (ledgerOpenRace || state.ledgerExists) {
        throw Object.assign(new Error("exists"), { code: "EEXIST" });
      }
      state.ledgerExists = true;
      return {
        async stat() {
          return ledgerStat;
        },
        async writeFile(text, options) {
          state.ledgerWrites += 1;
          state.ledgerText = text;
          assert.deepEqual(options, { encoding: "utf8" });
          if (ledgerWriteFailure) throw new Error("fictional write detail");
        },
        async sync() {
          state.ledgerSyncs += 1;
          if (ledgerSyncFailure) throw new Error("fictional sync detail");
        },
        async close() {
          state.ledgerCloses += 1;
          if (ledgerCloseFailure) throw new Error("fictional close detail");
        },
      };
    },
  };
  return { io, state };
}

function jsonResponse(payload, { status = 200, headers = {} } = {}) {
  return new Response(typeof payload === "string" ? payload : JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function tokenResponse(overrides = {}) {
  return jsonResponse({
    access_token: ACCESS_TOKEN,
    expires_in: 3_599,
    token_type: "Bearer",
    scope: GMAIL_SEND_SCOPE,
    ...overrides,
  });
}

function captureStream() {
  let text = "";
  return {
    stream: { write(chunk) { text += chunk; } },
    read: () => text,
  };
}

function promptAnswers(...answers) {
  const prompts = [];
  return {
    prompts,
    promptImpl: async (question) => {
      prompts.push(question);
      if (answers.length === 0) throw new Error("no answer");
      return answers.shift();
    },
  };
}

async function expectCode(promise, code) {
  await assert.rejects(promise, (error) => error?.code === code);
}

function standardDependencies(overrides = {}) {
  const memory = createMemoryIo(overrides.ioOptions);
  const prompt = promptAnswers(ADDRESS, "SEND ONCE");
  return {
    memory,
    prompt,
    dependencies: {
      io: memory.io,
      promptImpl: prompt.promptImpl,
      now: () => NOW_MS,
      workspacePath: String.raw`D:\workspace`,
      timeoutSignal: () => new AbortController().signal,
      ...overrides.dependencies,
    },
  };
}

test("fixed configuration exposes only the three approved external files and two endpoints", () => {
  assert.equal(CLIENT_FILE, String.raw`E:\ZadLoop\TravelWithAbdalla-gmail-oauth-client.json`);
  assert.equal(TOKEN_FILE, String.raw`E:\ZadLoop\TravelWithAbdalla-gmail-oauth-token.json`);
  assert.equal(ATTEMPT_FILE, String.raw`E:\ZadLoop\TravelWithAbdalla-gmail-self-test-attempt.json`);
  assert.equal(TOKEN_ENDPOINT, "https://oauth2.googleapis.com/token");
  assert.equal(GMAIL_SEND_ENDPOINT, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
  assert.equal(GMAIL_SEND_SCOPE, "https://www.googleapis.com/auth/gmail.send");
  assert.doesNotThrow(() => validateFixedConfiguration(String.raw`D:\workspace`));
  assert.throws(
    () => validateFixedConfiguration(String.raw`E:\ZadLoop`),
    (error) => error?.code === "FIXED_PATH_INVALID",
  );
});

test("argument parsing permits only offline default or exactly one live flag", () => {
  assert.deepEqual(parseArguments([]), { mode: "offline" });
  assert.deepEqual(parseArguments(["--send-self-test"]), { mode: "send-self-test" });
  for (const argv of [["--help"], ["--send-self-test", "--send-self-test"], ["--send-self-test", "x"], ["x"]]) {
    assert.throws(() => parseArguments(argv), (error) => error?.code === "INVALID_ARGUMENTS");
  }
});

test("default CLI and invalid flags perform zero external I/O, network, or prompting", async () => {
  const forbidden = () => { throw new Error("forbidden I/O"); };
  const stdout = captureStream();
  const stderr = captureStream();
  const exitCode = await runCli([], {
    stdout: stdout.stream,
    stderr: stderr.stream,
    io: new Proxy({}, { get: () => forbidden }),
    fetchImpl: forbidden,
    promptImpl: forbidden,
  });
  assert.equal(exitCode, 0);
  assert.equal(stderr.read(), "");
  assert.deepEqual(JSON.parse(stdout.read()), {
    mode: "OFFLINE_PLAN_ONLY",
    externalFileRead: false,
    externalFileWritten: false,
    networkUsed: false,
    promptUsed: false,
    emailSent: false,
    clientInput: CLIENT_FILE,
    refreshInput: TOKEN_FILE,
    attemptLedger: ATTEMPT_FILE,
    scope: GMAIL_SEND_SCOPE,
    liveCommand: "node scripts/send-gmail-self-test.mjs --send-self-test",
    warning: "The live command is a one-attempt same-account Gmail self-test and must be run only by the local operator after review.",
  });

  let touched = false;
  const invalidStderr = captureStream();
  assert.equal(await runCli(["--send-self-test", "--send-self-test"], {
    stderr: invalidStderr.stream,
    stdout: captureStream().stream,
    io: new Proxy({}, { get: () => { touched = true; return forbidden; } }),
    fetchImpl: () => { touched = true; },
    promptImpl: () => { touched = true; },
  }), 1);
  assert.equal(touched, false);
  assert.equal(JSON.parse(invalidStderr.read()).errorCode, "INVALID_ARGUMENTS");
});

test("refresh document is strict, client-bound, exact-scope, test-only, and at most seven days old", () => {
  assert.deepEqual(parseRefreshTokenDocument(refreshDocument(), CLIENT_ID, NOW_MS), {
    refreshToken: REFRESH_TOKEN,
    createdAt: CREATED_AT,
  });
  assert.deepEqual(parseRefreshTokenDocument(refreshDocument({ warning: undefined }).replace(',"warning":undefined', ""), CLIENT_ID, NOW_MS), {
    refreshToken: REFRESH_TOKEN,
    createdAt: CREATED_AT,
  });

  const cases = [
    ["{", "REFRESH_DOCUMENT_INVALID"],
    [JSON.stringify([]), "REFRESH_DOCUMENT_SCHEMA_INVALID"],
    [refreshDocument({ extra: true }), "REFRESH_DOCUMENT_SCHEMA_INVALID"],
    [refreshDocument({ version: 2 }), "REFRESH_DOCUMENT_SCHEMA_INVALID"],
    [refreshDocument({ testOnly: false }), "REFRESH_DOCUMENT_SCHEMA_INVALID"],
    [refreshDocument({ client_id: "999999999999-otherfictional.apps.googleusercontent.com" }), "REFRESH_CLIENT_ID_MISMATCH"],
    [refreshDocument({ scope: `${GMAIL_SEND_SCOPE} openid` }), "REFRESH_SCOPE_INVALID"],
    [refreshDocument({ created_at: "2026-10-01T00:00:00.000Z" }), "REFRESH_CREATED_AT_INVALID"],
    [refreshDocument({ created_at: "2026-11-04T12:06:00.000Z" }), "REFRESH_CREATED_AT_INVALID"],
    [refreshDocument({ warning: "unsafe\nwarning" }), "REFRESH_WARNING_INVALID"],
  ];
  for (const [document, code] of cases) {
    assert.throws(() => parseRefreshTokenDocument(document, CLIENT_ID, NOW_MS), (error) => error?.code === code);
  }
});

test("live preflight rejects unsafe, changed, oversized, malformed, and wrong-type inputs before prompt or network", async () => {
  const cases = [
    [{ clientKind: "symlink" }, "CLIENT_FILE_UNSAFE"],
    [{ tokenKind: "symlink" }, "REFRESH_FILE_UNSAFE"],
    [{ parentKind: "symlink" }, "ATTEMPT_PARENT_UNSAFE"],
    [{ clientSize: MAX_FILE_BYTES + 1 }, "CLIENT_FILE_SIZE_INVALID"],
    [{ mutateClientAfterRead: true }, "CLIENT_FILE_CHANGED"],
    [{ clientText: "{" }, "CLIENT_JSON_INVALID"],
    [{ clientText: clientJson({}, "web") }, "CLIENT_TYPE_WEB_REFUSED"],
    [{ tokenText: "{" }, "REFRESH_DOCUMENT_INVALID"],
  ];
  for (const [ioOptions, code] of cases) {
    const { memory, dependencies } = standardDependencies({ ioOptions });
    let laterActivity = 0;
    await expectCode(performSelfTest({
      ...dependencies,
      promptImpl: async () => { laterActivity += 1; },
      fetchImpl: async () => { laterActivity += 1; },
    }), code);
    assert.equal(laterActivity, 0);
    assert.equal(memory.state.ledgerExists, false);
  }
});

test("interactive cancellation, non-Gmail addresses, and header injection make no network request", async () => {
  const invalidAddresses = [
    "",
    "Fictional@gmail.com",
    "fictional+tag@gmail.com",
    ".fictional@gmail.com",
    "fictional..test@gmail.com",
    "fictional@gmail.com\r\nBcc:x@example.test",
    "fictional@example.test",
    "خيالي@gmail.com",
  ];
  for (const address of invalidAddresses) {
    assert.throws(() => validateDedicatedGmailAddress(address), (error) => error?.code === "DEDICATED_GMAIL_ADDRESS_INVALID");
  }

  for (const answers of [[ADDRESS, "NO"], ["not-gmail@example.test"]]) {
    const memory = createMemoryIo();
    const prompt = promptAnswers(...answers);
    let fetchCalls = 0;
    await assert.rejects(performSelfTest({
      io: memory.io,
      promptImpl: prompt.promptImpl,
      fetchImpl: async () => { fetchCalls += 1; },
      now: () => NOW_MS,
      workspacePath: String.raw`D:\workspace`,
    }));
    assert.equal(fetchCalls, 0);
    assert.equal(memory.state.ledgerExists, false);
  }
});

test("non-interactive live mode fails closed unless a prompt implementation is injected", async () => {
  const memory = createMemoryIo();
  let fetchCalls = 0;
  await expectCode(performSelfTest({
    io: memory.io,
    stdin: { isTTY: false },
    stdout: { isTTY: false },
    fetchImpl: async () => { fetchCalls += 1; },
    now: () => NOW_MS,
    workspacePath: String.raw`D:\workspace`,
  }), "INTERACTIVE_TTY_REQUIRED");
  assert.equal(fetchCalls, 0);
  assert.equal(memory.state.ledgerExists, false);
});

test("fixed MIME decodes to same From and To, fixed subject, UTF-8 Arabic, and no customer data", () => {
  const { message, raw } = buildMimeMessage(ADDRESS);
  assert.equal(Buffer.from(raw, "base64url").toString("utf8"), message);
  const [headerText, encodedBody] = message.split("\r\n\r\n");
  assert.match(headerText, new RegExp(`^From: ${ADDRESS.replaceAll(".", "\\.")}$`, "m"));
  assert.match(headerText, new RegExp(`^To: ${ADDRESS.replaceAll(".", "\\.")}$`, "m"));
  assert.match(headerText, new RegExp(`^Subject: ${FIXED_SUBJECT}$`, "m"));
  assert.match(headerText, /^Content-Type: text\/plain; charset=UTF-8$/m);
  assert.match(headerText, /^Content-Transfer-Encoding: base64$/m);
  const decodedBody = Buffer.from(encodedBody.replaceAll("\r\n", ""), "base64").toString("utf8");
  assert.equal(decodedBody, FIXED_BODY);
  assert.match(decodedBody, /هذه رسالة اختبار تسليم خيالية/u);
  for (const forbidden of ["customer@example.test", "booking-reference", REFRESH_TOKEN, ACCESS_TOKEN]) {
    assert.equal(message.includes(forbidden), false);
  }
  for (const line of encodedBody.trimEnd().split("\r\n")) assert.ok(line.length <= 76);
});

test("full fictional flow makes one refresh POST, reserves once, and makes one Gmail send POST", async () => {
  const { memory, prompt, dependencies } = standardDependencies();
  const calls = [];
  const result = await performSelfTest({
    ...dependencies,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url === TOKEN_ENDPOINT) return tokenResponse();
      return jsonResponse({ id: "fictional-message-id", threadId: "fictional-thread-id" });
    },
  });
  assert.deepEqual(result, { accepted: true, reservedAt: "2026-11-04T12:00:00.000Z" });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, TOKEN_ENDPOINT);
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.redirect, "manual");
  assert.deepEqual(Object.fromEntries(new URLSearchParams(calls[0].options.body)), {
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    refresh_token: REFRESH_TOKEN,
    grant_type: "refresh_token",
  });
  assert.equal(new URLSearchParams(calls[0].options.body).has("scope"), false);
  assert.equal(calls[1].url, GMAIL_SEND_ENDPOINT);
  assert.equal(calls[1].options.method, "POST");
  assert.equal(calls[1].options.redirect, "manual");
  assert.equal(calls[1].options.headers.authorization, `Bearer ${ACCESS_TOKEN}`);
  const sendPayload = JSON.parse(calls[1].options.body);
  assert.deepEqual(Object.keys(sendPayload), ["raw"]);
  const message = Buffer.from(sendPayload.raw, "base64url").toString("utf8");
  assert.match(message, new RegExp(`^From: ${ADDRESS.replaceAll(".", "\\.")}$`, "m"));
  assert.match(message, new RegExp(`^To: ${ADDRESS.replaceAll(".", "\\.")}$`, "m"));
  assert.equal(memory.state.ledgerWrites, 1);
  assert.equal(memory.state.ledgerSyncs, 1);
  assert.equal(memory.state.ledgerCloses, 1);
  assert.deepEqual(JSON.parse(memory.state.ledgerText), {
    version: 1,
    reservedAt: "2026-11-04T12:00:00.000Z",
    testOnly: true,
    status: "SEND_ATTEMPT_RESERVED",
  });
  for (const privateValue of [ADDRESS, CLIENT_SECRET, REFRESH_TOKEN, ACCESS_TOKEN, "fictional-message-id", sendPayload.raw, GMAIL_SEND_ENDPOINT]) {
    assert.equal(memory.state.ledgerText.includes(privateValue), false);
  }
  assert.equal(prompt.prompts[0], "Enter the dedicated Gmail account address (same sender and recipient): ");
  assert.match(prompt.prompts[1], /type SEND ONCE/u);
});

test("refresh response may omit scope but rejects any returned extra scope before Gmail send", async () => {
  const omittedCalls = [];
  const omitted = await refreshAccessToken(
    { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET },
    REFRESH_TOKEN,
    {
      timeoutSignal: () => new AbortController().signal,
      fetchImpl: async (url, options) => {
        omittedCalls.push({ url, options });
        return tokenResponse({ scope: undefined });
      },
    },
  );
  assert.deepEqual(omitted, { accessToken: ACCESS_TOKEN });
  assert.equal(omittedCalls.length, 1);

  const { memory, dependencies } = standardDependencies();
  let calls = 0;
  await expectCode(performSelfTest({
    ...dependencies,
    fetchImpl: async () => {
      calls += 1;
      return tokenResponse({ scope: `${GMAIL_SEND_SCOPE} openid` });
    },
  }), "TOKEN_SCOPE_INVALID");
  assert.equal(calls, 1);
  assert.equal(memory.state.ledgerExists, false);
});

test("token redirect, denial, malformed JSON, and oversized JSON never reach Gmail or reserve a send", async () => {
  const tokenFailures = [
    [() => jsonResponse({}, { status: 302 }), "TOKEN_REDIRECT_REFUSED"],
    [() => jsonResponse({ error: "fictional-denied-body" }, { status: 400 }), "TOKEN_REQUEST_DENIED"],
    [() => jsonResponse("{"), "TOKEN_RESPONSE_JSON_INVALID"],
    [() => jsonResponse("{}", { headers: { "content-length": String(MAX_TOKEN_RESPONSE_BYTES + 1) } }), "TOKEN_RESPONSE_TOO_LARGE"],
  ];
  for (const [responseFactory, code] of tokenFailures) {
    const { memory, dependencies } = standardDependencies();
    let calls = 0;
    await expectCode(performSelfTest({
      ...dependencies,
      fetchImpl: async () => {
        calls += 1;
        return responseFactory();
      },
    }), code);
    assert.equal(calls, 1);
    assert.equal(memory.state.ledgerExists, false);
  }
});

test("an existing immutable ledger stops before credential reads, prompts, refresh, or overwrite", async () => {
  const memory = createMemoryIo({ ledgerExists: true });
  let laterActivity = 0;
  await expectCode(performSelfTest({
    io: memory.io,
    promptImpl: async () => { laterActivity += 1; },
    fetchImpl: async () => { laterActivity += 1; },
    now: () => NOW_MS,
    workspacePath: String.raw`D:\workspace`,
  }), "ATTEMPT_LEDGER_EXISTS");
  assert.equal(laterActivity, 0);
  assert.deepEqual(memory.state.inputReads, []);
  assert.equal(memory.state.ledgerText, "pre-existing-fictional-ledger");
  assert.equal(memory.state.ledgerWrites, 0);
});

test("atomic wx race stops after refresh but before Gmail send and does not overwrite", async () => {
  const { memory, dependencies } = standardDependencies({ ioOptions: { ledgerOpenRace: true } });
  let calls = 0;
  await expectCode(performSelfTest({
    ...dependencies,
    fetchImpl: async () => {
      calls += 1;
      return tokenResponse();
    },
  }), "ATTEMPT_LEDGER_EXISTS");
  assert.equal(calls, 1);
  assert.equal(memory.state.ledgerWrites, 0);
});

test("reservation write, sync, or close failure retains the ledger and prevents Gmail send", async () => {
  for (const failure of ["ledgerWriteFailure", "ledgerSyncFailure", "ledgerCloseFailure"]) {
    const { memory, dependencies } = standardDependencies({ ioOptions: { [failure]: true } });
    let calls = 0;
    await expectCode(performSelfTest({
      ...dependencies,
      fetchImpl: async () => {
        calls += 1;
        return tokenResponse();
      },
    }), "ATTEMPT_LEDGER_WRITE_FAILED");
    assert.equal(calls, 1);
    assert.equal(memory.state.ledgerExists, true);
    assert.equal(memory.state.ledgerWrites <= 1, true);
  }
});

test("ambiguous send timeout is never retried and the retained ledger blocks the next invocation", async () => {
  const controller = new AbortController();
  const memory = createMemoryIo();
  const firstPrompt = promptAnswers(ADDRESS, "SEND ONCE");
  let calls = 0;
  await expectCode(performSelfTest({
    io: memory.io,
    promptImpl: firstPrompt.promptImpl,
    fetchImpl: async (url) => {
      calls += 1;
      if (url === TOKEN_ENDPOINT) return tokenResponse();
      controller.abort();
      throw new Error("fictional ambiguous timeout with private detail");
    },
    timeoutSignal: () => controller.signal,
    now: () => NOW_MS,
    workspacePath: String.raw`D:\workspace`,
  }), "SEND_TIMEOUT_RESULT_UNKNOWN");
  assert.equal(calls, 2);
  assert.equal(memory.state.ledgerExists, true);

  let secondActivity = 0;
  await expectCode(performSelfTest({
    io: memory.io,
    promptImpl: async () => { secondActivity += 1; },
    fetchImpl: async () => { secondActivity += 1; },
    now: () => NOW_MS,
    workspacePath: String.raw`D:\workspace`,
  }), "ATTEMPT_LEDGER_EXISTS");
  assert.equal(secondActivity, 0);
  assert.equal(calls, 2);
});

test("send redirects, server errors, denials, malformed success, and transport failures use one POST only", async () => {
  const cases = [
    [async () => jsonResponse({}, { status: 302 }), "SEND_REDIRECT_RESULT_UNKNOWN"],
    [async () => jsonResponse({}, { status: 503 }), "SEND_SERVER_RESULT_UNKNOWN"],
    [async () => jsonResponse({ error: "private denial" }, { status: 403 }), "SEND_REQUEST_DENIED_NO_RETRY"],
    [async () => jsonResponse({ threadId: "missing-id" }), "SEND_RESPONSE_MALFORMED_RESULT_UNKNOWN"],
    [async () => { throw new Error("private transport detail"); }, "SEND_TRANSPORT_RESULT_UNKNOWN"],
  ];
  for (const [fetchImpl, code] of cases) {
    let calls = 0;
    await expectCode(sendGmailMessage(ACCESS_TOKEN, buildMimeMessage(ADDRESS).raw, {
      timeoutSignal: () => new AbortController().signal,
      fetchImpl: async (...args) => {
        calls += 1;
        return fetchImpl(...args);
      },
    }), code);
    assert.equal(calls, 1);
  }
});

test("CLI success and failure reports redact addresses, credentials, raw MIME, IDs, and exception details", async () => {
  const successMemory = createMemoryIo();
  const successPrompt = promptAnswers(ADDRESS, "SEND ONCE");
  const successOut = captureStream();
  const successErr = captureStream();
  const raw = buildMimeMessage(ADDRESS).raw;
  assert.equal(await runCli(["--send-self-test"], {
    stdout: successOut.stream,
    stderr: successErr.stream,
    io: successMemory.io,
    promptImpl: successPrompt.promptImpl,
    fetchImpl: async (url) => url === TOKEN_ENDPOINT
      ? tokenResponse()
      : jsonResponse({ id: "fictional-private-message-id" }),
    timeoutSignal: () => new AbortController().signal,
    now: () => NOW_MS,
    workspacePath: String.raw`D:\workspace`,
  }), 0);
  const successText = successOut.read();
  assert.equal(successErr.read(), "");
  assert.deepEqual(JSON.parse(successText), {
    gmailApiAccepted: true,
    deliveryProven: false,
    attemptReserved: true,
    reservedAt: "2026-11-04T12:00:00.000Z",
    testOnly: true,
    instruction: "Google accepted the send request. Inspect Gmail Inbox and Sent manually; API acceptance is not delivery proof.",
  });

  const failureMemory = createMemoryIo();
  const failureOut = captureStream();
  const failureErr = captureStream();
  assert.equal(await runCli(["--send-self-test"], {
    stdout: failureOut.stream,
    stderr: failureErr.stream,
    io: failureMemory.io,
    promptImpl: promptAnswers(ADDRESS, "SEND ONCE").promptImpl,
    fetchImpl: async (url) => {
      if (url === TOKEN_ENDPOINT) return tokenResponse();
      throw new Error(`private ${ADDRESS} ${CLIENT_SECRET} fictional-private-message-id ${raw}`);
    },
    timeoutSignal: () => new AbortController().signal,
    now: () => NOW_MS,
    workspacePath: String.raw`D:\workspace`,
  }), 1);
  const failureText = failureErr.read();
  assert.equal(failureOut.read(), "");
  assert.equal(JSON.parse(failureText).errorCode, "SEND_TRANSPORT_RESULT_UNKNOWN");
  for (const privateValue of [ADDRESS, CLIENT_SECRET, REFRESH_TOKEN, ACCESS_TOKEN, "fictional-private-message-id", raw]) {
    assert.equal(successText.includes(privateValue), false);
    assert.equal(failureText.includes(privateValue), false);
  }
});
