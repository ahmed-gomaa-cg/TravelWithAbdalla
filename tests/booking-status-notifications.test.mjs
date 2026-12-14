import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, resolve } from "node:path";
import ts from "typescript";
import { message_templates } from "../supabase/seed/demo-data.mjs";

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, "..");
function loader(overrides = {}) {
  const cache = new Map();
  return function load(path) {
    const filename = resolve(root, path);
    if (cache.has(filename)) return cache.get(filename);
    const out = { exports: {} };
    cache.set(filename, out.exports);
    const code = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    const local = (name) => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (name === "server-only") return {};
      if (name.startsWith(".")) {
        const target = resolve(dirname(filename), name);
        return extname(target) === ".json" ? JSON.parse(readFileSync(target, "utf8")) : load(extname(target) ? target : `${target}.ts`);
      }
      return require(name);
    };
    new Function("require", "module", "exports", code)(local, out, out.exports);
    cache.set(filename, out.exports);
    return out.exports;
  };
}

const statusEmail = loader()("lib/admin/bookings/status-email.ts");
const configuredEnv = { RESEND_API_KEY: "re_test_only", EMAIL_FROM: "Travel <noreply@example.invalid>", NEXT_PUBLIC_SITE_URL: "https://travel.example.invalid" };

function notificationHarness({ locale = "en", email = "customer@example.invalid", templateMode = "active" } = {}) {
  const fetches = [];
  const templateLookups = [];
  const booking = {
    customer_name: "Mona <script>&",
    customer_email: email,
    locale,
    ref_code: "TWA-ABC234",
    deposit_amount: 460,
    trip_id: "trip-1",
    pickup_id: "pickup-1",
    trips: { title_ar: "رحلة دافئة", title_en: "Warm <Sea> trip" },
    trip_departures: { departure_date: "2026-11-15" },
    pickup_points: { name_ar: "نقطة التحرك", name_en: "Central & meeting point" },
  };
  const settings = [
    { key: "booking.seat_hold_hours", value_number: 24, value_text: null, value_ar: null, value_en: null },
    { key: "payment.instapay_handle", value_number: null, value_text: "demo@instapay", value_ar: null, value_en: null },
    { key: "payment.wallet_number", value_number: null, value_text: null, value_ar: null, value_en: null },
    { key: "payment.account_holder_name", value_number: null, value_text: "Travel & Team", value_ar: null, value_en: null },
    { key: "payment.instructions", value_number: null, value_text: null, value_ar: "تعليمات دفع", value_en: "Use the stated reference" },
  ];
  const resultFor = (table, filters) => {
    if (table === "bookings") return { data: booking, error: null };
    if (table === "message_templates") {
      templateLookups.push(filters.key);
      if (templateMode === "inactive") return { data: null, error: null };
      const row = message_templates.find((item) => item.key === filters.key);
      return { data: templateMode === "invalid" ? { ...row, body_ar: "{not_allowed}", body_en: "{not_allowed}" } : row, error: null };
    }
    if (table === "site_settings") return { data: settings, error: null };
    if (table === "trip_pickups") return { data: { departure_time: "06:30:00" }, error: null };
    throw new Error(`unexpected table ${table}`);
  };
  const db = {
    from(table) {
      const filters = {};
      const query = {
        select() { return query; },
        eq(column, value) { filters[column] = value; return query; },
        in(column, value) { filters[column] = value; return query; },
        maybeSingle: async () => resultFor(table, filters),
        then(resolve, reject) { return Promise.resolve(resultFor(table, filters)).then(resolve, reject); },
      };
      return query;
    },
  };
  const fetchImpl = async (url, options) => {
    fetches.push({ url, options, payload: JSON.parse(options.body) });
    return { ok: true };
  };
  return { db, fetches, templateLookups, fetchImpl };
}

for (const status of ["awaiting_payment", "confirmed", "cancelled"]) {
  for (const locale of ["ar", "en"]) {
    test(`${status} sends one escaped ${locale} customer email from its own template`, async () => {
      const harness = notificationHarness({ locale });
      await statusEmail.sendBookingStatusEmail(harness.db, "booking-1", status, { env: configuredEnv, fetchImpl: harness.fetchImpl });
      assert.deepEqual(harness.templateLookups, [statusEmail.statusEmailTemplateKeys[status]]);
      assert.equal(harness.fetches.length, 1);
      const { payload } = harness.fetches[0];
      assert.equal(payload.to, "customer@example.invalid");
      assert.match(payload.subject, /TWA-ABC234/);
      assert.match(payload.html, /Mona &lt;script&gt;&amp;/);
      assert.doesNotMatch(payload.html, /Mona <script>/);
      assert.match(payload.html, locale === "en" ? /Hello/ : /أهلاً/);
      if (status === "confirmed") assert.match(payload.html, locale === "en" ? /6:30 AM/ : /6:30 صباحًا/);
      assert.match(payload.html, new RegExp(`https://travel\\.example\\.invalid${locale === "en" ? "/en" : ""}/booking/TWA-ABC234`));
    });
  }
}

