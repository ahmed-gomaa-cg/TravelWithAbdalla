import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./helpers.mjs";

const migrationPath = join(root, "supabase/migrations/20261024000100_admin_operations.sql");
const sql = readFileSync(migrationPath, "utf8");
const code = sql.replace(/--.*$/gm, "");

const adminFunctions = [
  ["admin_set_booking_status", "uuid, text, text"],
  ["admin_create_booking", "uuid, uuid, uuid, integer, integer, integer, uuid[], text, text, text, text, text, text, jsonb"],
  ["admin_record_payment", "uuid, numeric, text, text, text, text, text"],
  ["admin_create_departures", "uuid, date[], integer, integer, numeric, numeric"],
  ["admin_set_departure_status", "uuid, text"],
  ["admin_duplicate_trip", "uuid"],
  ["admin_dashboard_summary", ""],
  ["admin_departure_manifest", "uuid"],
  ["admin_report_monthly", "date, date"],
  ["admin_report_top_trips", "date, date, integer"],
  ["admin_report_sources", "date, date"],
];

test("admin RPCs pin SECURITY DEFINER search_path and role checks", () => {
  for (const [name] of adminFunctions) {
    const match = code.match(new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\$\\$;`));
    assert.ok(match, `${name} definition exists`);
    assert.match(match[0], /security definer/i, `${name} is SECURITY DEFINER`);
    assert.match(match[0], /set search_path = ''/, `${name} pins search_path`);
    assert.match(match[0], /public\.is_(staff|owner)\(\)/, `${name} has an explicit role check`);
  }
});

test("admin RPC execute grants are authenticated-only", () => {
  for (const [name, args] of adminFunctions) {
    const signature = `public.${name}(${args})`;
    assert.match(code, new RegExp(`revoke all on function ${signature.replace(/[()[\],]/g, "\\$&")} from public, anon;`), `${name} revokes public/anon`);
    assert.match(code, new RegExp(`grant execute on function ${signature.replace(/[()[\],]/g, "\\$&")} to authenticated;`), `${name} grants authenticated`);
  }
  assert.doesNotMatch(code, /grant execute on function public\.admin_\w+\([^;]*\) to (?:anon|public)/i);
});

test("sensitive admin error codes and accounting hooks are present", () => {
  for (const errorCode of ["invalid_transition", "not_enough_seats", "departure_has_bookings", "capacity_below_reserved", "forbidden"]) {
    assert.match(code, new RegExp(`['\\"]${errorCode}['\\"]`), errorCode);
  }
  assert.match(code, /create trigger bookings_admin_seat_accounting\s+before update of status on public\.bookings/);
  assert.match(code, /create trigger payments_reconcile_paid_amount\s+after insert or update or delete on public\.payments/);
  assert.match(code, /create unique index if not exists trip_departures_trip_date_unique/);
});

test("authenticated direct writes cannot bypass booking/payment/seat RPCs", () => {
  assert.match(code, /revoke insert, update on public\.bookings from authenticated;/);
  assert.match(code, /grant update \(admin_notes\) on public\.bookings to authenticated;/);
  assert.match(code, /revoke insert, update on public\.payments from authenticated;/);
  assert.match(code, /revoke update on public\.trip_departures from authenticated;/);
  assert.doesNotMatch(code, /grant update \([^)]*seats_reserved/);
  assert.match(code, /grant update \(trip_id, departure_date, end_date, capacity, price_adult_override,/);
});

test("read-model and payment contract names are present", () => {
  for (const token of [
    "pending_bookings", "new_inquiries", "today_departures", "tomorrow_departures",
    "low_seat_departures", "expiring_holds", "admin_departure_manifest",
    "receipt_path", "recorded_by", "booking_id", "customer_name", "pickup_name",
  ]) assert.match(code, new RegExp(token), token);
  assert.doesNotMatch(code, /receipt_url/);
});
