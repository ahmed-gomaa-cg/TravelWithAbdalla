import { lstat, open } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";

import {
  CLIENT_FILE,
  GMAIL_SEND_SCOPE,
  GmailOAuthLocalError,
  MAX_FILE_BYTES,
  TOKEN_ENDPOINT,
  TOKEN_FETCH_TIMEOUT_MS,
  TOKEN_FILE,
  parseInstalledClientJson,
  readBoundedJsonResponse,
} from "./authorize-gmail-local.mjs";

export const ATTEMPT_FILE = String.raw`E:\ZadLoop\TravelWithAbdalla-gmail-self-test-attempt.json`;
export const GMAIL_SEND_ENDPOINT = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
export const FIXED_SUBJECT = "TravelWithAbdalla Gmail delivery test";
export const FIXED_BODY = "This is a fictional delivery test. No customer or booking data is included.\r\nهذه رسالة اختبار تسليم خيالية. لا تتضمن بيانات عملاء أو حجوزات.";
export const MAX_INPUT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const USAGE = "node scripts/send-gmail-self-test.mjs [--send-self-test]";
const CONFIRMATION = "SEND ONCE";
const GMAIL_FETCH_TIMEOUT_MS = 20_000;
const MAX_SAFE_STRING = 8_192;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001F\u007F-\u009F]/u;
const CLIENT_ID_PATTERN = /^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/u;
const ACCESS_TOKEN_PATTERN = /^[\x21-\x7E]+$/u;
const EMAIL_PATTERN = /^([a-z0-9.]{1,64})@gmail\.com$/u;
const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });

