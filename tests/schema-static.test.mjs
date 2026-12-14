// STATIC checks of the SQL migration text. These tests READ the SQL files and look for required
// patterns. They do NOT execute SQL and do NOT prove that policies behave correctly: that is what
// supabase/tests/*.sql do against a real Supabase database (`npm run test:db`). A pass here means
// "the files contain the expected statements", nothing more.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { read, root } from "./helpers.mjs";

const migrationFiles = readdirSync(join(root, "supabase/migrations")).filter((f) => f.endsWith(".sql")).sort();
const migrations = migrationFiles.map((file) => ({ file, sql: read(`supabase/migrations/${file}`) }));
const all = migrations.map((m) => m.sql).join("\n");
// Strip comments so commented-out statements are not counted.
const code = all.replace(/--.*$/gm, "");

const specTables = [
  "destinations", "trip_types", "pickup_points", "trips", "trip_images", "trip_itinerary_items", "trip_pickups",
  "trip_departures", "trip_extras", "bookings", "booking_events", "payments", "reviews", "inquiries",
  "blog_posts", "faqs", "offers", "site_settings", "profiles",
];
const extensionTables = ["media_assets", "faq_categories", "message_templates", "content_pages", "content_sections", "content_items", "navigation_items", "booking_phone_daily_limits"];
const allTables = [...specTables, ...extensionTables];
const internalNoPolicyTables = ["booking_phone_daily_limits"];
const sensitive = ["bookings", "booking_events", "payments", "inquiries", "profiles", "message_templates", "reviews", ...internalNoPolicyTables];

const tableBody = (name) => {
  const match = code.match(new RegExp(`create table public\\.${name} \\(([\\s\\S]*?)\\n\\);`));
  assert.ok(match, `table ${name} not found`);
  return match[1];
};

test("migrations are ordered, numbered and complete", () => {
  assert.deepEqual(migrationFiles, [
    "20261022000100_helpers.sql",
    "20261022000200_catalog_tables.sql",
    "20261022000300_booking_tables.sql",
    "20261022000400_content_settings_tables.sql",
    "20261022000500_profiles_and_access.sql",
    "20261022000600_audit_triggers.sql",
    "20261022000700_privileges_and_rls.sql",
    "20261022000800_storage.sql",
    "20261023000100_booking_flow.sql",
    "20261024000100_admin_operations.sql",
    "20261024000300_admin_bookings.sql",
    "20261024000600_admin_content.sql",
    "20261024000700_admin_engagement.sql",
    "20261025000100_admin_payment_receipts.sql",
    "20261025000200_booking_integrity.sql",
  ]);
  assert.equal(migrationFiles.length, 15);
  assert.deepEqual(migrationFiles, [...migrationFiles].sort());
  assert.equal(new Set(migrationFiles.map((file) => file.slice(0, 14))).size, migrationFiles.length);
  for (const file of migrationFiles) assert.match(file, /^\d{14}_[a-z_]+\.sql$/);
});

