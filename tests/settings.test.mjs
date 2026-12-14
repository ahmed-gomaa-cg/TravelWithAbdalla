import test from "node:test";
import assert from "node:assert/strict";
import {
  effectiveDepositPercent,
  getBooleanSetting,
  getLocalizedSetting,
  getNumberSetting,
  getSettingDefinition,
  resolveSettings,
  settingDefinitions,
  settingKeys,
  toWhatsAppDigits,
  validateSettingValue,
  validatorFor,
} from "../lib/content/settings.ts";
import { findPlaceholders, renderTemplate, templateBodyFor, templatePlaceholders, validateMessageTemplate, validateTemplateBody } from "../lib/content/templates.ts";
import { bookingTrackingHref, buildNavigation, findBookingTrackingLink, navigationHref, needsBookingTrackingFallback } from "../lib/content/navigation.ts";
import { localizedUrl } from "../lib/public/catalog.ts";
import { localizeSection, splitParagraphs } from "../lib/content/pages.ts";
import { message_templates, site_settings } from "../supabase/seed/demo-data.mjs";

test("registry keys are unique, dotted, and every definition has bilingual labels", () => {
  assert.equal(new Set(settingKeys).size, settingKeys.length);
  for (const definition of settingDefinitions) {
    assert.match(definition.key, /^[a-z0-9_]+(\.[a-z0-9_]+)+$/);
    assert.ok(definition.label.ar && definition.label.en, `${definition.key} label`);
    assert.ok(definition.help.ar && definition.help.en, `${definition.key} help`);
  }
});

test("every default value passes its own validator (or is an explicit empty)", () => {
  for (const definition of settingDefinitions) {
    if (definition.type === "media") continue;
    const result = validatorFor(definition).safeParse(definition.defaultValue);
    assert.ok(result.success, `${definition.key}: ${result.success ? "" : result.error.message}`);
  }
});

test("the owner-required settings exist with sane editable defaults", () => {
  const settings = resolveSettings([]);
  assert.equal(getNumberSetting(settings, "booking.deposit_percent"), 25);
  assert.equal(getNumberSetting(settings, "booking.seat_hold_hours"), 24);
  assert.equal(getNumberSetting(settings, "booking.low_seats_threshold"), 5);
  for (const key of [
    "contact.whatsapp_number", "contact.phone", "contact.email", "social.facebook_url", "social.instagram_url",
    "announcement.enabled", "announcement.text", "branding.site_name", "branding.logo_icon",
    "features.show_reviews", "features.show_blog", "features.show_offers", "features.show_whatsapp_button",
    "payment.instapay_handle", "notifications.admin_email", "system.demo_data",
  ]) {
    assert.ok(getSettingDefinition(key), `missing setting definition ${key}`);
  }
  assert.equal(settings.values["contact.whatsapp_number"], null, "contacts are empty until the owner fills them in");
  assert.equal(getBooleanSetting(settings, "announcement.enabled"), false);
  assert.ok(Object.values(settings.source).every((source) => source === "default"));
});

test("database rows override defaults and are reported as such", () => {
  const settings = resolveSettings([
    { key: "booking.deposit_percent", value_number: "30" },
    { key: "contact.phone", value_text: "+20 100 000 0000" },
    { key: "announcement.enabled", value_boolean: true },
    { key: "announcement.text", value_ar: "خصم", value_en: null },
  ]);
  assert.equal(getNumberSetting(settings, "booking.deposit_percent"), 30);
  assert.equal(settings.values["contact.phone"], "+20 100 000 0000");
  assert.equal(getBooleanSetting(settings, "announcement.enabled"), true);
  assert.equal(settings.source["booking.deposit_percent"], "database");
  assert.equal(settings.source["booking.seat_hold_hours"], "default");
});

test("a hand-edited invalid row falls back to the default instead of breaking pages", () => {
  const settings = resolveSettings([
    { key: "booking.deposit_percent", value_number: 250 },
    { key: "booking.seat_hold_hours", value_number: 0.5 },
    { key: "contact.email", value_text: "not-an-email" },
    { key: "unknown.key", value_text: "ignored" },
  ]);
  assert.equal(getNumberSetting(settings, "booking.deposit_percent"), 25);
  assert.equal(getNumberSetting(settings, "booking.seat_hold_hours"), 24);
  assert.equal(settings.values["contact.email"], null);
  assert.equal(settings.source["booking.deposit_percent"], "default");
  assert.ok(!("unknown.key" in settings.values));
});