function fail(code) {
  throw new GmailOAuthLocalError(code);
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function assertSafeString(value, code, { min = 1, max = MAX_SAFE_STRING, pattern } = {}) {
  if (typeof value !== "string" || value.length < min || value.length > max) fail(code);
  if (CONTROL_CHARACTER_PATTERN.test(value)) fail(code);
  if (pattern && !pattern.test(value)) fail(code);
  return value;
}

function isNotFound(error) {
  return error && typeof error === "object" && error.code === "ENOENT";
}

function sameFileIdentity(left, right) {
  return Number.isSafeInteger(left?.dev)
    && Number.isSafeInteger(left?.ino)
    && left.dev === right.dev
    && left.ino === right.ino;
}

function isPathInside(parentPath, candidatePath) {
  const relative = path.win32.relative(parentPath, candidatePath);
  return relative === "" || (!relative.startsWith("..\\") && relative !== ".." && !path.win32.isAbsolute(relative));
}

export function parseArguments(argv) {
  if (!Array.isArray(argv)) fail("INVALID_ARGUMENTS");
  if (argv.length === 0) return Object.freeze({ mode: "offline" });
  if (argv.length === 1 && argv[0] === "--send-self-test") {
    return Object.freeze({ mode: "send-self-test" });
  }
  fail("INVALID_ARGUMENTS");
}

export function validateFixedConfiguration(workspacePath = process.cwd()) {
  if (CLIENT_FILE !== String.raw`E:\ZadLoop\TravelWithAbdalla-gmail-oauth-client.json`
      || TOKEN_FILE !== String.raw`E:\ZadLoop\TravelWithAbdalla-gmail-oauth-token.json`
      || ATTEMPT_FILE !== String.raw`E:\ZadLoop\TravelWithAbdalla-gmail-self-test-attempt.json`
      || TOKEN_ENDPOINT !== "https://oauth2.googleapis.com/token"
      || GMAIL_SEND_ENDPOINT !== "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
      || GMAIL_SEND_SCOPE !== "https://www.googleapis.com/auth/gmail.send") {
    fail("FIXED_CONFIGURATION_INVALID");
  }
  const fixedPaths = [CLIENT_FILE, TOKEN_FILE, ATTEMPT_FILE].map((filePath) => path.win32.resolve(filePath));
  if (new Set(fixedPaths.map((filePath) => filePath.toLowerCase())).size !== fixedPaths.length) {
    fail("FIXED_PATH_INVALID");
  }
  const workspace = path.win32.resolve(workspacePath);
  for (const filePath of fixedPaths) {
    if (!path.win32.isAbsolute(filePath)
        || CONTROL_CHARACTER_PATTERN.test(filePath)
        || isPathInside(workspace, filePath)) {
      fail("FIXED_PATH_INVALID");
    }
  }
  return Object.freeze({
    clientPath: fixedPaths[0],
    tokenPath: fixedPaths[1],
    attemptPath: fixedPaths[2],
    attemptParent: path.win32.dirname(fixedPaths[2]),
  });
}

function decodeUtf8(bytes, code) {
  try {
    return UTF8_DECODER.decode(bytes);
  } catch {
    fail(code);
  }
}

async function readSafeExternalText(filePath, label, io) {
  const parentPath = path.win32.dirname(filePath);
  let parentBefore;
  let pathStat;
  try {
    parentBefore = await io.lstat(parentPath);
    pathStat = await io.lstat(filePath);
  } catch {
    fail(`${label}_FILE_UNAVAILABLE`);
  }
  if (parentBefore.isSymbolicLink() || !parentBefore.isDirectory()) fail(`${label}_PARENT_UNSAFE`);
  if (pathStat.isSymbolicLink() || !pathStat.isFile()) fail(`${label}_FILE_UNSAFE`);
  if (!Number.isSafeInteger(pathStat.size) || pathStat.size < 1 || pathStat.size > MAX_FILE_BYTES) {
    fail(`${label}_FILE_SIZE_INVALID`);
  }

  let handle;
  try {
    handle = await io.open(filePath, "r");
  } catch {
    fail(`${label}_FILE_UNAVAILABLE`);
  }

  let bytes;
  let failure;
  try {
    const openedStat = await handle.stat();
    if (!openedStat.isFile()
        || !sameFileIdentity(pathStat, openedStat)
        || openedStat.size !== pathStat.size) {
      fail(`${label}_FILE_CHANGED`);
    }
    bytes = await handle.readFile();
    const finalStat = await handle.stat();
    const parentAfter = await io.lstat(parentPath);
    if (!finalStat.isFile()
        || !sameFileIdentity(openedStat, finalStat)
        || finalStat.size !== openedStat.size
        || parentAfter.isSymbolicLink()
        || !parentAfter.isDirectory()
        || !sameFileIdentity(parentBefore, parentAfter)) {
      fail(`${label}_FILE_CHANGED`);
    }
  } catch (error) {
    failure = error;
  }
  try {
    await handle.close();
  } catch {
    if (!failure) failure = new GmailOAuthLocalError(`${label}_FILE_CLOSE_FAILED`);
  }
  if (failure) {
    if (failure instanceof GmailOAuthLocalError) throw failure;
    fail(`${label}_FILE_UNAVAILABLE`);
  }

  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (buffer.length !== pathStat.size || buffer.length < 1 || buffer.length > MAX_FILE_BYTES) {
    fail(`${label}_FILE_SIZE_INVALID`);
  }
  return decodeUtf8(buffer, `${label}_FILE_UTF8_INVALID`);
}

export function parseRefreshTokenDocument(text, clientId, nowMs = Date.now()) {
  if (typeof text !== "string" || text.length < 1 || text.startsWith("\uFEFF")) {
    fail("REFRESH_DOCUMENT_INVALID");
  }
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    fail("REFRESH_DOCUMENT_INVALID");
  }
  if (!isPlainObject(payload)) fail("REFRESH_DOCUMENT_SCHEMA_INVALID");
  const requiredKeys = ["version", "client_id", "refresh_token", "scope", "created_at", "testOnly"];
  const allowedKeys = new Set([...requiredKeys, "warning"]);
  const keys = Object.keys(payload);
  if (requiredKeys.some((key) => !Object.hasOwn(payload, key))
      || keys.some((key) => !allowedKeys.has(key))) {
    fail("REFRESH_DOCUMENT_SCHEMA_INVALID");
  }
  if (payload.version !== 1 || payload.testOnly !== true) fail("REFRESH_DOCUMENT_SCHEMA_INVALID");
  const documentClientId = assertSafeString(payload.client_id, "REFRESH_CLIENT_ID_INVALID", {
    min: 20,
    max: 512,
    pattern: CLIENT_ID_PATTERN,
  });
  if (documentClientId !== clientId) fail("REFRESH_CLIENT_ID_MISMATCH");
  const refreshToken = assertSafeString(payload.refresh_token, "REFRESH_TOKEN_INVALID", {
    max: MAX_SAFE_STRING,
    pattern: ACCESS_TOKEN_PATTERN,
  });
  if (payload.scope !== GMAIL_SEND_SCOPE) fail("REFRESH_SCOPE_INVALID");
  if (Object.hasOwn(payload, "warning")) {
    assertSafeString(payload.warning, "REFRESH_WARNING_INVALID", { max: 1_024 });
  }
  const createdAt = assertSafeString(payload.created_at, "REFRESH_CREATED_AT_INVALID", { max: 64 });
  const createdMs = Date.parse(createdAt);
  if (!Number.isFinite(nowMs) || nowMs < 0 || !Number.isFinite(createdMs)
      || new Date(createdMs).toISOString() !== createdAt
      || createdMs > nowMs + (5 * 60 * 1000)
      || nowMs - createdMs > MAX_INPUT_AGE_MS) {
    fail("REFRESH_CREATED_AT_INVALID");
  }
  return Object.freeze({ refreshToken, createdAt });
}

