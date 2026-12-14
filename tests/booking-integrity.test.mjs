import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./helpers.mjs";

const migrationName = "20261025000200_booking_integrity.sql";
const migrationPath = join(root, "supabase/migrations", migrationName);
const sql = readFileSync(migrationPath, "utf8");
const code = sql.replace(/--.*$/gm, "");
const adminOperations = readFileSync(join(root, "supabase/migrations/20261024000100_admin_operations.sql"), "utf8").replace(/--.*$/gm, "");
const sqlRegression = readFileSync(join(root, "supabase/tests/13_booking_integrity.sql"), "utf8");
const adminRegression = readFileSync(join(root, "supabase/tests/06_admin_operations.sql"), "utf8");

function functionDefinition(name) {
  const start = code.indexOf(`create or replace function public.${name}(`);
  assert.notEqual(start, -1, `${name} must be defined by the latest integrity migration`);
  const end = code.indexOf("\n$$;", start);
  assert.notEqual(end, -1, `${name} definition must terminate`);
  return code.slice(start, end + 4);
}

test("integrity fix is the unique latest forward migration", () => {
  const migrations = readdirSync(join(root, "supabase/migrations")).filter((file) => file.endsWith(".sql")).sort();
  assert.equal(migrations.at(-1), migrationName);
  assert.equal(migrations.filter((file) => file === migrationName).length, 1);
  assert.match(sql, /Historical migrations remain unchanged/);
});

test("latest admin_record_payment validates exact private object before insertion", () => {
  const fn = functionDefinition("admin_record_payment");
  assert.match(fn, /security definer\s+set search_path = ''/i);
  assert.match(fn, /if not public\.is_staff\(\)/);
  assert.match(fn, /if p_receipt_path is not null then/);
  assert.match(fn, /\[0-9a-f\]\{8\}.*-4\[0-9a-f\]\{3\}-\[89ab\]\[0-9a-f\]\{3\}.*\\\.\(jpg\|png\|webp\|pdf\)/s);
  assert.match(fn, /invalid_receipt_path/);
  assert.match(fn, /from storage\.objects\s+where bucket_id = 'payment-receipts'\s+and name = p_receipt_path/);
  assert.match(fn, /receipt_object_missing/);
  const bookingLock = fn.indexOf("from public.bookings where id = p_booking_id for update");
  const objectCheck = fn.indexOf("from storage.objects");
  const paymentInsert = fn.indexOf("insert into public.payments");
  assert.ok(bookingLock >= 0 && bookingLock < objectCheck && objectCheck < paymentInsert, "lock/check/insert order must be booking -> storage -> payment");
  assert.match(code, /revoke all on function public\.admin_record_payment\(uuid, numeric, text, text, text, text, text\) from public, anon;/);
  assert.match(code, /grant execute on function public\.admin_record_payment\(uuid, numeric, text, text, text, text, text\) to authenticated;/);
});

test("phone/day guard is private, row-scoped, and has no public policy", () => {
  assert.match(code, /create table public\.booking_phone_daily_limits \(/);
  assert.match(code, /primary key \(customer_phone, cairo_day\)/);
  assert.match(code, /alter table public\.booking_phone_daily_limits enable row level security;/);
  assert.match(code, /revoke all on table public\.booking_phone_daily_limits from public, anon, authenticated;/);
  assert.doesNotMatch(code, /create policy \w+ on public\.booking_phone_daily_limits/);
  assert.doesNotMatch(code, /grant .*public\.booking_phone_daily_limits.*to (?:public|anon|authenticated)/i);
  assert.doesNotMatch(code, /advisory/i, "the fix must not rely on snapshot-only advisory locking");
});

test("latest shared creator mutates quota before departure locks and preserves wrappers", () => {
  const fn = functionDefinition("_admin_create_booking_internal");
  assert.match(fn, /p_rate_limit boolean/);
  assert.match(fn, /insert into public\.booking_phone_daily_limits as quota/);
  assert.match(fn, /on conflict \(customer_phone, cairo_day\) do update\s+set request_count = quota\.request_count \+ 1/);
  assert.match(fn, /if p_rate_limit and v_phone_day_count > v_rate then\s+raise exception 'rate_limited'/);
  assert.match(fn, /p_customer_phone is null or p_customer_phone !~ '\^01\[0125\]\[0-9\]\{8\}\$'/);
  const quotaMutation = fn.indexOf("insert into public.booking_phone_daily_limits");
  const departureLock = fn.indexOf("from public.trip_departures", quotaMutation);
  const bookingLock = fn.indexOf("from public.bookings", departureLock);
  assert.ok(quotaMutation >= 0 && quotaMutation < departureLock, "phone/day mutation must precede departure locking");
  assert.ok(bookingLock > departureLock, "booking-row hold cleanup remains after the departure lock");
  assert.match(code, /revoke all on function public\._admin_create_booking_internal\([^;]+from public, anon, authenticated;/s);
  assert.match(adminOperations, /p_source, p_locale, p_utm, true\s+\);/);
  assert.match(adminOperations, /p_source, p_locale, p_utm, false\s+\);/);
});

test("SQL regressions cover receipt failures, quota semantics, and rollback safety", () => {
  for (const phrase of [
    "valid booking prefix with malformed filename is refused",
    "valid receipt belonging to another booking is refused",
    "valid receipt path with no object is refused",
    "same path in the wrong bucket is refused",
    "failed receipt attempts create neither payments nor audit events",
    "owner can record an optional-null cash receipt",
    "same phone is limited across different departures",
    "cancelled existing booking counts while historical booking does not",
    "closed-departure failure rolls back quota acquisition",
    "different phones use independent quota rows",
    "manual bypass increments the committed phone/day count",
  ]) assert.ok(sqlRegression.includes(phrase), phrase);
  assert.match(adminRegression, /insert into storage\.objects[\s\S]*'payment-receipts'[\s\S]*aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\.png/);
  assert.doesNotMatch(adminRegression, /\|\| '\/receipt\.png'/);
});
