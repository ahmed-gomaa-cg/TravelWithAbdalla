import test from "node:test";
import assert from "node:assert/strict";
import { resolveUiCopy, uiCopyKeys } from "../lib/content/ui-copy.ts";
import { resolveSettings, getSettingDefinition, validateSettingValue } from "../lib/content/settings.ts";
import { validateMessageTemplate } from "../lib/content/templates.ts";
import { readJson, read } from "./helpers.mjs";
import { seedTables, trips, trip_itinerary_items, navigation_items, content_pages } from "../supabase/seed/demo-data.mjs";

const en = readJson("messages/en.json");

test("routine UI copy uses registered bilingual records and preserves dictionary defaults", () => {
  for (const [key, [namespace, field]] of Object.entries(uiCopyKeys)) {
    const def = getSettingDefinition(key);
    assert.equal(def?.type, "localized_text", key);
    assert.equal(def?.public, true, key);
    assert.equal(typeof en[namespace][field], "string", key);
  }
  const original = structuredClone(en);
  const resolved = resolveUiCopy(en, [
    { key: "ui_copy.common.back_home", value_ar: "الرئيسية", value_en: "Home" },
    { key: "ui_copy.not_found.title", value_ar: "غير موجود", value_en: null },
    { key: "ui_copy.error.retry", value_ar: null, value_en: null },
    { key: "ui_copy.landing.title", value_en: "Cannot override foundation status" },
  ], "en");
  assert.equal(resolved.messages.Common.backHome, "Home");
  assert.equal(resolved.messages.NotFound.title, "غير موجود");
  assert.equal(resolved.messages.Error.retry, en.Error.retry);
  assert.equal(resolved.messages.Landing.title, en.Landing.title);
  assert.deepEqual(resolved.translationMissingKeys, ["ui_copy.not_found.title"]);
  assert.deepEqual(en, original, "the cached dictionary is not mutated");
  assert.equal(getSettingDefinition("ui_copy.site.track_booking")?.label.en, "Track your booking");
});

test("UI overrides reject HTML/ICU syntax and unknown keys rather than executing owner input", () => {
  for (const value of ["<script>alert(1)</script>", "{amount}", "x".repeat(501)]) {
    const result = resolveUiCopy(en, [{ key: "ui_copy.error.retry", value_en: value }], "en");
    assert.equal(result.messages.Error.retry, en.Error.retry);
    assert.deepEqual(result.invalidKeys, ["ui_copy.error.retry"]);
    assert.equal(validateSettingValue("ui_copy.error.retry", { ar: null, en: value }).ok, false);
  }
  assert.deepEqual(resolveUiCopy(en, [{ key: "constructor", value_en: "x" }], "en").messages, en);
});

test("null numbers/booleans report default source while null optional text explicitly clears", () => {
  const result = resolveSettings([
    { key: "booking.deposit_percent", value_number: null },
    { key: "features.show_blog", value_boolean: null },
    { key: "branding.site_name", value_ar: null, value_en: null },
    { key: "branding.logo_icon", value_media_id: "not-a-uuid" },
  ]);
  assert.equal(result.values["booking.deposit_percent"], 25);
  assert.equal(result.source["booking.deposit_percent"], "default");
  assert.equal(result.source["features.show_blog"], "default");
  assert.deepEqual(result.values["branding.site_name"], { ar: null, en: null });
  assert.equal(result.source["branding.site_name"], "database");
  assert.equal(result.source["branding.logo_icon"], "default");
});

test("template capabilities are fixed by key, not owner-editable placeholder metadata", () => {
  assert.equal(validateMessageTemplate("whatsapp.booking_request", "{service_secret}").ok, false);
  assert.equal(validateMessageTemplate("unknown.template", "text").ok, false);
  assert.equal(validateMessageTemplate("constructor", "text").ok, false);
});

test("all seeded cascade children are explicitly demo and reset has non-demo dependency guards", () => {
  for (const table of ["trip_images", "trip_itinerary_items", "trip_pickups", "trip_departures", "trip_extras", "content_sections", "content_items"]) {
    assert.ok(seedTables.find((t) => t.table === table).rows.every((row) => row.is_demo === true), table);
  }
  // Static evidence only; actual rollback/cascade behavior still needs PostgreSQL.
  const reset = read("supabase/demo-reset.sql");
  assert.match(reset, /in share row exclusive mode/);
  for (const table of ["trip_images", "trip_itinerary_items", "trip_pickups", "trip_departures", "trip_extras", "offers", "content_sections", "content_items", "navigation_items", "blog_posts", "faqs"]) {
    assert.ok(reset.includes(`from public.${table} c`), table);
  }
  assert.match(reset, /not c\.is_demo/);
});

test("three-night package checks in on day one and checks out after three nights", () => {
  const trip = trips.find((t) => t.slug === "hurghada-3-nights-stay-package");
  const itinerary = trip_itinerary_items.filter((i) => i.trip_id === trip.id);
  assert.equal(itinerary.find((i) => i.title_en === "Arrival and check-in").day_number, 1);
  assert.equal(itinerary.find((i) => i.title_en === "Check-out and return").day_number, 4);
});

test("draft policy links start hidden until the owner publishes reviewed policies", () => {
  assert.ok(content_pages.filter((p) => p.page_key.startsWith("policy-")).every((p) => !p.is_published));
  assert.ok(navigation_items.filter((n) => n.placement === "footer_policies").every((n) => !n.is_visible));
});
