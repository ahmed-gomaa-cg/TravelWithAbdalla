import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { lstat, open, unlink } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const CLIENT_FILE = String.raw`E:\ZadLoop\TravelWithAbdalla-gmail-oauth-client.json`;
export const TOKEN_FILE = String.raw`E:\ZadLoop\TravelWithAbdalla-gmail-oauth-token.json`;
export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
export const AUTHORIZATION_ISSUER = "https://accounts.google.com";
export const AUTHORIZATION_ENDPOINT = `${AUTHORIZATION_ISSUER}/o/oauth2/v2/auth`;
export const ALLOWED_CLIENT_AUTH_URIS = Object.freeze([
  "https://accounts.google.com/o/oauth2/auth",
  AUTHORIZATION_ENDPOINT,
]);
export const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const CALLBACK_PATH = "/oauth/callback";
export const MAX_FILE_BYTES = 64 * 1024;
export const MAX_TOKEN_RESPONSE_BYTES = 64 * 1024;
export const MAX_CALLBACK_URL_BYTES = 8 * 1024;
export const CALLBACK_TIMEOUT_MS = 5 * 60 * 1000;
export const TOKEN_FETCH_TIMEOUT_MS = 20 * 1000;
export const RESPONSE_FINISH_TIMEOUT_MS = 5 * 1000;
export const SERVER_CLOSE_TIMEOUT_MS = 1 * 1000;

const USAGE = "node scripts/authorize-gmail-local.mjs [--authorize]";
const CLIENT_ID_PATTERN = /^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001F\u007F-\u009F]/u;
const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });
const CALLBACK_SUCCESS_HTML = "<!doctype html><html><head><meta charset=\"utf-8\"><title>Authorization received</title></head><body><p>Authorization response received. Return to the console.</p></body></html>";
const CALLBACK_ERROR_HTML = "<!doctype html><html><head><meta charset=\"utf-8\"><title>Authorization not completed</title></head><body><p>Authorization was not completed. Return to the console.</p></body></html>";
const CALLBACK_REJECTED_HTML = "<!doctype html><html><head><meta charset=\"utf-8\"><title>Request rejected</title></head><body><p>This local request was rejected.</p></body></html>";

export class GmailOAuthLocalError extends Error {
  constructor(code) {
    super(code);
    this.name = "GmailOAuthLocalError";
    this.code = code;
  }
}

function fail(code) {
  throw new GmailOAuthLocalError(code);
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function assertSafeString(value, code, { min = 1, max = 8_192, pattern } = {}) {
  if (typeof value !== "string" || value.length < min || value.length > max) fail(code);
  if (CONTROL_CHARACTER_PATTERN.test(value)) fail(code);
  if (pattern && !pattern.test(value)) fail(code);
  return value;
}

function assertAllJsonStringsSafe(value, code = "CLIENT_JSON_UNSAFE", depth = 0) {
  if (depth > 32) fail(code);
  if (typeof value === "string") {
    assertSafeString(value, code, { min: 0, max: 16_384 });
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) assertAllJsonStringsSafe(item, code, depth + 1);
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      assertSafeString(key, code, { min: 1, max: 256 });
      assertAllJsonStringsSafe(item, code, depth + 1);
    }
  }
}

function isPathInside(parentPath, candidatePath) {
  const relative = path.win32.relative(parentPath, candidatePath);
  return relative === "" || (!relative.startsWith("..\\") && relative !== ".." && !path.win32.isAbsolute(relative));
}

