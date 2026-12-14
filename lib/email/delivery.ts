import "server-only";

export type EmailDeliveryEnvironment = Record<string, string | undefined>;
export type EmailDeliveryDependencies = {
  env?: EmailDeliveryEnvironment;
  fetchImpl?: typeof fetch;
  failureLog?: string;
  /** Injectable clock (milliseconds since epoch); used for the Gmail token cache and the Date header. */
  now?: () => number;
};

type EmailProvider = "resend" | "gmail";
type GmailConfig = { clientId: string; clientSecret: string; refreshToken: string; sender: string };
type CachedGmailToken = { accessToken: string; expiresAt: number };

const GMAIL_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const GMAIL_TIMEOUT_MS = 10_000;
const GMAIL_TOKEN_EXPIRY_MARGIN_MS = 60_000;
const GMAIL_MAX_RESPONSE_CHARS = 64 * 1024;
const SUBJECT_ENCODED_WORD_BYTES = 42;
const BASE64_LINE_LENGTH = 76;

// Module-scope cache: key = client id + SHA-256 of the refresh token (never the raw token).
const gmailTokenCache = new Map<string, CachedGmailToken>();

/** Test-only: drop every cached Gmail access token. */
export function resetGmailTokenCacheForTests() {
  gmailTokenCache.clear();
}

export function escapeEmailHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

function emailHtml(body: string) {
  return `<p>${escapeEmailHtml(body).replaceAll("\n", "<br>")}</p>`;
}

const ADDRESS_FORBIDDEN = /[\r\n\0,;<>]/;
const ADDRESS_PATTERN = /^[A-Za-z0-9_%+'-]+(?:\.[A-Za-z0-9_%+'-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;

function isSafeSingleAddress(value: string) {
  if (!value || value.length > 254 || ADDRESS_FORBIDDEN.test(value)) return false;
  if (!ADDRESS_PATTERN.test(value)) return false;
  return value.indexOf("@") <= 64;
}

function selectEmailProvider(env: EmailDeliveryEnvironment): EmailProvider | null {
  const requested = env.EMAIL_PROVIDER?.trim();
  if (!requested) return env.RESEND_API_KEY?.trim() && env.EMAIL_FROM?.trim() ? "resend" : null;
  if (requested === "resend" || requested === "gmail") return requested;
  return null;
}

function readGmailConfig(env: EmailDeliveryEnvironment): GmailConfig | null {
  const clientId = env.GMAIL_CLIENT_ID?.trim();
  const clientSecret = env.GMAIL_CLIENT_SECRET?.trim();
  const refreshToken = env.GMAIL_REFRESH_TOKEN?.trim();
  const sender = env.GMAIL_SENDER_EMAIL?.trim();
  if (!clientId || !clientSecret || !refreshToken || !sender || !isSafeSingleAddress(sender)) return null;
  return { clientId, clientSecret, refreshToken, sender };
}

/** Provider-neutral check: true only when the selected provider has everything it needs. */
export function isEmailConfigured(env: EmailDeliveryEnvironment) {
  const provider = selectEmailProvider(env);
  if (provider === "resend") return Boolean(env.RESEND_API_KEY?.trim() && env.EMAIL_FROM?.trim());
  if (provider === "gmail") return readGmailConfig(env) !== null;
  return false;
}

export async function deliverEmail(
  to: string,
  subject: string,
  body: string,
  dependencies: EmailDeliveryDependencies = {},
) {
  const env = dependencies.env ?? process.env;
  const provider = selectEmailProvider(env);
  if (provider === "gmail") return deliverWithGmail(to, subject, body, env, dependencies);
  if (provider !== "resend") return false;
  const key = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  if (!key || !from) return false;
  try {
    const response = await (dependencies.fetchImpl ?? fetch)("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to,
        subject,
        html: emailHtml(body),
      }),
      cache: "no-store",
    });
    if (!response.ok) {
      console.warn(dependencies.failureLog ?? "booking_email_failed");
      return false;
    }
    return true;
  } catch {
    console.warn(dependencies.failureLog ?? "booking_email_failed");
    return false;
  }
}

