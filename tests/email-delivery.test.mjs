import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, resolve } from "node:path";
import ts from "typescript";

// All values below are fictional. No request leaves the process: every fetch is a local mock.
const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, "..");
function load(path) {
  const filename = resolve(root, path);
  const out = { exports: {} };
  const code = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const local = (name) => {
    if (name === "server-only") return {};
    if (name.startsWith(".")) {
      const target = resolve(dirname(filename), name);
      return extname(target) === ".json" ? JSON.parse(readFileSync(target, "utf8")) : load(extname(target) ? target : `${target}.ts`);
    }
    return require(name);
  };
  new Function("require", "module", "exports", code)(local, out, out.exports);
  return out.exports;
}

const email = load("lib/email/delivery.ts");

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const RESEND_URL = "https://api.resend.com/emails";
const SCOPE = "https://www.googleapis.com/auth/gmail.send";

const resendEnv = { RESEND_API_KEY: "re_fictional_key_123", EMAIL_FROM: "Travel <noreply@example.invalid>" };
const gmailVars = {
  GMAIL_CLIENT_ID: "fictional-client-id.apps.googleusercontent.com",
  GMAIL_CLIENT_SECRET: "fictional-client-secret-XYZ",
  GMAIL_REFRESH_TOKEN: "1//fictional-refresh-token-ABC",
  GMAIL_SENDER_EMAIL: "sender.account@example.invalid",
};
const gmailEnv = { EMAIL_PROVIDER: "gmail", ...gmailVars };
const recipient = "customer.person@example.invalid";
const ACCESS_TOKEN = "ya29.fictional-access-token";

const tokenOk = (overrides = {}) => () => Response.json({ access_token: ACCESS_TOKEN, token_type: "Bearer", expires_in: 3599, scope: SCOPE, ...overrides });
const sendOk = () => Response.json({ id: "fictional-message-id", threadId: "fictional-thread-id", labelIds: ["SENT"] });

function google({ token = tokenOk(), send = sendOk } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (url === TOKEN_URL) return token();
    if (url === SEND_URL) return send();
    if (url === RESEND_URL) return { ok: true };
    throw new Error("unexpected URL");
  };
  const of = (url) => calls.filter((call) => call.url === url);
  return { calls, fetchImpl, tokenCalls: () => of(TOKEN_URL), sendCalls: () => of(SEND_URL) };
}

function captureLogs() {
  const lines = [];
  const originals = {};
  for (const level of ["log", "info", "warn", "error", "debug"]) {
    originals[level] = console[level];
    console[level] = (...args) => lines.push(args.map(String).join(" "));
  }
  return { lines, restore: () => Object.assign(console, originals) };
}

async function quietly(fn) {
  const logs = captureLogs();
  try {
    return { result: await fn(), logs: logs.lines };
  } finally {
    logs.restore();
  }
}

function decodeRaw(raw) {
  assert.match(raw, /^[A-Za-z0-9_-]+$/, "raw is base64url without padding");
  const message = Buffer.from(raw, "base64url").toString("utf8");
  const split = message.indexOf("\r\n\r\n");
  assert.ok(split > 0, "headers and body are separated by an empty CRLF line");
  const headerBlock = message.slice(0, split);
  const bodyBlock = message.slice(split + 4);
  const headers = {};
  for (const line of headerBlock.replace(/\r\n[ \t]/g, " ").split("\r\n")) {
    const colon = line.indexOf(":");
    headers[line.slice(0, colon)] = line.slice(colon + 2);
  }
  return { message, headerBlock, bodyBlock, headers };
}

function decodeSubject(value) {
  const words = value.split(" ");
  const bytes = [];
  for (const word of words) {
    const match = /^=\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=$/.exec(word);
    assert.ok(match, `RFC 2047 encoded-word: ${word}`);
    assert.ok(word.length <= 75, "encoded-word length <= 75");
    bytes.push(...Buffer.from(match[1], "base64"));
  }
  return Buffer.from(bytes).toString("utf8");
}