test("status emails skip missing recipient, Resend configuration, inactive and invalid templates", async () => {
  const noRecipient = notificationHarness({ email: null });
  await statusEmail.sendBookingStatusEmail(noRecipient.db, "booking-1", "confirmed", { env: configuredEnv, fetchImpl: noRecipient.fetchImpl });
  assert.equal(noRecipient.fetches.length, 0);

  const noConfig = notificationHarness();
  await statusEmail.sendBookingStatusEmail(noConfig.db, "booking-1", "confirmed", { env: { RESEND_API_KEY: "", EMAIL_FROM: "", NEXT_PUBLIC_SITE_URL: "https://travel.example.invalid" }, fetchImpl: noConfig.fetchImpl });
  assert.equal(noConfig.fetches.length, 0);
  assert.equal(noConfig.templateLookups.length, 0, "missing delivery config skips database work");

  for (const templateMode of ["inactive", "invalid"]) {
    const harness = notificationHarness({ templateMode });
    await statusEmail.sendBookingStatusEmail(harness.db, "booking-1", "cancelled", { env: configuredEnv, fetchImpl: harness.fetchImpl });
    assert.equal(harness.fetches.length, 0, templateMode);
  }
});

test("status email gate is provider-neutral: Gmail-only configuration sends, misconfigured Gmail skips", async () => {
  const gmailVars = {
    GMAIL_CLIENT_ID: "fictional-client.apps.googleusercontent.com",
    GMAIL_CLIENT_SECRET: "fictional-secret",
    GMAIL_REFRESH_TOKEN: "1//fictional-refresh",
    GMAIL_SENDER_EMAIL: "sender@example.invalid",
  };
  const urls = [];
  const gmailFetch = async (url) => {
    urls.push(url);
    if (url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "ya29.fictional", token_type: "Bearer", expires_in: 3599 });
    if (url === "https://gmail.googleapis.com/gmail/v1/users/me/messages/send") return Response.json({ id: "fictional-id" });
    throw new Error("unexpected URL");
  };
  const gmail = notificationHarness();
  await statusEmail.sendBookingStatusEmail(gmail.db, "booking-1", "confirmed", { env: { EMAIL_PROVIDER: "gmail", ...gmailVars, NEXT_PUBLIC_SITE_URL: "https://travel.example.invalid" }, fetchImpl: gmailFetch });
  assert.deepEqual(gmail.templateLookups, [statusEmail.statusEmailTemplateKeys.confirmed]);
  assert.deepEqual(urls, ["https://oauth2.googleapis.com/token", "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"]);

  for (const env of [
    { ...configuredEnv, EMAIL_PROVIDER: "gmail" },
    { ...configuredEnv, ...gmailVars, EMAIL_PROVIDER: "gmail", GMAIL_REFRESH_TOKEN: " " },
    { ...configuredEnv, ...gmailVars, EMAIL_PROVIDER: "unknown" },
    { ...gmailVars, NEXT_PUBLIC_SITE_URL: "https://travel.example.invalid" },
  ]) {
    const skipped = notificationHarness();
    await statusEmail.sendBookingStatusEmail(skipped.db, "booking-1", "confirmed", { env, fetchImpl: skipped.fetchImpl });
    assert.equal(skipped.fetches.length, 0);
    assert.equal(skipped.templateLookups.length, 0, "unconfigured provider skips database work");
  }
});

test("non-notifying statuses skip delivery and Resend failures are swallowed without leaking details", async () => {
  const pending = notificationHarness();
  await statusEmail.sendBookingStatusEmail(pending.db, "booking-1", "pending", { env: configuredEnv, fetchImpl: pending.fetchImpl });
  assert.equal(pending.fetches.length, 0);
  assert.equal(pending.templateLookups.length, 0);

  const failed = notificationHarness();
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (value) => warnings.push(value);
  try {
    await assert.doesNotReject(() => statusEmail.sendBookingStatusEmail(failed.db, "booking-1", "confirmed", { env: configuredEnv, fetchImpl: async () => ({ ok: false }) }));
  } finally {
    console.warn = originalWarn;
  }
  assert.deepEqual(warnings, ["booking_status_email_failed"]);
});

test("tracking links are absolute, locale-aware and reject invalid site configuration", () => {
  assert.equal(statusEmail.bookingTrackingUrl("https://example.invalid/", "ar", "TWA-ABC234"), "https://example.invalid/booking/TWA-ABC234");
  assert.equal(statusEmail.bookingTrackingUrl("https://example.invalid/base", "en", "TWA-ABC234"), "https://example.invalid/base/en/booking/TWA-ABC234");
  assert.equal(statusEmail.bookingTrackingUrl("not-a-url", "en", "TWA-ABC234"), null);
});