export function validateFixedConfiguration(workspacePath = process.cwd()) {
  if (AUTHORIZATION_ISSUER !== "https://accounts.google.com"
      || AUTHORIZATION_ENDPOINT !== `${AUTHORIZATION_ISSUER}/o/oauth2/v2/auth`) {
    fail("FIXED_CONFIGURATION_INVALID");
  }
  if (TOKEN_ENDPOINT !== "https://oauth2.googleapis.com/token") fail("FIXED_CONFIGURATION_INVALID");
  if (GMAIL_SEND_SCOPE !== "https://www.googleapis.com/auth/gmail.send") {
    fail("FIXED_CONFIGURATION_INVALID");
  }
  if (ALLOWED_CLIENT_AUTH_URIS.length !== 2
      || !ALLOWED_CLIENT_AUTH_URIS.includes("https://accounts.google.com/o/oauth2/auth")
      || !ALLOWED_CLIENT_AUTH_URIS.includes(AUTHORIZATION_ENDPOINT)) {
    fail("FIXED_CONFIGURATION_INVALID");
  }
  if (!path.win32.isAbsolute(CLIENT_FILE) || !path.win32.isAbsolute(TOKEN_FILE)) {
    fail("FIXED_PATH_INVALID");
  }
  if (CLIENT_FILE.toLowerCase() === TOKEN_FILE.toLowerCase()) fail("FIXED_PATH_INVALID");
  if (CONTROL_CHARACTER_PATTERN.test(CLIENT_FILE) || CONTROL_CHARACTER_PATTERN.test(TOKEN_FILE)) {
    fail("FIXED_PATH_INVALID");
  }
  const workspace = path.win32.resolve(workspacePath);
  const clientPath = path.win32.resolve(CLIENT_FILE);
  const tokenPath = path.win32.resolve(TOKEN_FILE);
  if (isPathInside(workspace, clientPath) || isPathInside(workspace, tokenPath)) {
    fail("FIXED_PATH_NOT_EXTERNAL");
  }
  return Object.freeze({ clientPath, tokenPath, tokenParent: path.win32.dirname(tokenPath) });
}

export function parseArguments(argv) {
  if (!Array.isArray(argv)) fail("INVALID_ARGUMENTS");
  if (argv.length === 0) return Object.freeze({ mode: "offline" });
  if (argv.length === 1 && argv[0] === "--authorize") {
    return Object.freeze({ mode: "authorize" });
  }
  fail("INVALID_ARGUMENTS");
}

export function parseInstalledClientJson(text) {
  if (typeof text !== "string" || text.length === 0 || text.startsWith("\uFEFF")) {
    fail("CLIENT_JSON_INVALID");
  }
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    fail("CLIENT_JSON_INVALID");
  }
  assertAllJsonStringsSafe(payload);
  if (!isPlainObject(payload)) fail("CLIENT_JSON_SCHEMA_INVALID");
  const topLevelKeys = Object.keys(payload);
  if (Object.hasOwn(payload, "web")) fail("CLIENT_TYPE_WEB_REFUSED");
  if (topLevelKeys.length !== 1 || topLevelKeys[0] !== "installed" || !isPlainObject(payload.installed)) {
    fail("CLIENT_TYPE_INSTALLED_REQUIRED");
  }

  const installed = payload.installed;
  const clientId = assertSafeString(installed.client_id, "CLIENT_ID_INVALID", {
    min: 20,
    max: 512,
    pattern: CLIENT_ID_PATTERN,
  });
  const clientSecret = assertSafeString(installed.client_secret, "CLIENT_SECRET_INVALID", {
    min: 8,
    max: 1_024,
    pattern: /^[\x21-\x7E]+$/u,
  });
  if (!ALLOWED_CLIENT_AUTH_URIS.includes(installed.auth_uri)) fail("CLIENT_AUTH_URI_INVALID");
  if (installed.token_uri !== TOKEN_ENDPOINT) fail("CLIENT_TOKEN_URI_INVALID");
  if (!Array.isArray(installed.redirect_uris)
      || installed.redirect_uris.length < 1
      || installed.redirect_uris.length > 10) {
    fail("CLIENT_REDIRECT_URIS_INVALID");
  }
  for (const redirectUri of installed.redirect_uris) {
    assertSafeString(redirectUri, "CLIENT_REDIRECT_URIS_INVALID", { max: 256 });
    let parsed;
    try {
      parsed = new URL(redirectUri);
    } catch {
      fail("CLIENT_REDIRECT_URIS_INVALID");
    }
    if (parsed.protocol !== "http:"
        || parsed.hostname !== "localhost"
        || parsed.port !== ""
        || parsed.username !== ""
        || parsed.password !== ""
        || parsed.pathname !== "/"
        || parsed.search !== ""
        || parsed.hash !== "") {
      fail("CLIENT_REDIRECT_URIS_INVALID");
    }
  }

  return Object.freeze({ clientId, clientSecret });
}

function decodeUtf8(bytes, code) {
  try {
    return UTF8_DECODER.decode(bytes);
  } catch {
    fail(code);
  }
}

function isNotFound(error) {
  return error && typeof error === "object" && error.code === "ENOENT";
}