test("admin-form validation accepts good input and rejects bad input", () => {
  assert.equal(validateSettingValue("booking.deposit_percent", 25).ok, true);
  assert.equal(validateSettingValue("booking.deposit_percent", 101).ok, false);
  assert.equal(validateSettingValue("booking.deposit_percent", -1).ok, false);
  assert.equal(validateSettingValue("booking.seat_hold_hours", 12.5).ok, false);
  assert.equal(validateSettingValue("contact.email", "info@example.com").ok, true);
  assert.equal(validateSettingValue("contact.email", "nope").ok, false);
  assert.equal(validateSettingValue("social.facebook_url", "https://facebook.com/page").ok, true);
  assert.equal(validateSettingValue("social.facebook_url", "javascript:alert(1)").ok, false);
  assert.equal(validateSettingValue("social.facebook_url", "http://insecure.example").ok, false);
  assert.equal(validateSettingValue("contact.whatsapp_number", "201000000000").ok, true);
  assert.equal(validateSettingValue("contact.whatsapp_number", "call me").ok, false);
  assert.equal(validateSettingValue("announcement.text", { ar: "نص", en: null }).ok, true);
  assert.equal(validateSettingValue("announcement.enabled", "yes").ok, false);
  assert.equal(validateSettingValue("no.such_key", 1).ok, false);
});

test("per-trip deposit overrides the site default", () => {
  const settings = resolveSettings([{ key: "booking.deposit_percent", value_number: 30 }]);
  assert.equal(effectiveDepositPercent(settings, null), 30);
  assert.equal(effectiveDepositPercent(settings, 50), 50);
  assert.equal(effectiveDepositPercent(settings, 0), 0);
});

test("localized settings fall back to Arabic with metadata", () => {
  const settings = resolveSettings([{ key: "announcement.text", value_ar: "عرض خاص", value_en: null }]);
  assert.deepEqual(getLocalizedSetting(settings, "announcement.text", "en"), { value: "عرض خاص", locale: "ar", translationMissing: true });
  assert.deepEqual(getLocalizedSetting(settings, "announcement.text", "ar"), { value: "عرض خاص", locale: "ar", translationMissing: false });
});

test("WhatsApp numbers become digits-only wa.me values", () => {
  assert.equal(toWhatsAppDigits("+20 100 000 0000"), "201000000000");
  assert.equal(toWhatsAppDigits(null), null);
  assert.equal(toWhatsAppDigits("12"), null);
});

test("seeded settings rows match the registry exactly and fill only their own value column", () => {
  assert.deepEqual(site_settings.map((row) => row.key), settingKeys);
  for (const row of site_settings) {
    const filled = ["value_text", "value_ar", "value_en", "value_number", "value_boolean", "value_media_id"].filter((c) => row[c] !== null);
    const allowed = { text: ["value_text"], localized_text: ["value_ar", "value_en"], number: ["value_number"], boolean: ["value_boolean"], media: ["value_media_id"] }[row.value_type];
    for (const column of filled) assert.ok(allowed.includes(column), `${row.key} filled ${column}`);
  }
  const seeded = resolveSettings(site_settings);
  assert.equal(getNumberSetting(seeded, "booking.deposit_percent"), 25);
  assert.equal(getNumberSetting(seeded, "booking.seat_hold_hours"), 24);
});

// --- message templates -------------------------------------------------------------------------

test("template placeholders are validated against the allowed list", () => {
  assert.deepEqual(findPlaceholders("Hi {name}, {name} {trip_name}"), ["name", "trip_name"]);
  assert.deepEqual(validateTemplateBody("Hi {name}", ["name"]), { ok: true });
  assert.deepEqual(validateTemplateBody("Hi {nope}", ["name"]), { ok: false, unknown: ["nope"], unbalanced: false });
  assert.deepEqual(validateTemplateBody("Hi {name", ["name"]), { ok: false, unknown: [], unbalanced: true });
});

test("template rendering requires supplied values instead of silently omitting booking details", () => {
  assert.equal(renderTemplate("Total: {total}.", { total: 100 }), "Total: 100.");
  assert.throws(() => renderTemplate("{total} {missing}", { total: 100 }), /missing template value: missing/);
  assert.throws(() => renderTemplate("{a}-{b}", { a: "x", b: null }), /missing template value: b/);
  assert.throws(() => renderTemplate("{constructor}", {}), /missing template value/);
});

test("every seeded template only uses placeholders it declares, in both languages", () => {
  for (const template of message_templates) {
    assert.deepEqual(template.placeholders, templatePlaceholders[template.key], `${template.key} sender contract`);
    assert.deepEqual(validateMessageTemplate(template.key, template.body_ar), { ok: true }, `${template.key} ar`);
    assert.deepEqual(validateMessageTemplate(template.key, template.body_en), { ok: true }, `${template.key} en`);
    assert.deepEqual(new Set(findPlaceholders(template.body_ar)), new Set(findPlaceholders(template.body_en)), `${template.key} placeholder parity`);
  }
});

test("templateBodyFor falls back to Arabic", () => {
  const template = { key: "k.a", channel: "whatsapp", body_ar: "عربي", body_en: null, placeholders: [] };
  assert.deepEqual(templateBodyFor(template, "en"), { value: "عربي", locale: "ar", translationMissing: true });
});

// --- navigation and page content ---------------------------------------------------------------