async function sendGmail({ to = recipient, subject = "Booking TWA-ABC234", body = "Hello", env = gmailEnv, fake = google(), now, failureLog } = {}) {
  const { result, logs } = await quietly(() => email.deliverEmail(to, subject, body, { env, fetchImpl: fake.fetchImpl, now, failureLog }));
  return { result, logs, fake };
}

test.beforeEach(() => email.resetGmailTokenCacheForTests());

test("unset or empty EMAIL_PROVIDER keeps the legacy Resend request exactly", async () => {
  for (const provider of [undefined, "", "   "]) {
    const fake = google();
    const env = provider === undefined ? { ...resendEnv, ...gmailVars } : { ...resendEnv, ...gmailVars, EMAIL_PROVIDER: provider };
    const result = await email.deliverEmail(recipient, "Subject", "Line <1>\nLine & 2", { env, fetchImpl: fake.fetchImpl });
    assert.equal(result, true);
    assert.equal(fake.calls.length, 1);
    assert.equal(fake.calls[0].url, RESEND_URL);
    assert.deepEqual(fake.calls[0].options, {
      method: "POST",
      headers: { Authorization: "Bearer re_fictional_key_123", "Content-Type": "application/json" },
      body: JSON.stringify({ from: "Travel <noreply@example.invalid>", to: recipient, subject: "Subject", html: "<p>Line &lt;1&gt;<br>Line &amp; 2</p>" }),
      cache: "no-store",
    });
    assert.equal(email.isEmailConfigured(env), true);
  }
  const fake = google();
  assert.equal(await email.deliverEmail(recipient, "S", "B", { env: { ...gmailVars }, fetchImpl: fake.fetchImpl }), false, "gmail vars alone never select Gmail implicitly");
  assert.equal(fake.calls.length, 0);
  assert.equal(email.isEmailConfigured({ ...gmailVars }), false);
  assert.equal(email.isEmailConfigured({}), false);
});

test("explicit resend uses Resend only, even when Gmail is fully configured", async () => {
  const fake = google();
  const env = { ...resendEnv, ...gmailVars, EMAIL_PROVIDER: "resend" };
  assert.equal(await email.deliverEmail(recipient, "S", "B", { env, fetchImpl: fake.fetchImpl }), true);
  assert.deepEqual(fake.calls.map((call) => call.url), [RESEND_URL]);
  assert.equal(email.isEmailConfigured(env), true);

  const missing = google();
  const noResend = { ...gmailVars, EMAIL_PROVIDER: "resend", RESEND_API_KEY: " ", EMAIL_FROM: "x@example.invalid" };
  assert.equal(await email.deliverEmail(recipient, "S", "B", { env: noResend, fetchImpl: missing.fetchImpl }), false);
  assert.equal(missing.calls.length, 0, "no fallback to Gmail");
  assert.equal(email.isEmailConfigured(noResend), false);
});

test("explicit gmail uses Gmail only, even when Resend is configured", async () => {
  const { result, fake } = await sendGmail({ env: { ...resendEnv, ...gmailEnv } });
  assert.equal(result, true);
  assert.deepEqual(fake.calls.map((call) => call.url), [TOKEN_URL, SEND_URL]);
  assert.equal(email.isEmailConfigured({ ...resendEnv, ...gmailEnv }), true);
});

test("invalid EMAIL_PROVIDER values are not configured and make no request", async () => {
  for (const provider of ["sendgrid", "Gmail", "RESEND", "gmail,resend", "smtp"]) {
    const env = { ...resendEnv, ...gmailVars, EMAIL_PROVIDER: provider };
    const fake = google();
    assert.equal(await email.deliverEmail(recipient, "S", "B", { env, fetchImpl: fake.fetchImpl }), false, provider);
    assert.equal(fake.calls.length, 0, provider);
    assert.equal(email.isEmailConfigured(env), false, provider);
  }
});