async function requireSafeInputFile(io) {
  let pathStat;
  try {
    pathStat = await io.lstat(CLIENT_FILE);
  } catch {
    fail("CLIENT_FILE_UNAVAILABLE");
  }
  if (pathStat.isSymbolicLink() || !pathStat.isFile()) fail("CLIENT_FILE_UNSAFE");
  if (!Number.isSafeInteger(pathStat.size) || pathStat.size < 1 || pathStat.size > MAX_FILE_BYTES) {
    fail("CLIENT_FILE_SIZE_INVALID");
  }

  let handle;
  try {
    handle = await io.open(CLIENT_FILE, "r");
  } catch {
    fail("CLIENT_FILE_UNAVAILABLE");
  }

  let bytes;
  let failure;
  try {
    const openedStat = await handle.stat();
    if (!openedStat.isFile()
        || !sameFileIdentity(pathStat, openedStat)
        || openedStat.size !== pathStat.size) {
      fail("CLIENT_FILE_CHANGED");
    }
    if (!Number.isSafeInteger(openedStat.size)
        || openedStat.size < 1
        || openedStat.size > MAX_FILE_BYTES) {
      fail("CLIENT_FILE_SIZE_INVALID");
    }
    bytes = await handle.readFile();
    const finalStat = await handle.stat();
    if (!finalStat.isFile()
        || !sameFileIdentity(openedStat, finalStat)
        || finalStat.size !== openedStat.size) {
      fail("CLIENT_FILE_CHANGED");
    }
  } catch (error) {
    failure = error;
  }
  try {
    await handle.close();
  } catch {
    if (!failure) failure = new GmailOAuthLocalError("CLIENT_FILE_CLOSE_FAILED");
  }
  if (failure) {
    if (failure instanceof GmailOAuthLocalError) throw failure;
    fail("CLIENT_FILE_UNAVAILABLE");
  }

  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (buffer.length < 1 || buffer.length > MAX_FILE_BYTES || buffer.length !== pathStat.size) {
    fail("CLIENT_FILE_SIZE_INVALID");
  }
  return parseInstalledClientJson(decodeUtf8(buffer, "CLIENT_FILE_UTF8_INVALID"));
}

async function requireSafeOutputLocation(io) {
  const parentPath = path.win32.dirname(TOKEN_FILE);
  let parentStat;
  try {
    parentStat = await io.lstat(parentPath);
  } catch {
    fail("TOKEN_PARENT_UNAVAILABLE");
  }
  if (parentStat.isSymbolicLink() || !parentStat.isDirectory()) fail("TOKEN_PARENT_UNSAFE");

  try {
    await io.lstat(TOKEN_FILE);
  } catch (error) {
    if (isNotFound(error)) return parentStat;
    fail("TOKEN_FILE_STATUS_FAILED");
  }
  fail("TOKEN_FILE_ALREADY_EXISTS");
}

export async function loadAndValidateClient(
  io = { lstat, open },
  workspacePath = process.cwd(),
) {
  validateFixedConfiguration(workspacePath);
  const client = await requireSafeInputFile(io);
  await requireSafeOutputLocation(io);
  return client;
}

function encodeBase64Url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}

export function createOAuthSecrets(randomBytesImpl = randomBytes) {
  if (typeof randomBytesImpl !== "function") fail("RANDOM_SOURCE_INVALID");
  let stateBytes;
  let verifierBytes;
  try {
    stateBytes = randomBytesImpl(32);
    verifierBytes = randomBytesImpl(32);
  } catch {
    fail("RANDOM_SOURCE_FAILED");
  }
  if (!(stateBytes instanceof Uint8Array) || stateBytes.byteLength !== 32
      || !(verifierBytes instanceof Uint8Array) || verifierBytes.byteLength !== 32) {
    fail("RANDOM_SOURCE_INVALID");
  }
  const state = encodeBase64Url(stateBytes);
  const verifier = encodeBase64Url(verifierBytes);
  const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");
  return Object.freeze({ state, verifier, challenge });
}

