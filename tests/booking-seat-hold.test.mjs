import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { seatHoldApplies } from "../lib/booking/seat-hold.ts";

const stamp = "2026-10-30T10:00:00.000Z";
const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("seat hold applies only to pending and awaiting_payment with a timestamp", () => {
  assert.equal(seatHoldApplies("pending", stamp), true);
  assert.equal(seatHoldApplies("awaiting_payment", stamp), true);
});

test("seat hold is hidden for confirmed, completed, cancelled and unknown statuses", () => {
  for (const status of ["confirmed", "completed", "cancelled", "", "PENDING", "refunded", "unknown"]) {
    assert.equal(seatHoldApplies(status, stamp), false, status);
  }
});

test("seat hold is hidden when the timestamp is missing or empty", () => {
  for (const value of [null, undefined, "", "   "]) {
    assert.equal(seatHoldApplies("pending", value), false, String(value));
    assert.equal(seatHoldApplies("awaiting_payment", value), false, String(value));
  }
});

test("helper is pure: no imports, server-only, env, Supabase or Node APIs", async () => {
  const source = await read("lib/booking/seat-hold.ts");
  assert.doesNotMatch(source, /^\s*import\b/m);
  assert.doesNotMatch(source, /server-only|process\.|supabase|require\(/i);
});

test("all three call sites use the shared helper instead of raw hold_expires_at truthiness", async () => {
  const sites = {
    "components/site/BookingStatusView.tsx": /seatHoldApplies\(\s*b\.status\s*,\s*b\.hold_expires_at\s*\)/,
    "components/site/BookingLookup.tsx": /seatHoldApplies\(\s*String\(b\.status\)\s*,\s*b\.hold_expires_at/,
    "app/admin/(panel)/bookings/[id]/page.tsx": /seatHoldApplies\(\s*booking\.status\s*,\s*booking\.hold_expires_at\s*\)\s*\?\s*date\(booking\.hold_expires_at\s*,\s*true\)\s*:\s*copy\.none/
  };
  for (const [path, usage] of Object.entries(sites)) {
    const source = await read(path);
    assert.match(source, /import\s*\{\s*seatHoldApplies\s*\}\s*from\s*"@\/lib\/booking\/seat-hold"/, path);
    assert.match(source, usage, path);
    assert.doesNotMatch(source, /\{\s*b\.hold_expires_at\s*&&/, path);
    assert.doesNotMatch(source, /Boolean\(\s*b\.hold_expires_at\s*\)/, path);
    assert.doesNotMatch(source, /date\(booking\.hold_expires_at\s*,\s*true\)\s*\]/, path);
  }
});

test("admin expiring warning keeps its own status filter", async () => {
  const source = await read("lib/admin/bookings/core.ts");
  assert.match(source, /export function expiring[^\n]*\["pending","awaiting_payment"\]\.includes\(booking\.status\)/);
});