async function preflightAttemptLedger(io) {
  const parentPath = path.win32.dirname(ATTEMPT_FILE);
  let parentStat;
  try {
    parentStat = await io.lstat(parentPath);
  } catch {
    fail("ATTEMPT_PARENT_UNAVAILABLE");
  }
  if (parentStat.isSymbolicLink() || !parentStat.isDirectory()) fail("ATTEMPT_PARENT_UNSAFE");
  try {
    await io.lstat(ATTEMPT_FILE);
  } catch (error) {
    if (isNotFound(error)) return parentStat;
    fail("ATTEMPT_LEDGER_STATUS_FAILED");
  }
  fail("ATTEMPT_LEDGER_EXISTS");
}

export function validateDedicatedGmailAddress(value) {
  const address = assertSafeString(value, "DEDICATED_GMAIL_ADDRESS_INVALID", { min: 1, max: 80 });
  const match = EMAIL_PATTERN.exec(address);
  if (!match) fail("DEDICATED_GMAIL_ADDRESS_INVALID");
  const localPart = match[1];
  if (localPart.startsWith(".") || localPart.endsWith(".") || localPart.includes("..")) {
    fail("DEDICATED_GMAIL_ADDRESS_INVALID");
  }
  return address;
}

export async function collectOperatorConfirmation({
  stdin = process.stdin,
  stdout = process.stdout,
  promptImpl,
} = {}) {
  let question = promptImpl;
  let readline;
  if (question === undefined) {
    if (!stdin?.isTTY || !stdout?.isTTY) fail("INTERACTIVE_TTY_REQUIRED");
    readline = createInterface({ input: stdin, output: stdout, terminal: true });
    question = (text) => readline.question(text);
  }
  if (typeof question !== "function") fail("PROMPT_DEPENDENCY_INVALID");
  try {
    const address = validateDedicatedGmailAddress(await question(
      "Enter the dedicated Gmail account address (same sender and recipient): ",
    ));
    const confirmation = await question(
      "Confirm this is the same Gmail account you authorized and will use as both sender and recipient; type SEND ONCE: ",
    );
    if (confirmation !== CONFIRMATION) fail("OPERATOR_CONFIRMATION_REQUIRED");
    return address;
  } catch (error) {
    if (error instanceof GmailOAuthLocalError) throw error;
    fail("OPERATOR_INPUT_CANCELLED");
  } finally {
    readline?.close();
  }
}

