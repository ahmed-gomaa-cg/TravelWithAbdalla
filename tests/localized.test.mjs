import test from "node:test";
import assert from "node:assert/strict";
import { findMissingTranslations, isBlank, localizeRecord, pickList, pickText } from "../lib/i18n/localized.ts";

const trip = {
  title_ar: "رحلة",
  title_en: "Trip",
  summary_ar: "ملخص",
  summary_en: null,
  description_ar: "وصف",
  description_en: "   ",
  includes_ar: ["مواصلات"],
  includes_en: [],
};

test("isBlank treats null, whitespace and empty arrays as blank", () => {
  assert.equal(isBlank(null), true);
  assert.equal(isBlank(undefined), true);
  assert.equal(isBlank("  "), true);
  assert.equal(isBlank([]), true);
  assert.equal(isBlank(["", " "]), true);
  assert.equal(isBlank("x"), false);
  assert.equal(isBlank(0), false);
});

test("English is used when present, without a missing flag", () => {
  assert.deepEqual(pickText(trip, "title", "en"), { value: "Trip", locale: "en", translationMissing: false });
});

test("empty English falls back to Arabic and reports translationMissing", () => {
  assert.deepEqual(pickText(trip, "summary", "en"), { value: "ملخص", locale: "ar", translationMissing: true });
  assert.deepEqual(pickText(trip, "description", "en"), { value: "وصف", locale: "ar", translationMissing: true });
});

test("Arabic is never flagged as missing when present", () => {
  assert.deepEqual(pickText(trip, "summary", "ar"), { value: "ملخص", locale: "ar", translationMissing: false });
});

test("a record with no text at all returns an empty value without a flag", () => {
  assert.deepEqual(pickText({}, "title", "en"), { value: "", locale: "en", translationMissing: false });
});

test("lists fall back the same way", () => {
  assert.deepEqual(pickList(trip, "includes", "en"), { value: ["مواصلات"], locale: "ar", translationMissing: true });
  assert.deepEqual(pickList(trip, "includes", "ar"), { value: ["مواصلات"], locale: "ar", translationMissing: false });
});

test("findMissingTranslations lists the fields the admin should warn about", () => {
  assert.deepEqual(findMissingTranslations(trip).sort(), ["description", "includes", "summary"]);
  assert.deepEqual(findMissingTranslations({ title_ar: "x", title_en: "y" }), []);
  assert.deepEqual(findMissingTranslations({ title_ar: "", title_en: "" }), []);
});

test("localizeRecord resolves several fields and collects the missing ones", () => {
  const result = localizeRecord(trip, ["title", "summary"], "en");
  assert.deepEqual(result.values, { title: "Trip", summary: "ملخص" });
  assert.deepEqual(result.missingTranslations, ["summary"]);
});