test("misconfigured gmail never falls back to Resend", async () => {
  for (const name of Object.keys(gmailVars)) {
    for (const value of [undefined, "", "  \t "]) {
      const env = { ...resendEnv, ...gmailEnv, [name]: value };
      const { result, fake, logs } = await sendGmail({ env });
      assert.equal(result, false, `${name}=${JSON.stringify(value)}`);
      assert.equal(fake.calls.length, 0, `${name}=${JSON.stringify(value)}`);
      assert.deepEqual(logs, []);
      assert.equal(email.isEmailConfigured(env), false);
    }
  }
});

test("token request is an exact form POST to the Google token endpoint", async () => {
  const { result, fake } = await sendGmail();
  assert.equal(result, true);
  const [tokenCall] = fake.tokenCalls();
  assert.equal(tokenCall.url, TOKEN_URL);
  const { options } = tokenCall;
  assert.equal(options.method, "POST");
  assert.deepEqual(options.headers, { "Content-Type": "application/x-www-form-urlencoded" });
  assert.equal(options.redirect, "manual");
  assert.equal(options.cache, "no-store");
  assert.ok(options.signal instanceof AbortSignal);
  assert.equal(typeof options.body, "string");
  const form = new URLSearchParams(options.body);
  assert.deepEqual([...form.keys()].sort(), ["client_id", "client_secret", "grant_type", "refresh_token"]);
  assert.equal(form.get("client_id"), gmailVars.GMAIL_CLIENT_ID);
  assert.equal(form.get("client_secret"), gmailVars.GMAIL_CLIENT_SECRET);
  assert.equal(form.get("refresh_token"), gmailVars.GMAIL_REFRESH_TOKEN);
  assert.equal(form.get("grant_type"), "refresh_token");
});

test("send request is an exact JSON POST with the bearer token and only raw", async () => {
  const { fake } = await sendGmail();
  const sends = fake.sendCalls();
  assert.equal(sends.length, 1);
  const { url, options } = sends[0];
  assert.equal(url, SEND_URL);
  assert.equal(options.method, "POST");
  assert.deepEqual(options.headers, { Authorization: `Bearer ${ACCESS_TOKEN}`, "Content-Type": "application/json" });
  assert.equal(options.redirect, "manual");
  assert.equal(options.cache, "no-store");
  assert.ok(options.signal instanceof AbortSignal);
  const payload = JSON.parse(options.body);
  assert.deepEqual(Object.keys(payload), ["raw"]);
  assert.equal(typeof payload.raw, "string");
});