export function buildAuthorizationUrl({ clientId, redirectUri, state, challenge }) {
  assertSafeString(clientId, "CLIENT_ID_INVALID", { min: 20, max: 512, pattern: CLIENT_ID_PATTERN });
  assertSafeString(state, "OAUTH_STATE_INVALID", { min: 43, max: 43, pattern: /^[A-Za-z0-9_-]+$/u });
  assertSafeString(challenge, "PKCE_CHALLENGE_INVALID", { min: 43, max: 43, pattern: /^[A-Za-z0-9_-]+$/u });
  let redirect;
  try {
    redirect = new URL(redirectUri);
  } catch {
    fail("LOOPBACK_REDIRECT_INVALID");
  }
  const expectedRedirect = `http://127.0.0.1:${redirect.port}${CALLBACK_PATH}`;
  if (redirect.href !== expectedRedirect) fail("LOOPBACK_REDIRECT_INVALID");
  const authorizationUrl = new URL(AUTHORIZATION_ENDPOINT);
  authorizationUrl.searchParams.set("response_type", "code");
  authorizationUrl.searchParams.set("client_id", clientId);
  authorizationUrl.searchParams.set("redirect_uri", redirectUri);
  authorizationUrl.searchParams.set("scope", GMAIL_SEND_SCOPE);
  authorizationUrl.searchParams.set("access_type", "offline");
  authorizationUrl.searchParams.set("prompt", "consent");
  authorizationUrl.searchParams.set("state", state);
  authorizationUrl.searchParams.set("code_challenge", challenge);
  authorizationUrl.searchParams.set("code_challenge_method", "S256");
  authorizationUrl.searchParams.set("include_granted_scopes", "false");
  return authorizationUrl.href;
}

function constantTimeStateEqual(actual, expected) {
  if (typeof actual !== "string" || typeof expected !== "string") return false;
  const actualBytes = Buffer.from(actual, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  if (actualBytes.byteLength !== expectedBytes.byteLength) return false;
  return timingSafeEqual(actualBytes, expectedBytes);
}

function callbackRejected(status = 400) {
  return Object.freeze({ kind: "reject", status });
}

export function evaluateCallbackRequest({ method, rawUrl, host, boundPort, expectedState, alreadyAccepted = false }) {
  if (!Number.isInteger(boundPort) || boundPort < 1 || boundPort > 65_535) fail("LOOPBACK_PORT_INVALID");
  if (alreadyAccepted) return callbackRejected(409);
  if (method !== "GET") return callbackRejected(405);
  if (host !== `127.0.0.1:${boundPort}`) return callbackRejected(400);
  if (typeof rawUrl !== "string"
      || rawUrl.length < 1
      || Buffer.byteLength(rawUrl, "utf8") > MAX_CALLBACK_URL_BYTES
      || CONTROL_CHARACTER_PATTERN.test(rawUrl)
      || !rawUrl.startsWith("/")
      || rawUrl.startsWith("//")
      || rawUrl.includes("#")) {
    return callbackRejected(400);
  }

  let parsed;
  try {
    parsed = new URL(rawUrl, `http://127.0.0.1:${boundPort}`);
  } catch {
    return callbackRejected(400);
  }
  if (parsed.pathname !== CALLBACK_PATH) return callbackRejected(404);

  const entries = [...parsed.searchParams.entries()];
  if (entries.length < 2 || entries.length > 4) return callbackRejected(400);
  const names = entries.map(([name]) => name);
  if (new Set(names).size !== names.length) return callbackRejected(400);
  const allowedSuccessNames = new Set(["state", "code", "scope", "iss"]);
  const allowedErrorNames = new Set(["state", "error", "iss"]);
  const allowedSuccess = entries.length >= 2
    && names.includes("state")
    && names.includes("code")
    && !names.includes("error")
    && names.every((name) => allowedSuccessNames.has(name));
  const allowedError = entries.length >= 2
    && entries.length <= 3
    && names.includes("state")
    && names.includes("error")
    && names.every((name) => allowedErrorNames.has(name));
  if (!allowedSuccess && !allowedError) return callbackRejected(400);

  if (parsed.searchParams.has("iss")
      && parsed.searchParams.get("iss") !== AUTHORIZATION_ISSUER) {
    return callbackRejected(400);
  }

  const state = parsed.searchParams.get("state");
  if (!state
      || CONTROL_CHARACTER_PATTERN.test(state)
      || state.length !== expectedState.length
      || !constantTimeStateEqual(state, expectedState)) {
    return callbackRejected(400);
  }

  if (allowedError) {
    const oauthError = parsed.searchParams.get("error");
    if (oauthError !== "access_denied") return callbackRejected(400);
    return Object.freeze({ kind: "access_denied", status: 200 });
  }

  if (parsed.searchParams.has("scope")) {
    const callbackScope = parsed.searchParams.get("scope");
    if (callbackScope !== GMAIL_SEND_SCOPE || CONTROL_CHARACTER_PATTERN.test(callbackScope)) {
      return callbackRejected(400);
    }
    // Callback scope is compatibility metadata only; the token response remains authoritative.
  }

  const code = parsed.searchParams.get("code");
  if (typeof code !== "string"
      || code.length < 1
      || code.length > 4_096
      || CONTROL_CHARACTER_PATTERN.test(code)) {
    return callbackRejected(400);
  }
  return Object.freeze({ kind: "success", status: 200, code });
}

function callbackHeaders() {
  return {
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Content-Type": "text/html; charset=utf-8",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  };
}

async function writeStaticResponse(response, status, html) {
  await new Promise((resolve, reject) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const failResponse = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new GmailOAuthLocalError("CALLBACK_RESPONSE_FAILED"));
    };
    const timer = setTimeout(() => {
      try {
        response.destroy();
      } catch {
        // The response is already unusable; the safe error below is sufficient.
      }
      failResponse();
    }, RESPONSE_FINISH_TIMEOUT_MS);
    response.once("finish", finish);
    response.once("close", () => {
      if (!response.writableFinished) failResponse();
    });
    response.once("error", failResponse);
    response.writeHead(status, callbackHeaders());
    response.end(html);
  });
}