async function deliverWithGmail(
  to: string,
  subject: string,
  body: string,
  env: EmailDeliveryEnvironment,
  dependencies: EmailDeliveryDependencies,
) {
  const config = readGmailConfig(env);
  if (!config) return false;
  const failureLog = dependencies.failureLog ?? "booking_email_failed";
  if (!isSafeSingleAddress(to) || /[\r\n\0]/.test(subject)) {
    console.warn(failureLog);
    return false;
  }
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const now = dependencies.now ?? Date.now;
  try {
    const raw = base64UrlEncode(new TextEncoder().encode(buildGmailMessage(config.sender, to, subject, body, now())));
    const cacheKey = await gmailCacheKey(config);
    const accessToken = await gmailAccessToken(config, cacheKey, fetchImpl, now);
    if (!accessToken) {
      console.warn(failureLog);
      return false;
    }
    const response = await fetchImpl(GMAIL_SEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw }),
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(GMAIL_TIMEOUT_MS),
    });
    if (response.status === 401 && gmailTokenCache.get(cacheKey)?.accessToken === accessToken) gmailTokenCache.delete(cacheKey);
    const result = response.status === 200 ? await readJsonObject(response) : null;
    if (!result || typeof result.id !== "string" || !result.id) {
      console.warn(failureLog);
      return false;
    }
    return true;
  } catch {
    console.warn(failureLog);
    return false;
  }
}

async function gmailCacheKey(config: GmailConfig) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(config.refreshToken));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${config.clientId}\n${hash}`;
}

async function gmailAccessToken(config: GmailConfig, cacheKey: string, fetchImpl: typeof fetch, now: () => number) {
  const cached = gmailTokenCache.get(cacheKey);
  if (cached && now() < cached.expiresAt - GMAIL_TOKEN_EXPIRY_MARGIN_MS) return cached.accessToken;
  if (cached) gmailTokenCache.delete(cacheKey);

  const response = await fetchImpl(GMAIL_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: "refresh_token",
    }).toString(),
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(GMAIL_TIMEOUT_MS),
  });
  if (response.status !== 200) return null;
  const token = await readJsonObject(response);
  if (!token) return null;
  const { access_token: accessToken, token_type: tokenType, expires_in: expiresIn, scope } = token;
  if (typeof accessToken !== "string" || !/^[\x21-\x7e]+$/.test(accessToken)) return null;
  if (tokenType !== "Bearer") return null;
  if (typeof expiresIn !== "number" || !Number.isSafeInteger(expiresIn) || expiresIn <= 0) return null;
  if (scope !== undefined && scope !== GMAIL_SEND_SCOPE) return null;
  const expiresAt = now() + expiresIn * 1000;
  if (now() < expiresAt - GMAIL_TOKEN_EXPIRY_MARGIN_MS) gmailTokenCache.set(cacheKey, { accessToken, expiresAt });
  return accessToken;
}

async function readJsonObject(response: Response): Promise<Record<string, unknown> | null> {
  const text = await response.text();
  if (text.length > GMAIL_MAX_RESPONSE_CHARS) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function buildGmailMessage(from: string, to: string, subject: string, body: string, timestamp: number) {
  const domain = from.slice(from.lastIndexOf("@") + 1);
  const headers = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${encodeMimeSubject(subject)}`,
    `Date: ${new Date(timestamp).toUTCString().replace(/GMT$/, "+0000")}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
  ];
  const encodedBody = base64Encode(new TextEncoder().encode(emailHtml(body)));
  const bodyLines = encodedBody.match(new RegExp(`.{1,${BASE64_LINE_LENGTH}}`, "g")) ?? [];
  return `${headers.join("\r\n")}\r\n\r\n${bodyLines.join("\r\n")}\r\n`;
}

/** RFC 2047 B-encoding split on whole UTF-8 characters so each folded line stays within 78 characters. */
function encodeMimeSubject(subject: string) {
  if (!subject) return "";
  const encoder = new TextEncoder();
  const chunks: number[][] = [];
  let chunk: number[] = [];
  for (const character of subject) {
    const bytes = encoder.encode(character);
    if (chunk.length && chunk.length + bytes.length > SUBJECT_ENCODED_WORD_BYTES) {
      chunks.push(chunk);
      chunk = [];
    }
    chunk.push(...bytes);
  }
  chunks.push(chunk);
  return chunks.map((bytes) => `=?UTF-8?B?${base64Encode(Uint8Array.from(bytes))}?=`).join("\r\n ");
}

function base64Encode(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

function base64UrlEncode(bytes: Uint8Array) {
  return base64Encode(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