function wrapBase64(value) {
  return value.match(/.{1,76}/gu)?.join("\r\n") ?? "";
}

export function buildMimeMessage(address) {
  const validatedAddress = validateDedicatedGmailAddress(address);
  const encodedBody = wrapBase64(Buffer.from(FIXED_BODY, "utf8").toString("base64"));
  const message = [
    `From: ${validatedAddress}`,
    `To: ${validatedAddress}`,
    `Subject: ${FIXED_SUBJECT}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    encodedBody,
    "",
  ].join("\r\n");
  return Object.freeze({
    message,
    raw: Buffer.from(message, "utf8").toString("base64url"),
  });
}

function validateAccessTokenResponse(payload) {
  if (!isPlainObject(payload)) fail("TOKEN_RESPONSE_SCHEMA_INVALID");
  const accessToken = assertSafeString(payload.access_token, "TOKEN_ACCESS_TOKEN_MISSING", {
    max: MAX_SAFE_STRING,
    pattern: ACCESS_TOKEN_PATTERN,
  });
  if (payload.token_type !== "Bearer") fail("TOKEN_TYPE_INVALID");
  if (!Number.isInteger(payload.expires_in) || payload.expires_in < 1 || payload.expires_in > 31_536_000) {
    fail("TOKEN_EXPIRY_INVALID");
  }
  if (Object.hasOwn(payload, "scope") && payload.scope !== GMAIL_SEND_SCOPE) fail("TOKEN_SCOPE_INVALID");
  return Object.freeze({ accessToken });
}

export async function refreshAccessToken(
  client,
  refreshToken,
  { fetchImpl = globalThis.fetch, timeoutSignal = AbortSignal.timeout } = {},
) {
  if (!isPlainObject(client)) fail("CLIENT_SCHEMA_INVALID");
  const clientId = assertSafeString(client.clientId, "CLIENT_ID_INVALID", {
    min: 20,
    max: 512,
    pattern: CLIENT_ID_PATTERN,
  });
  const clientSecret = assertSafeString(client.clientSecret, "CLIENT_SECRET_INVALID", {
    min: 8,
    max: 1_024,
    pattern: ACCESS_TOKEN_PATTERN,
  });
  assertSafeString(refreshToken, "REFRESH_TOKEN_INVALID", { max: MAX_SAFE_STRING, pattern: ACCESS_TOKEN_PATTERN });
  if (typeof fetchImpl !== "function" || typeof timeoutSignal !== "function") fail("TOKEN_DEPENDENCY_INVALID");

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const signal = timeoutSignal(TOKEN_FETCH_TIMEOUT_MS);
  let response;
  try {
    response = await fetchImpl(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      redirect: "manual",
      signal,
    });
  } catch {
    if (signal?.aborted) fail("TOKEN_REQUEST_TIMEOUT");
    fail("TOKEN_REQUEST_FAILED");
  }
  if (!response || !Number.isInteger(response.status)) fail("TOKEN_RESPONSE_INVALID");
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel().catch(() => {});
    fail("TOKEN_REDIRECT_REFUSED");
  }
  if (response.status !== 200) {
    await response.body?.cancel().catch(() => {});
    fail("TOKEN_REQUEST_DENIED");
  }
  return validateAccessTokenResponse(await readBoundedJsonResponse(response));
}

async function verifyReservedLedger(io, parentIdentity, fileIdentity) {
  let parentStat;
  let fileStat;
  try {
    parentStat = await io.lstat(path.win32.dirname(ATTEMPT_FILE));
    fileStat = await io.lstat(ATTEMPT_FILE);
  } catch {
    fail("ATTEMPT_LEDGER_RACE_DETECTED");
  }
  if (parentStat.isSymbolicLink()
      || !parentStat.isDirectory()
      || !sameFileIdentity(parentIdentity, parentStat)
      || fileStat.isSymbolicLink()
      || !fileStat.isFile()
      || !sameFileIdentity(fileIdentity, fileStat)) {
    fail("ATTEMPT_LEDGER_RACE_DETECTED");
  }
}

export async function reserveSendAttempt(parentIdentity, {
  io = { lstat, open },
  now = Date.now,
} = {}) {
  const nowMs = now();
  if (!Number.isFinite(nowMs) || nowMs < 0) fail("CLOCK_INVALID");
  const reservedAt = new Date(nowMs).toISOString();
  const serialized = `${JSON.stringify({
    version: 1,
    reservedAt,
    testOnly: true,
    status: "SEND_ATTEMPT_RESERVED",
  }, null, 2)}\n`;
  if (Buffer.byteLength(serialized, "utf8") > 1_024) fail("ATTEMPT_LEDGER_SERIALIZATION_INVALID");

  const currentParent = await preflightAttemptLedger(io);
  if (!sameFileIdentity(parentIdentity, currentParent)) fail("ATTEMPT_LEDGER_RACE_DETECTED");
  let handle;
  try {
    handle = await io.open(ATTEMPT_FILE, "wx", 0o600);
  } catch (error) {
    if (error && typeof error === "object" && error.code === "EEXIST") fail("ATTEMPT_LEDGER_EXISTS");
    fail("ATTEMPT_LEDGER_CREATE_FAILED");
  }

  try {
    const fileIdentity = await handle.stat();
    if (!fileIdentity.isFile()) fail("ATTEMPT_LEDGER_CREATE_FAILED");
    await verifyReservedLedger(io, parentIdentity, fileIdentity);
    await handle.writeFile(serialized, { encoding: "utf8" });
    await handle.sync();
    await verifyReservedLedger(io, parentIdentity, fileIdentity);
    await handle.close();
    handle = undefined;
  } catch (error) {
    try {
      await handle?.close();
    } catch {
      // The immutable reservation is deliberately retained after any create/write/close ambiguity.
    }
    if (error instanceof GmailOAuthLocalError) throw error;
    fail("ATTEMPT_LEDGER_WRITE_FAILED");
  }
  return Object.freeze({ reservedAt });
}

function validateSendResponse(payload) {
  if (!isPlainObject(payload)) fail("SEND_RESPONSE_MALFORMED_RESULT_UNKNOWN");
  const idOptions = { max: 512, pattern: /^[A-Za-z0-9_-]+$/u };
  assertSafeString(payload.id, "SEND_RESPONSE_MALFORMED_RESULT_UNKNOWN", idOptions);
  if (Object.hasOwn(payload, "threadId")) {
    assertSafeString(payload.threadId, "SEND_RESPONSE_MALFORMED_RESULT_UNKNOWN", idOptions);
  }
}

export async function sendGmailMessage(
  accessToken,
  raw,
  { fetchImpl = globalThis.fetch, timeoutSignal = AbortSignal.timeout } = {},
) {
  const token = assertSafeString(accessToken, "TOKEN_ACCESS_TOKEN_MISSING", {
    max: MAX_SAFE_STRING,
    pattern: ACCESS_TOKEN_PATTERN,
  });
  assertSafeString(raw, "MIME_RAW_INVALID", { max: 64 * 1024, pattern: /^[A-Za-z0-9_-]+$/u });
  if (typeof fetchImpl !== "function" || typeof timeoutSignal !== "function") fail("SEND_DEPENDENCY_INVALID");
  const signal = timeoutSignal(GMAIL_FETCH_TIMEOUT_MS);
  let response;
  try {
    response = await fetchImpl(GMAIL_SEND_ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ raw }),
      redirect: "manual",
      signal,
    });
  } catch {
    if (signal?.aborted) fail("SEND_TIMEOUT_RESULT_UNKNOWN");
    fail("SEND_TRANSPORT_RESULT_UNKNOWN");
  }
  if (!response || !Number.isInteger(response.status)) fail("SEND_RESPONSE_MALFORMED_RESULT_UNKNOWN");
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel().catch(() => {});
    fail("SEND_REDIRECT_RESULT_UNKNOWN");
  }
  if (response.status >= 500) {
    await response.body?.cancel().catch(() => {});
    fail("SEND_SERVER_RESULT_UNKNOWN");
  }
  if (response.status >= 400) {
    await response.body?.cancel().catch(() => {});
    fail("SEND_REQUEST_DENIED_NO_RETRY");
  }
  if (response.status !== 200) {
    await response.body?.cancel().catch(() => {});
    fail("SEND_STATUS_RESULT_UNKNOWN");
  }
  let payload;
  try {
    payload = await readBoundedJsonResponse(response);
  } catch {
    fail("SEND_RESPONSE_MALFORMED_RESULT_UNKNOWN");
  }
  validateSendResponse(payload);
  return Object.freeze({ accepted: true });
}

export async function performSelfTest({
  io = { lstat, open },
  fetchImpl = globalThis.fetch,
  timeoutSignal = AbortSignal.timeout,
  promptImpl,
  stdin = process.stdin,
  stdout = process.stdout,
  now = Date.now,
  workspacePath = process.cwd(),
} = {}) {
  validateFixedConfiguration(workspacePath);
  const parentIdentity = await preflightAttemptLedger(io);
  const clientText = await readSafeExternalText(CLIENT_FILE, "CLIENT", io);
  const client = parseInstalledClientJson(clientText);
  const tokenText = await readSafeExternalText(TOKEN_FILE, "REFRESH", io);
  const token = parseRefreshTokenDocument(tokenText, client.clientId, now());
  const address = await collectOperatorConfirmation({ stdin, stdout, promptImpl });
  const mime = buildMimeMessage(address);
  const access = await refreshAccessToken(client, token.refreshToken, { fetchImpl, timeoutSignal });
  const reservation = await reserveSendAttempt(parentIdentity, { io, now });
  await sendGmailMessage(access.accessToken, mime.raw, { fetchImpl, timeoutSignal });
  return Object.freeze({ accepted: true, reservedAt: reservation.reservedAt });
}

function offlineReport() {
  return {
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
  };
}

function failedReport(error) {
  return {
    gmailApiAccepted: false,
    deliveryProven: false,
    errorCode: error instanceof GmailOAuthLocalError ? error.code : "UNEXPECTED_ERROR",
    instruction: "Do not retry automatically. If the attempt ledger exists, keep it and inspect Gmail Inbox and Sent manually.",
    ...(error instanceof GmailOAuthLocalError && error.code === "INVALID_ARGUMENTS" ? { usage: USAGE } : {}),
  };
}

export async function runCli(argv, {
  stdout = process.stdout,
  stderr = process.stderr,
  ...dependencies
} = {}) {
  try {
    const { mode } = parseArguments(argv);
    if (mode === "offline") {
      stdout.write(`${JSON.stringify(offlineReport())}\n`);
      return 0;
    }
    const result = await performSelfTest({ ...dependencies, stdout });
    stdout.write(`${JSON.stringify({
      gmailApiAccepted: result.accepted,
      deliveryProven: false,
      attemptReserved: true,
      reservedAt: result.reservedAt,
      testOnly: true,
      instruction: "Google accepted the send request. Inspect Gmail Inbox and Sent manually; API acceptance is not delivery proof.",
    })}\n`);
    return 0;
  } catch (error) {
    stderr.write(`${JSON.stringify(failedReport(error))}\n`);
    return 1;
  }
}

const isMain = process.argv[1]
  && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  process.exitCode = await runCli(process.argv.slice(2));
}