async function listenLoopback(server) {
  await new Promise((resolve, reject) => {
    const onError = () => {
      server.off("listening", onListening);
      reject(new GmailOAuthLocalError("LOOPBACK_LISTEN_FAILED"));
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen({ host: "127.0.0.1", port: 0, exclusive: true });
  });
}

async function closeLoopbackServer(server, sockets) {
  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(forceTimer);
      resolve();
    };
    const forceTimer = setTimeout(() => {
      try {
        server.closeAllConnections?.();
      } catch {
        // Socket destruction below is the final bounded fallback.
      }
      for (const socket of sockets) socket.destroy();
      finish();
    }, SERVER_CLOSE_TIMEOUT_MS);
    try {
      server.close(finish);
      server.closeIdleConnections?.();
    } catch {
      for (const socket of sockets) socket.destroy();
      finish();
    }
  });
}

export async function startNodeLoopbackSession({ expectedState }) {
  assertSafeString(expectedState, "OAUTH_STATE_INVALID", {
    min: 43,
    max: 43,
    pattern: /^[A-Za-z0-9_-]+$/u,
  });
  const sockets = new Set();
  let accepted = false;
  let settled = false;
  let closed = false;
  let resolveCallback;
  let rejectCallback;
  const callbackPromise = new Promise((resolve, reject) => {
    resolveCallback = resolve;
    rejectCallback = reject;
  });
  const settleSuccess = (value) => {
    if (settled) return;
    settled = true;
    clearTimeout(callbackTimer);
    resolveCallback(value);
  };
  const settleFailure = (error) => {
    if (settled) return;
    settled = true;
    clearTimeout(callbackTimer);
    rejectCallback(error);
  };

  const server = createServer((request, response) => {
    const decision = evaluateCallbackRequest({
      method: request.method,
      rawUrl: request.url,
      host: request.headers.host,
      boundPort: sessionPort,
      expectedState,
      alreadyAccepted: accepted,
    });
    if (decision.kind === "reject") {
      void writeStaticResponse(response, decision.status, CALLBACK_REJECTED_HTML).catch(() => {});
      return;
    }
    accepted = true;
    clearTimeout(callbackTimer);
    const html = decision.kind === "success" ? CALLBACK_SUCCESS_HTML : CALLBACK_ERROR_HTML;
    void writeStaticResponse(response, decision.status, html)
      .then(() => {
        if (decision.kind === "success") settleSuccess(Object.freeze({ code: decision.code }));
        else settleFailure(new GmailOAuthLocalError("OAUTH_ACCESS_DENIED"));
      })
      .catch((error) => settleFailure(error));
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  server.on("clientError", (_error, socket) => socket.destroy());

  let sessionPort = 0;
  let callbackTimer;
  try {
    await listenLoopback(server);
    const address = server.address();
    if (!address || typeof address === "string"
        || address.address !== "127.0.0.1"
        || !Number.isInteger(address.port)
        || address.port < 1
        || address.port > 65_535) {
      fail("LOOPBACK_BIND_INVALID");
    }
    sessionPort = address.port;
    callbackTimer = setTimeout(
      () => settleFailure(new GmailOAuthLocalError("CALLBACK_TIMEOUT")),
      CALLBACK_TIMEOUT_MS,
    );
    server.on("error", () => settleFailure(new GmailOAuthLocalError("LOOPBACK_SERVER_FAILED")));
  } catch (error) {
    await closeLoopbackServer(server, sockets);
    if (error instanceof GmailOAuthLocalError) throw error;
    fail("LOOPBACK_LISTEN_FAILED");
  }

  return Object.freeze({
    port: sessionPort,
    waitForCallback: () => callbackPromise,
    close: async () => {
      if (closed) return;
      closed = true;
      clearTimeout(callbackTimer);
      await closeLoopbackServer(server, sockets);
    },
  });
}

async function cancelResponseBody(response) {
  try {
    await response.body?.cancel();
  } catch {
    // Cancellation is best-effort and never exposes the remote response.
  }
}

export async function readBoundedJsonResponse(response) {
  const contentLength = response.headers?.get?.("content-length");
  if (contentLength !== null && contentLength !== undefined && contentLength !== "") {
    if (!/^\d+$/u.test(contentLength) || Number(contentLength) > MAX_TOKEN_RESPONSE_BYTES) {
      await cancelResponseBody(response);
      fail("TOKEN_RESPONSE_TOO_LARGE");
    }
  }
  const contentType = response.headers?.get?.("content-type");
  if (typeof contentType === "string"
      && contentType !== ""
      && !/^application\/json(?:\s*;|$)/iu.test(contentType)) {
    await cancelResponseBody(response);
    fail("TOKEN_RESPONSE_CONTENT_TYPE_INVALID");
  }
  if (!response.body || typeof response.body.getReader !== "function") fail("TOKEN_RESPONSE_BODY_INVALID");

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) fail("TOKEN_RESPONSE_BODY_INVALID");
      total += value.byteLength;
      if (total > MAX_TOKEN_RESPONSE_BYTES) {
        await reader.cancel();
        fail("TOKEN_RESPONSE_TOO_LARGE");
      }
      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    if (error instanceof GmailOAuthLocalError) throw error;
    fail("TOKEN_RESPONSE_READ_FAILED");
  }

  let parsed;
  try {
    parsed = JSON.parse(decodeUtf8(Buffer.concat(chunks, total), "TOKEN_RESPONSE_UTF8_INVALID"));
  } catch (error) {
    if (error instanceof GmailOAuthLocalError) throw error;
    fail("TOKEN_RESPONSE_JSON_INVALID");
  }
  if (!isPlainObject(parsed)) fail("TOKEN_RESPONSE_SCHEMA_INVALID");
  assertAllJsonStringsSafe(parsed, "TOKEN_RESPONSE_JSON_UNSAFE");
  return parsed;
}

