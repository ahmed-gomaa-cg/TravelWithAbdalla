import test from "node:test";
import assert from "node:assert/strict";
import { formatCairoDateTime, formatTime } from "../lib/i18n/format.ts";

test("stored 24-hour clock values display as 12-hour times with explicit periods", () => {
  const cases = [
    ["00:00", "12:00 صباحًا", "12:00 AM"],
    ["12:00", "12:00 مساءً", "12:00 PM"],
    ["06:30", "6:30 صباحًا", "6:30 AM"],
    ["13:00", "1:00 مساءً", "1:00 PM"],
  ];
  for (const [stored, arabic, english] of cases) {
    assert.equal(formatTime(stored, "ar"), arabic);
    assert.equal(formatTime(`${stored}:00`, "en"), english);
  }
});

test("Cairo ISO timestamps retain Western digits and full localized day periods across DST", () => {
  const arabic = formatCairoDateTime("2026-07-01T21:30:00Z", "ar");
  const english = formatCairoDateTime("2026-07-01T21:30:00Z", "en");
  assert.match(arabic, /2 يوليو 2026/);
  assert.match(arabic, /12:30 صباحًا/);
  assert.doesNotMatch(arabic, /[٠-٩]/);
  assert.match(english, /2 Jul 2026/);
  assert.match(english, /12:30 AM/);
});