const navRows = [
  { id: "b", placement: "header", parent_id: null, label_ar: "ب", label_en: "B", href: "/b", sort_order: 20, is_visible: true, open_in_new_tab: false },
  { id: "a", placement: "header", parent_id: null, label_ar: "أ", label_en: null, href: "/a", sort_order: 10, is_visible: true, open_in_new_tab: false },
  { id: "hidden", placement: "header", parent_id: null, label_ar: "x", label_en: "x", href: "/x", sort_order: 5, is_visible: false, open_in_new_tab: false },
  { id: "child", placement: "header", parent_id: "a", label_ar: "ابن", label_en: "Child", href: "/a/c", sort_order: 1, is_visible: true, open_in_new_tab: false },
  { id: "f", placement: "footer_links", parent_id: null, label_ar: "ف", label_en: "F", href: "/f", sort_order: 1, is_visible: true, open_in_new_tab: false },
];

test("navigation honours order, visibility, placement, nesting and language fallback", () => {
  const header = buildNavigation(navRows, "header", "en");
  assert.deepEqual(header.map((item) => item.id), ["a", "b"]);
  assert.equal(header[0].label, "أ");
  assert.equal(header[0].translationMissing, true);
  assert.equal(header[1].translationMissing, false);
  assert.deepEqual(header[0].children.map((item) => item.label), ["Child"]);
  assert.deepEqual(buildNavigation(navRows, "footer_links", "ar").map((item) => item.id), ["f"]);
});

test("booking tracking fallback is the only system link added when navigation is missing", () => {
  assert.equal(needsBookingTrackingFallback(buildNavigation([], "header", "ar")), true);
  assert.equal(needsBookingTrackingFallback(buildNavigation(navRows, "header", "en")), true);
  assert.equal(localizedUrl(navigationHref("/booking"), "ar"), "/booking");
  assert.equal(localizedUrl(navigationHref("/booking"), "en"), "/en/booking");
});

test("custom booking links keep their labels and suppress duplicates even when nested", () => {
  const rows = [
    { id: "parent", placement: "header", parent_id: null, label_ar: "الرحلات", label_en: "Trips", href: "/trips", sort_order: 10, is_visible: true, open_in_new_tab: false },
    { id: "custom", placement: "header", parent_id: "parent", label_ar: "تتبّع مخصص", label_en: "My booking", href: "/en/booking/?source=nav#lookup", sort_order: 20, is_visible: true, open_in_new_tab: false },
  ];
  const items = buildNavigation(rows, "header", "en");
  const custom = findBookingTrackingLink(items);
  assert.equal(custom?.label, "My booking");
  assert.equal(needsBookingTrackingFallback(items), false);
  assert.equal(navigationHref(custom.href), "/booking");
  assert.equal(localizedUrl(navigationHref(custom.href), "en"), "/en/booking");
});

test("booking URL normalization leaves unrelated links unchanged and hidden owner links hidden", () => {
  for (const href of ["/booking", "/booking/", "/booking?from=footer", "/en/booking", "/en/booking/"]) assert.equal(bookingTrackingHref(href), "/booking", href);
  for (const href of ["/trips", "/booking-status", "https://example.com/booking", "//example.com/booking"]) {
    assert.equal(bookingTrackingHref(href), null, href);
    assert.equal(navigationHref(href), href, href);
  }
  const hidden = [{ id: "hidden-booking", placement: "footer_links", parent_id: null, label_ar: "مخفي", label_en: "Hidden", href: "/booking", sort_order: 1, is_visible: false, open_in_new_tab: false }];
  assert.equal(needsBookingTrackingFallback(buildNavigation(hidden, "footer_links", "ar")), true);
});

test("page sections localize text, split paragraphs and flag missing English", () => {
  const section = {
    id: "s", page_id: "p", section_key: "hero", kind: "hero", eyebrow_ar: "عربي", eyebrow_en: null, title_ar: "عنوان", title_en: "Title",
    body_ar: "فقرة ١\n\nفقرة ٢", body_en: null, cta_label_ar: "زر", cta_label_en: "Button", cta_url: "/trips", media_id: null, sort_order: 1, is_visible: true,
  };
  const items = [
    { id: "i2", section_id: "s", icon_key: null, title_ar: "ب", title_en: "B", body_ar: null, body_en: null, url: null, sort_order: 2, is_visible: true },
    { id: "i1", section_id: "s", icon_key: "tag", title_ar: "أ", title_en: null, body_ar: null, body_en: null, url: null, sort_order: 1, is_visible: true },
    { id: "i3", section_id: "s", icon_key: null, title_ar: "مخفي", title_en: "Hidden", body_ar: null, body_en: null, url: null, sort_order: 3, is_visible: false },
  ];
  const localized = localizeSection(section, items, "en");
  assert.equal(localized.title, "Title");
  assert.equal(localized.eyebrow, "عربي");
  assert.deepEqual(localized.paragraphs, ["فقرة ١", "فقرة ٢"]);
  assert.deepEqual(localized.items.map((item) => item.title), ["أ", "B"]);
  assert.deepEqual(localized.missingTranslations.sort(), ["body", "eyebrow", "items.i1.title"]);
  assert.equal(localized.fieldLocales.body, "ar");
  assert.equal(localized.fieldLocales.title, "en");
  assert.equal(localized.items[0].fieldLocales.title, "ar");
  assert.deepEqual(splitParagraphs("a\n\n\nb\n"), ["a", "b"]);
});