export function validateTokenResponse(payload) {
  if (!isPlainObject(payload)) fail("TOKEN_RESPONSE_SCHEMA_INVALID");
  const refreshToken = assertSafeString(payload.refresh_token, "TOKEN_REFRESH_TOKEN_MISSING", {
    max: 8_192,
  });
  assertSafeString(payload.access_token, "TOKEN_ACCESS_TOKEN_MISSING", { max: 8_192 });
  if (payload.token_type !== "Bearer") fail("TOKEN_TYPE_INVALID");
  if (payload.scope !== GMAIL_SEND_SCOPE) fail("TOKEN_SCOPE_INVALID");
  if (!Number.isFinite(payload.expires_in)
      || !Number.isInteger(payload.expires_in)
      || payload.expires_in < 1
      || payload.expires_in > 31_536_000) {
    fail("TOKEN_EXPIRY_INVALID");
  }
  return Object.freeze({ refreshToken });
}

export async function exchangeAuthorizationCode(
  client,
  { code, redirectUri, verifier },
  {
    fetchImpl = globalThis.fetch,
    timeoutSignal = AbortSignal.timeout,
  } = {},
) {
  if (!isPlainObject(client)) fail("CLIENT_SCHEMA_INVALID");
  assertSafeString(client.clientId, "CLIENT_ID_INVALID", {
    min: 20,
    max: 512,
    pattern: CLIENT_ID_PATTERN,
  });
  assertSafeString(client.clientSecret, "CLIENT_SECRET_INVALID", {
    min: 8,
    max: 1_024,
    pattern: /^[\x21-\x7E]+$/u,
  });
  assertSafeString(code, "AUTHORIZATION_CODE_INVALID", { max: 4_096 });
  assertSafeString(verifier, "PKCE_VERIFIER_INVALID", {
    min: 43,
    max: 43,
    pattern: /^[A-Za-z0-9_-]+$/u,
  });
  buildAuthorizationUrl({
    clientId: client.clientId,
    redirectUri,
    state: "A".repeat(43),
    challenge: "B".repeat(43),
  });
  if (typeof fetchImpl !== "function" || typeof timeoutSignal !== "function") {
    fail("TOKEN_DEPENDENCY_INVALID");
  }
  const body = new URLSearchParams();
  body.set("client_id", client.clientId);
  body.set("client_secret", client.clientSecret);
  body.set("code", code);
  body.set("grant_type", "authorization_code");
  body.set("redirect_uri", redirectUri);
  body.set("code_verifier", verifier);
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
    await cancelResponseBody(response);
    fail("TOKEN_REDIRECT_REFUSED");
  }
  if (response.status !== 200) {
    await cancelResponseBody(response);
    fail("TOKEN_REQUEST_DENIED");
  }
  return validateTokenResponse(await readBoundedJsonResponse(response));
}