test("every spec section 6 table (19) and every justified extension table is created", () => {
  assert.equal(specTables.length, 19);
  for (const table of allTables) assert.match(code, new RegExp(`create table public\\.${table} \\(`), table);
  const created = [...code.matchAll(/create table public\.(\w+) \(/g)].map((m) => m[1]);
  assert.deepEqual(created.sort(), [...allTables].sort(), "unexpected or missing tables");
});

test("RLS is enabled on every table", () => {
  for (const table of allTables) assert.match(code, new RegExp(`alter table public\\.${table} enable row level security;`), table);
});

test("every table has primary key and timestamps; mutable tables have an updated_at trigger", () => {
  for (const table of allTables) {
    const body = tableBody(table);
    assert.match(body, /primary key/, `${table} primary key`);
    assert.match(body, /created_at timestamptz not null default now\(\)/, `${table} created_at`);
  }
  for (const table of allTables.filter((t) => t !== "booking_events")) {
    assert.match(code, new RegExp(`create trigger \\w+ before update on public\\.${table}\\b`), `${table} updated_at trigger`);
  }
});

test("every customer-facing _ar column has an _en partner (and vice versa)", () => {
  for (const table of allTables) {
    const body = tableBody(table);
    const columns = [...body.matchAll(/^\s{2}(\w+) /gm)].map((m) => m[1]);
    const bases = (suffix) => columns.filter((c) => c.endsWith(suffix)).map((c) => c.slice(0, -suffix.length));
    for (const base of bases("_ar")) assert.ok(columns.includes(`${base}_en`), `${table}.${base}_ar has no ${base}_en`);
    for (const base of bases("_en")) assert.ok(columns.includes(`${base}_ar`), `${table}.${base}_en has no ${base}_ar`);
  }
});

test("reviews keep the original comment in its source language and explain why", () => {
  const body = tableBody("reviews");
  assert.match(body, /comment_source_locale text not null/);
  assert.match(body, /comment_ar text/);
  assert.match(body, /comment_en text/);
  assert.match(all, /never invent a translation/i);
});

test("destinations, trip types and pickup cities are data, not enums or fixed lists", () => {
  for (const table of ["destinations", "trip_types", "pickup_points"]) {
    const body = tableBody(table);
    assert.doesNotMatch(body, /slug\s+in\s*\(/i, `${table} must not restrict slugs`);
    assert.doesNotMatch(body, /city\w*\s+in\s*\(/i, `${table} must not restrict cities`);
  }
  assert.doesNotMatch(code, /create type /i, "no database enums");
});

test("status, source, method and locale value lists are enforced by check constraints", () => {
  assert.match(code, /status in \('pending', 'awaiting_payment', 'confirmed', 'completed', 'cancelled'\)/);
  assert.match(code, /source in \('website', 'whatsapp', 'phone', 'facebook'\)/);
  assert.match(code, /method in \('instapay', 'wallet', 'cash', 'paymob'\)/);
  assert.match(code, /status in \('open', 'full', 'closed', 'cancelled'\)/);
  assert.match(code, /locale in \('ar', 'en'\)/);
  assert.match(code, /rating between 1 and 5/);
  assert.match(code, /discount_percent between 0 and 100/);
  assert.match(code, /adults >= 0/);
  assert.match(code, /children >= 0/);
  assert.match(code, /seats_reserved <= capacity/);
  assert.match(code, /end_date >= departure_date/);
});

test("booking phone and reference patterns", () => {
  assert.ok(code.includes("customer_phone ~ '^01[0125][0-9]{8}$'"));
  assert.ok(code.includes("ref_code ~ '^TWA-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'"));
  // The reference alphabet excludes the look-alikes O, 0, I, 1 and L.
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  for (const ch of "O01IL") assert.ok(!alphabet.includes(ch), ch);
  assert.match("TWA-7K3M9Q", new RegExp(`^TWA-[${alphabet}]{6}$`), "the spec's example reference must be valid");
  const phone = /^01[0125][0-9]{8}$/;
  for (const ok of ["01012345678", "01112345678", "01212345678", "01512345678"]) assert.ok(phone.test(ok), ok);
  for (const bad of ["01312345678", "0101234567", "010123456789", "+201012345678"]) assert.ok(!phone.test(bad), bad);
});

test("composite foreign keys keep bookings consistent with their trip", () => {
  assert.match(code, /foreign key \(departure_id, trip_id\) references public\.trip_departures \(id, trip_id\)/);
  assert.match(code, /foreign key \(trip_id, pickup_id\) references public\.trip_pickups \(trip_id, pickup_point_id\)/);
  assert.match(code, /foreign key \(booking_id, trip_id\) references public\.bookings \(id, trip_id\)/);
  assert.match(code, /constraint trip_departures_id_trip_unique unique \(id, trip_id\)/);
  assert.match(code, /constraint trip_pickups_trip_point_unique unique \(trip_id, pickup_point_id\)/);
});

test("slugs are unique", () => {
  for (const table of ["destinations", "trip_types", "trips", "blog_posts", "faq_categories"]) {
    assert.match(tableBody(table), /slug text not null unique/, table);
  }
});

test("child age is stored per trip; deposit override and defaults are editable data", () => {
  assert.match(tableBody("trips"), /child_free_under_age smallint not null/);
  assert.match(tableBody("trips"), /deposit_percent numeric\(5, 2\)/);
});

// --- Security ---------------------------------------------------------------------------------

const rls = read("supabase/migrations/20261022000700_privileges_and_rls.sql").replace(/--.*$/gm, "");

test("grants start closed: blanket revoke from anon/authenticated before any grant", () => {
  const revoke = rls.indexOf("revoke all on all tables in schema public from anon, authenticated;");
  const firstGrant = rls.indexOf("grant ");
  assert.ok(revoke >= 0 && firstGrant > revoke);
  assert.match(rls, /revoke all on all functions in schema public from public, anon, authenticated;/);
});

test("anon is never granted anything on sensitive tables or any write privilege", () => {
  for (const statement of rls.split(";")) {
    if (!/\bto\b[^;]*\banon\b/i.test(statement) || !/^\s*grant\b/i.test(statement)) continue;
    assert.doesNotMatch(statement, /\b(insert|update|delete|truncate|all)\b/i, `anon write grant: ${statement.trim().slice(0, 80)}`);
    for (const table of sensitive) {
      assert.doesNotMatch(statement, new RegExp(`public\\.${table}\\b`), `anon grant on ${table}`);
    }
  }
});

test("no policy lets anon touch sensitive tables", () => {
  for (const policy of rls.matchAll(/create policy (\w+) on public\.(\w+)\s+for (\w+) to ([\w, ]+)/g)) {
    const [, name, table, , roles] = policy;
    if (sensitive.includes(table)) assert.doesNotMatch(roles, /\banon\b/, `${name} grants anon on ${table}`);
  }
});

test("no public (anon) policy permits writes", () => {
  for (const policy of rls.matchAll(/create policy (\w+) on public\.(\w+)\s+for (\w+) to ([\w, ]+)/g)) {
    const [, name, , command, roles] = policy;
    if (/\banon\b/.test(roles)) assert.equal(command, "select", `${name}: anon policies must be select-only`);
  }
});

test("client-facing tables have policies while internal guard tables stay policy-free", () => {
  for (const table of allTables.filter((name) => !internalNoPolicyTables.includes(name))) {
    assert.match(rls, new RegExp(`create policy \\w+ on public\\.${table}\\b`), `${table} has no policy`);
  }
  for (const table of internalNoPolicyTables) {
    assert.doesNotMatch(code, new RegExp(`create policy \\w+ on public\\.${table}\\b`), `${table} must have no client policy`);
  }
  assert.match(rls, /public\.is_staff\(\)/);
  assert.match(rls, /public\.is_owner\(\)/);
});

test("bookings, payments and the audit log are never deletable or hand-writable by clients", () => {
  assert.match(rls, /grant select, insert, update on public\.bookings to authenticated;/);
  assert.match(rls, /grant select, insert, update on public\.payments to authenticated;/);
  assert.match(rls, /grant select on public\.booking_events to authenticated;/);
  assert.doesNotMatch(rls, /create policy \w+ on public\.booking_events\s+for (insert|update|delete|all)/);
  assert.doesNotMatch(rls, /create policy \w+ on public\.(bookings|payments)\s+for (delete|all)/);
});

test("public reviews are exposed only through a view without booking_id", () => {
  assert.doesNotMatch(rls, /grant[^;]*public\.reviews[^;]*\bto\b[^;]*\banon\b/i);
  const view = rls.match(/create or replace view public\.public_reviews[\s\S]*?;/)[0];
  assert.doesNotMatch(view, /booking_id/);
  assert.match(view, /r\.is_approved/);
  assert.match(view, /is_public_trip/);
  assert.match(view, /security_barrier = true/);
});

test("public child tables require an active parent trip, destination and type", () => {
  assert.match(rls, /create or replace function public\.is_public_trip/);
  assert.match(rls, /t\.is_active\s+and d\.is_active\s+and tt\.is_active/);
  for (const table of ["trip_images", "trip_itinerary_items", "trip_pickups", "trip_departures", "trip_extras", "offers"]) {
    const policy = rls.match(new RegExp(`create policy ${table}_public_read on public\\.${table}[\\s\\S]*?;`));
    assert.ok(policy, `${table} public policy`);
    assert.match(policy[0], /is_public_trip\(/, `${table} must check the parent trip`);
  }
  const offers = rls.match(/create policy offers_public_read[\s\S]*?;/)[0];
  assert.match(offers, /starts_at <= now\(\)/);
  assert.match(offers, /ends_at > now\(\)/);
  assert.match(rls.match(/create policy blog_posts_public_read[\s\S]*?;/)[0], /is_published and published_at <= now\(\)/);
});

test("SECURITY DEFINER functions pin search_path and anon can only execute public visibility helpers", () => {
  const definers = [...code.matchAll(/create or replace function public\.(\w+)\([^)]*\)([\s\S]*?)\$\$/g)]
    .filter((m) => /security definer/i.test(m[2]));
  assert.ok(definers.length >= 6, `found only ${definers.length} definer functions`);
  for (const [, name, header] of definers) {
    assert.match(header, /set search_path = ''/, `${name} must pin search_path`);
  }
  // No function can change roles. Anon can execute only the explicitly reviewed boolean visibility helpers.
  assert.doesNotMatch(code, /create (or replace )?function public\.\w*(set|grant|change|promote)_?role\w*/i);
  const anonExecute = [...rls.matchAll(/grant execute on function ([^;]*?) to ([^;]*);/g)].filter((m) => /\banon\b/.test(m[2]));
  assert.deepEqual(anonExecute.map((m) => m[1].trim()), ["public.is_public_trip(uuid)", "public.is_public_navigation(uuid)"]);
});

test("booking lookup returns no customer PII and customer RPCs are service-role only",()=>{
 const flow=read("supabase/migrations/20261023000100_booking_flow.sql");const lookup=flow.match(/create or replace function public\.lookup_booking[\s\S]*?\$\$;/)?.[0]??"";
 assert.ok(lookup);assert.match(lookup,/customer_phone=p_phone/);assert.doesNotMatch(lookup,/jsonb_build_object[\s\S]*?(customer_name|customer_phone|customer_email)/i);
 for(const fn of ["create_booking","lookup_booking","expire_booking_holds","complete_past_bookings","create_inquiry"]){assert.match(flow,new RegExp(`grant execute on function public\\.${fn}\\(`));assert.doesNotMatch(flow,new RegExp(`grant execute on function public\\.${fn}\\([^;]* to (?:anon|authenticated)`));}
 assert.match(read("lib/booking/actions.ts"),/BOOKING_VIEW_SECRET/);
});

test("profiles: no signup trigger, no staff write policy, last-owner guard, bootstrap is manual", () => {
  const profiles = read("supabase/migrations/20261022000500_profiles_and_access.sql").replace(/--.*$/gm, "");
  assert.doesNotMatch(all.replace(/--.*$/gm, ""), /on auth\.users/i, "nothing may auto-create profiles on sign-up");
  assert.match(profiles, /profiles_guard/);
  assert.match(profiles, /the last active owner cannot be removed/);
  assert.doesNotMatch(rls, /create policy \w+ on public\.profiles\s+for (insert|update|delete) to authenticated\s+using \(public\.is_staff/);
  assert.match(rls, /create policy profiles_owner_all on public\.profiles\s+for all to authenticated using \(public\.is_owner\(\)\)/);
  assert.doesNotMatch(code, /insert into public\.profiles/i, "migrations must not seed a profile");
  const seed = read("supabase/seed.sql").replace(/--.*$/gm, "");
  assert.doesNotMatch(seed, /profiles|auth\.users/);
});

test("audit triggers log booking status changes and payment mutations; the log is append-only", () => {
  const audit = read("supabase/migrations/20261022000600_audit_triggers.sql").replace(/--.*$/gm, "");
  assert.match(audit, /create trigger bookings_audit\s+after insert or update on public\.bookings/);
  assert.match(audit, /create trigger payments_audit\s+after insert or update or delete on public\.payments/);
  assert.match(audit, /new\.status is distinct from old\.status/);
  assert.match(audit, /create trigger booking_events_no_update_delete\s+before update or delete on public\.booking_events/);
  assert.match(audit, /create trigger booking_events_no_truncate\s+before truncate on public\.booking_events/);
});

test("existing payment receipt RPC is narrowly scoped and keeps grants closed", () => {
  const receipt = read("supabase/migrations/20261025000100_admin_payment_receipts.sql").replace(/--.*$/gm, "");
  assert.match(receipt, /create or replace function public\.admin_set_payment_receipt\(\s*p_payment_id uuid,\s*p_receipt_path text\s*\) returns uuid/);
  assert.match(receipt, /security definer\s+set search_path = ''/);
  assert.match(receipt, /if not public\.is_staff\(\)/);
  assert.ok(receipt.indexOf("from public.bookings where id = v_booking_id for update") < receipt.indexOf("from public.payments where id = p_payment_id for update"));
  assert.match(receipt, /from storage\.objects\s+where bucket_id = 'payment-receipts'\s+and name = p_receipt_path/);
  assert.match(receipt, /set receipt_path = p_receipt_path/);
  const update = receipt.match(/update public\.payments[\s\S]*?where id = p_payment_id;/)?.[0] ?? "";
  assert.ok(update);
  assert.doesNotMatch(update, /\b(amount|method|status|provider_ref|note|booking_id|recorded_by)\s*=/);
  assert.match(receipt, /revoke all on function public\.admin_set_payment_receipt\(uuid,text\) from public, anon;/);
  assert.match(receipt, /grant execute on function public\.admin_set_payment_receipt\(uuid,text\) to authenticated;/);
});

test("storage: a public media bucket and a private receipts bucket with no public read", () => {
  const storage = read("supabase/migrations/20261022000800_storage.sql").replace(/--.*$/gm, "");
  assert.match(storage, /'public-media', 'public-media', true/);
  assert.match(storage, /'payment-receipts', 'payment-receipts', false/);
  assert.doesNotMatch(storage, /to anon|to public/i, "no storage policy for anon/public");
  assert.doesNotMatch(storage, /payment-receipts[^;]*to anon/i);
  assert.match(storage, /storage\.foldername\(name\)\)\[1\] = 'trips'/);
  assert.match(storage, /bucket_id = 'payment-receipts' and public\.is_owner\(\)/);
});

test("migrations contain no secrets, seeded credentials or hard-coded user ids", () => {
  assert.doesNotMatch(code, /eyJ[A-Za-z0-9_-]{20,}/, "JWT-looking token");
  assert.doesNotMatch(code, /insert into auth\./i);
  assert.doesNotMatch(code, /password/i);
});

// --- SQL tests are present and executable by psql (documented as not run in this environment) ----

test("live SQL test files and runner exist and cover the key areas", () => {
  const files = readdirSync(join(root, "supabase/tests")).sort();
  for (const name of ["01_anon_access.sql", "02_roles_and_audit.sql", "03_constraints.sql", "04_storage.sql", "_helpers.sql", "_fixtures.sql"]) {
    assert.ok(files.includes(name), name);
  }
  for (const name of files.filter((f) => /^\d\d_/.test(f))) {
    const sql = read(`supabase/tests/${name}`);
    assert.match(sql, /^begin;$/m, `${name} must run in a transaction`);
    assert.match(sql, /^rollback;$/m, `${name} must roll back`);
    assert.doesNotMatch(sql, /^commit;$/m, `${name} must never commit`);
    assert.ok((sql.match(/select tap\.(ok|rows|throws|affected)\(/g) ?? []).length >= 8, `${name} has too few assertions`);
  }
});