test("MIME message has the required headers, Arabic subject/body, CRLF and wrapped base64", async () => {
  const subject = "تأكيد الحجز TWA-ABC234";
  const body = "أهلاً <منى> & أصدقاء\nرحلة دافئة إلى البحر";
  const fixedNow = Date.UTC(2026, 10, 4, 9, 30, 0);
  const { fake } = await sendGmail({ subject, body, now: () => fixedNow });
  const { raw } = JSON.parse(fake.sendCalls()[0].options.body);
  assert.doesNotMatch(raw, /=/);
  const { message, headerBlock, bodyBlock, headers } = decodeRaw(raw);

  assert.doesNotMatch(message, /\r(?!\n)/, "no bare CR");
  assert.doesNotMatch(message, /(?<!\r)\n/, "no bare LF");
  for (const line of headerBlock.split("\r\n")) assert.ok(line.length <= 78, `header line too long: ${line.length}`);

  assert.equal(headers.From, gmailVars.GMAIL_SENDER_EMAIL);
  assert.equal(headers.To, recipient);
  assert.equal(headers["MIME-Version"], "1.0");
  assert.equal(headers["Content-Type"], "text/html; charset=UTF-8");
  assert.equal(headers["Content-Transfer-Encoding"], "base64");
  assert.equal(headers.Date, "Wed, 04 Nov 2026 09:30:00 +0000");
  assert.match(headers["Message-ID"], /^<[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@example\.invalid>$/);
  assert.match(headers.Subject, /^=\?UTF-8\?B\?/);
  assert.equal(decodeSubject(headers.Subject), subject);
  assert.doesNotMatch(headerBlock, /[^\x20-\x7e\r\n]/, "headers are 7-bit ASCII");

  const lines = bodyBlock.replace(/\r\n$/, "").split("\r\n");
  for (const line of lines) {
    assert.ok(line.length > 0 && line.length <= 76, `base64 line length ${line.length}`);
    assert.match(line, /^[A-Za-z0-9+/=]+$/);
  }
  const html = Buffer.from(lines.join(""), "base64").toString("utf8");
  assert.equal(html, "<p>أهلاً &lt;منى&gt; &amp; أصدقاء<br>رحلة دافئة إلى البحر</p>");
  assert.ok(lines.length > 1, "a long Arabic body wraps onto several base64 lines");
});

test("long Arabic subjects split into several safe encoded-words on character boundaries", async () => {
  const subject = "تم تأكيد حجزك في رحلة عبدالله إلى الساحل الشمالي مع نقطة التحرك المركزية 😀 والمرجع TWA-ABC234";
  const { fake } = await sendGmail({ subject });
  const { headerBlock, headers } = decodeRaw(JSON.parse(fake.sendCalls()[0].options.body).raw);
  const subjectLines = headerBlock.split("\r\n").filter((line, index, all) => line.startsWith("Subject:") || (line.startsWith(" ") && all.slice(0, index).some((l) => l.startsWith("Subject:"))));
  assert.ok(subjectLines.length > 2, "folded across several lines");
  for (const line of subjectLines) assert.ok(line.length <= 78);
  for (const word of headers.Subject.split(" ")) {
    const bytes = Buffer.from(word.slice(10, -2), "base64");
    assert.equal(Buffer.from(bytes.toString("utf8"), "utf8").length, bytes.length, "each encoded-word holds whole UTF-8 characters");
    assert.doesNotMatch(bytes.toString("utf8"), /\uFFFD/);
  }
  assert.equal(decodeSubject(headers.Subject), subject);
});

test("access token is cached until 60 seconds before expiry, keyed by client and refresh token", async () => {
  let clock = 1_000_000;
  const now = () => clock;
  const fake = google();
  assert.equal((await sendGmail({ fake, now })).result, true);
  clock += 3599_000 - 60_000 - 1;
  assert.equal((await sendGmail({ fake, now })).result, true);
  assert.equal(fake.tokenCalls().length, 1, "cached token reused");
  assert.equal(fake.sendCalls().length, 2);

  clock += 1;
  assert.equal((await sendGmail({ fake, now })).result, true);
  assert.equal(fake.tokenCalls().length, 2, "token refreshed at the 60s margin");

  await sendGmail({ fake, now, env: { ...gmailEnv, GMAIL_REFRESH_TOKEN: "1//another-fictional-refresh" } });
  assert.equal(fake.tokenCalls().length, 3, "different refresh token -> different cache entry");
  await sendGmail({ fake, now, env: { ...gmailEnv, GMAIL_CLIENT_ID: "other-fictional.apps.googleusercontent.com" } });
  assert.equal(fake.tokenCalls().length, 4, "different client id -> different cache entry");
  await sendGmail({ fake, now });
  assert.equal(fake.tokenCalls().length, 4, "original entry still cached");

  email.resetGmailTokenCacheForTests();
  await sendGmail({ fake, now });
  assert.equal(fake.tokenCalls().length, 5, "reset hook clears the cache");
});

test("tokens that expire within the margin are used once but not cached", async () => {
  const fake = google({ token: tokenOk({ expires_in: 60 }) });
  assert.equal((await sendGmail({ fake })).result, true);
  assert.equal((await sendGmail({ fake })).result, true);
  assert.equal(fake.tokenCalls().length, 2);
});

test("a 401 from send clears the cached token without retrying in the same call", async () => {
  let sendStatus = 401;
  const fake = google({ send: () => (sendStatus === 401 ? Response.json({ error: { code: 401 } }, { status: 401 }) : sendOk()) });
  const first = await sendGmail({ fake, failureLog: "status_code_only" });
  assert.equal(first.result, false);
  assert.deepEqual(fake.calls.map((call) => call.url), [TOKEN_URL, SEND_URL], "no retry");
  assert.deepEqual(first.logs, ["status_code_only"]);

  sendStatus = 200;
  assert.equal((await sendGmail({ fake })).result, true);
  assert.equal(fake.tokenCalls().length, 2, "cache was cleared by the 401");
});

test("send failures return false after exactly one send and never retry", async () => {
  const cases = {
    "500": () => new Response("{}", { status: 500 }),
    "403": () => Response.json({ error: "forbidden" }, { status: 403 }),
    "redirect": () => new Response(null, { status: 302, headers: { location: "https://example.invalid/" } }),
    "200 without id": () => Response.json({ threadId: "x" }),
    "200 empty id": () => Response.json({ id: "" }),
    "200 malformed": () => new Response("not json", { status: 200 }),
    "201": () => Response.json({ id: "x" }, { status: 201 }),
    "timeout": () => { throw new DOMException("timed out", "TimeoutError"); },
  };
  for (const [name, send] of Object.entries(cases)) {
    email.resetGmailTokenCacheForTests();
    const { result, fake, logs } = await sendGmail({ fake: google({ send }) });
    assert.equal(result, false, name);
    assert.equal(fake.tokenCalls().length, 1, name);
    assert.equal(fake.sendCalls().length, 1, name);
    assert.deepEqual(logs, ["booking_email_failed"], name);
  }
});

test("token failure modes return false with zero send calls", async () => {
  const cases = {
    "400": () => Response.json({ error: "invalid_grant" }, { status: 400 }),
    "500": () => new Response("", { status: 500 }),
    "redirect": () => new Response(null, { status: 302, headers: { location: "https://example.invalid/" } }),
    "malformed JSON": () => new Response("{not json", { status: 200 }),
    "JSON array": () => Response.json([ACCESS_TOKEN]),
    "missing access_token": tokenOk({ access_token: undefined }),
    "empty access_token": tokenOk({ access_token: "" }),
    "access_token with spaces": tokenOk({ access_token: "ya29 bad\r\nX: y" }),
    "missing token_type": tokenOk({ token_type: undefined }),
    "wrong token_type": tokenOk({ token_type: "MAC" }),
    "missing expires_in": tokenOk({ expires_in: undefined }),
    "zero expires_in": tokenOk({ expires_in: 0 }),
    "negative expires_in": tokenOk({ expires_in: -5 }),
    "fractional expires_in": tokenOk({ expires_in: 3599.5 }),
    "string expires_in": tokenOk({ expires_in: "3599" }),
    "wrong scope": tokenOk({ scope: "https://www.googleapis.com/auth/gmail.readonly" }),
    "extra scope": tokenOk({ scope: `${SCOPE} https://www.googleapis.com/auth/gmail.readonly` }),
    "empty scope": tokenOk({ scope: "" }),
    "timeout": () => { throw new DOMException("timed out", "TimeoutError"); },
  };
  for (const [name, token] of Object.entries(cases)) {
    email.resetGmailTokenCacheForTests();
    const { result, fake, logs } = await sendGmail({ fake: google({ token }) });
    assert.equal(result, false, name);
    assert.equal(fake.tokenCalls().length, 1, name);
    assert.equal(fake.sendCalls().length, 0, name);
    assert.deepEqual(logs, ["booking_email_failed"], name);
  }
  const absentScope = await sendGmail({ fake: google({ token: tokenOk({ scope: undefined }) }) });
  assert.equal(absentScope.result, true, "absent scope is accepted");
});

test("header injection and unsafe addresses are rejected with zero network calls", async () => {
  const badRecipients = [
    "victim@example.invalid\r\nBcc: other@example.invalid",
    "victim@example.invalid\nBcc: other@example.invalid",
    "victim@example.invalid\r",
    "victim@example.invalid\0",
    "a@example.invalid,b@example.invalid",
    "a@example.invalid;b@example.invalid",
    "Name <a@example.invalid>",
    "<a@example.invalid>",
    "a b@example.invalid",
    " a@example.invalid",
    "no-at-sign.example.invalid",
    "a@b@example.invalid",
    "a@localhost",
    ".a@example.invalid",
    "a..b@example.invalid",
    "مستخدم@example.invalid",
    "",
  ];
  for (const to of badRecipients) {
    const { result, fake } = await sendGmail({ to });
    assert.equal(result, false, JSON.stringify(to));
    assert.equal(fake.calls.length, 0, JSON.stringify(to));
  }
  for (const subject of ["Hello\r\nBcc: x@example.invalid", "Hello\nX: y", "Hello\r"]) {
    const { result, fake } = await sendGmail({ subject });
    assert.equal(result, false, JSON.stringify(subject));
    assert.equal(fake.calls.length, 0, JSON.stringify(subject));
  }
  for (const sender of ["Travel <sender@example.invalid>", "sender@example.invalid\r\nBcc: x@example.invalid", "a@example.invalid,b@example.invalid", "sender@example.invalid;", "not-an-address"]) {
    const env = { ...resendEnv, ...gmailEnv, GMAIL_SENDER_EMAIL: sender };
    const { result, fake } = await sendGmail({ env });
    assert.equal(result, false, JSON.stringify(sender));
    assert.equal(fake.calls.length, 0, JSON.stringify(sender));
    assert.equal(email.isEmailConfigured(env), false, JSON.stringify(sender));
  }
  const plusTag = await sendGmail({ to: "o'brien+trip@sub.example.invalid" });
  assert.equal(plusTag.result, true, "ordinary single addresses still work");
});

test("logs carry only the generic failure code, never secrets, addresses, subjects, bodies or responses", async () => {
  const secrets = [...Object.values(gmailVars), recipient, ACCESS_TOKEN, "SECRET-SUBJECT", "SECRET-BODY", "invalid_grant", "leaky-response", "boom-message"];
  const runs = [
    await sendGmail({ subject: "SECRET-SUBJECT", body: "SECRET-BODY", fake: google({ token: () => Response.json({ error: "invalid_grant", error_description: "leaky-response" }, { status: 400 }) }) }),
    await sendGmail({ subject: "SECRET-SUBJECT", body: "SECRET-BODY", fake: google({ send: () => Response.json({ error: "leaky-response" }, { status: 500 }) }) }),
    await sendGmail({ subject: "SECRET-SUBJECT", body: "SECRET-BODY", fake: google({ send: () => { throw new Error("boom-message " + ACCESS_TOKEN); } }) }),
    await sendGmail({ subject: "SECRET-SUBJECT", body: "SECRET-BODY", fake: google({ send: () => Response.json({ error: "leaky-response" }, { status: 401 }) }) }),
    await sendGmail({ subject: "SECRET-SUBJECT", body: "SECRET-BODY" }),
  ];
  const logs = runs.flatMap((run) => run.logs);
  assert.deepEqual(logs, ["booking_email_failed", "booking_email_failed", "booking_email_failed", "booking_email_failed"]);
  for (const line of logs) for (const secret of secrets) assert.ok(!line.includes(secret), "log leaked a sensitive value");
});