function sameFileIdentity(left, right) {
  return Number.isSafeInteger(left.dev)
    && Number.isSafeInteger(left.ino)
    && left.dev === right.dev
    && left.ino === right.ino;
}

async function verifyCreatedOutput(io, parentIdentity, fileIdentity) {
  let currentParent;
  let currentFile;
  try {
    currentParent = await io.lstat(path.win32.dirname(TOKEN_FILE));
    currentFile = await io.lstat(TOKEN_FILE);
  } catch {
    fail("TOKEN_FILE_RACE_DETECTED");
  }
  if (currentParent.isSymbolicLink()
      || !currentParent.isDirectory()
      || !sameFileIdentity(currentParent, parentIdentity)
      || currentFile.isSymbolicLink()
      || !currentFile.isFile()
      || !sameFileIdentity(currentFile, fileIdentity)) {
    fail("TOKEN_FILE_RACE_DETECTED");
  }
}

async function removeOwnFailedOutput(io, identity) {
  let current;
  try {
    current = await io.lstat(TOKEN_FILE);
  } catch {
    return false;
  }
  if (current.isSymbolicLink() || !current.isFile() || !sameFileIdentity(current, identity)) return false;
  try {
    await io.unlink(TOKEN_FILE);
    return true;
  } catch {
    return false;
  }
}

export async function persistRefreshToken(
  { clientId, refreshToken },
  {
    io = { open, lstat, unlink },
    now = Date.now,
  } = {},
) {
  assertSafeString(clientId, "CLIENT_ID_INVALID", { min: 20, max: 512, pattern: CLIENT_ID_PATTERN });
  assertSafeString(refreshToken, "TOKEN_REFRESH_TOKEN_MISSING", { max: 8_192 });
  const nowMs = now();
  if (!Number.isFinite(nowMs) || nowMs < 0) fail("CLOCK_INVALID");
  const createdAt = new Date(nowMs).toISOString();
  const output = Object.freeze({
    version: 1,
    client_id: clientId,
    refresh_token: refreshToken,
    scope: GMAIL_SEND_SCOPE,
    created_at: createdAt,
    testOnly: true,
    warning: "Google OAuth External Testing refresh tokens can expire after 7 days; review Windows file permissions and do not treat this file as encrypted at rest.",
  });
  const serialized = `${JSON.stringify(output, null, 2)}\n`;

  const parentIdentity = await requireSafeOutputLocation(io);
  let handle;
  try {
    handle = await io.open(TOKEN_FILE, "wx", 0o600);
  } catch (error) {
    if (error && typeof error === "object" && error.code === "EEXIST") {
      fail("TOKEN_FILE_ALREADY_EXISTS");
    }
    fail("TOKEN_FILE_CREATE_FAILED");
  }

  let identity;
  try {
    identity = await handle.stat();
    if (!identity.isFile()) fail("TOKEN_FILE_CREATE_FAILED");
    await verifyCreatedOutput(io, parentIdentity, identity);
    await handle.writeFile(serialized, { encoding: "utf8" });
    await handle.sync();
    await verifyCreatedOutput(io, parentIdentity, identity);
    await handle.close();
    handle = undefined;
  } catch (error) {
    try {
      await handle?.close();
    } catch {
      // Cleanup below still verifies identity before any removal.
    }
    if (identity) await removeOwnFailedOutput(io, identity);
    if (error instanceof GmailOAuthLocalError) throw error;
    fail("TOKEN_FILE_WRITE_FAILED");
  }
  return Object.freeze({ createdAt });
}

export async function authorizeLocal(
  {
    io = { lstat, open, unlink },
    fetchImpl = globalThis.fetch,
    timeoutSignal = AbortSignal.timeout,
    randomBytesImpl = randomBytes,
    loopbackFactory = startNodeLoopbackSession,
    now = Date.now,
    workspacePath = process.cwd(),
    onAuthorizationUrl = () => {},
  } = {},
) {
  if (typeof loopbackFactory !== "function" || typeof onAuthorizationUrl !== "function") {
    fail("AUTHORIZATION_DEPENDENCY_INVALID");
  }
  const client = await loadAndValidateClient(io, workspacePath);
  const secrets = createOAuthSecrets(randomBytesImpl);
  let session;
  let primaryError;
  try {
    session = await loopbackFactory({ expectedState: secrets.state });
    if (!session
        || !Number.isInteger(session.port)
        || session.port < 1
        || session.port > 65_535
        || typeof session.waitForCallback !== "function"
        || typeof session.close !== "function") {
      fail("LOOPBACK_SESSION_INVALID");
    }
    const redirectUri = `http://127.0.0.1:${session.port}${CALLBACK_PATH}`;
    const authorizationUrl = buildAuthorizationUrl({
      clientId: client.clientId,
      redirectUri,
      state: secrets.state,
      challenge: secrets.challenge,
    });
    await onAuthorizationUrl(authorizationUrl);
    const callback = await session.waitForCallback();
    if (!isPlainObject(callback)) fail("CALLBACK_RESULT_INVALID");
    const code = assertSafeString(callback.code, "AUTHORIZATION_CODE_INVALID", { max: 4_096 });
    await session.close();
    const token = await exchangeAuthorizationCode(
      client,
      { code, redirectUri, verifier: secrets.verifier },
      { fetchImpl, timeoutSignal },
    );
    const persisted = await persistRefreshToken(
      { clientId: client.clientId, refreshToken: token.refreshToken },
      { io, now },
    );
    return Object.freeze({
      authorized: true,
      tokenStored: true,
      createdAt: persisted.createdAt,
      scope: GMAIL_SEND_SCOPE,
      testOnly: true,
    });
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    if (session) {
      try {
        await session.close();
      } catch {
        if (!primaryError) fail("LOOPBACK_CLOSE_FAILED");
      }
    }
  }
}

function offlineReport() {
  return {
    mode: "OFFLINE_PLAN_ONLY",
    authorizationPerformed: false,
    externalFileRead: false,
    networkUsed: false,
    loopbackServerStarted: false,
    browserOpened: false,
    emailSent: false,
    input: CLIENT_FILE,
    output: TOKEN_FILE,
    scope: GMAIL_SEND_SCOPE,
    liveCommand: "node scripts/authorize-gmail-local.mjs --authorize",
    warning: "Run the live command only after independent review. The default command performs no authorization or external I/O.",
  };
}

function failedReport(error) {
  return {
    authorized: false,
    tokenStored: false,
    errorCode: error instanceof GmailOAuthLocalError ? error.code : "UNEXPECTED_ERROR",
    ...(error instanceof GmailOAuthLocalError && error.code === "INVALID_ARGUMENTS" ? { usage: USAGE } : {}),
  };
}

export async function runCli(
  argv,
  {
    stdout = process.stdout,
    stderr = process.stderr,
    ...authorizationDependencies
  } = {},
) {
  try {
    const { mode } = parseArguments(argv);
    if (mode === "offline") {
      stdout.write(`${JSON.stringify(offlineReport())}\n`);
      return 0;
    }
    const result = await authorizeLocal({
      ...authorizationDependencies,
      onAuthorizationUrl: async (authorizationUrl) => {
        stdout.write(`Copy this private local authorization URL into a browser:\n${authorizationUrl}\n`);
      },
    });
    stdout.write(`${JSON.stringify({
      authorized: result.authorized,
      tokenStored: result.tokenStored,
      scope: result.scope,
      createdAt: result.createdAt,
      testOnly: result.testOnly,
      note: "The refresh token was stored locally; no email was sent and runtime integration remains unchanged.",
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
