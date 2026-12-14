// Demo seed data checks: structure, coherence, honesty rules, and that the committed generated
// files (supabase/seed.sql, TRANSLATIONS_TO_REVIEW.md) match the data module.
import test from "node:test";
import assert from "node:assert/strict";
import * as data from "../supabase/seed/demo-data.mjs";
import { renderSeedSql, renderTranslationsReview, sqlLiteral } from "../scripts/seed-lib.mjs";
import { read } from "./helpers.mjs";

const { destinations, trip_types, pickup_points, trips, trip_images, trip_itinerary_items, trip_pickups, trip_departures, trip_extras } = data;
const byId = (rows) => new Map(rows.map((row) => [row.id, row]));

test("the dataset has exactly the agreed shape: 4 destinations, 4 types, 3 pickup points, 8 trips", () => {
  assert.equal(destinations.length, 4);
  assert.equal(trip_types.length, 4);
  assert.equal(pickup_points.length, 3);
  assert.equal(trips.length, 8);
  assert.deepEqual(destinations.map((d) => d.slug), ["fayoum", "ain-sokhna", "hurghada", "cairo-giza"]);
  assert.deepEqual(trip_types.map((t) => t.slug), ["day-use", "yachts", "packages", "sightseeing"]);
  assert.deepEqual(pickup_points.map((p) => p.city_en), ["Cairo", "Giza", "Fayoum"]);
});

test("the required named trips exist", () => {
  const slugs = trips.map((t) => t.slug);
  assert.ok(slugs.includes("fayoum-wadi-el-rayan-day-use"));
  assert.ok(slugs.includes("ain-sokhna-yacht-day"));
  assert.ok(slugs.includes("hurghada-3-nights-stay-package"));
  assert.ok(slugs.includes("giza-pyramids-sphinx-day-tour"));
  const hurghada = trips.find((t) => t.slug === "hurghada-3-nights-stay-package");
  assert.equal(hurghada.duration_days, 4);
});

test("every trip type and destination is used by at least one trip", () => {
  for (const type of trip_types) assert.ok(trips.some((t) => t.type_id === type.id), `type ${type.slug} unused`);
  for (const destination of destinations) assert.ok(trips.some((t) => t.destination_id === destination.id), `destination ${destination.slug} unused`);
});

test("ids are deterministic valid UUIDs and unique per table", () => {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/;
  for (const { table, rows } of data.seedTables) {
    const ids = rows.map((row) => row.id ?? row.key);
    assert.equal(new Set(ids).size, ids.length, `${table} has duplicate ids`);
    if (table !== "site_settings") for (const id of ids) assert.match(id, uuid, `${table} id ${id}`);
  }
});

test("slugs are unique and url-safe", () => {
  for (const rows of [destinations, trip_types, trips, data.faq_categories]) {
    const slugs = rows.map((r) => r.slug);
    assert.equal(new Set(slugs).size, slugs.length);
    for (const slug of slugs) assert.match(slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  }
});

test("foreign keys inside the seed all resolve", () => {
  const tripIds = byId(trips);
  const pickupIds = byId(pickup_points);
  const typeIds = byId(trip_types);
  const destinationIds = byId(destinations);
  for (const trip of trips) {
    assert.ok(typeIds.has(trip.type_id) && destinationIds.has(trip.destination_id), trip.slug);
  }
  for (const child of [...trip_images, ...trip_itinerary_items, ...trip_pickups, ...trip_departures, ...trip_extras]) {
    assert.ok(tripIds.has(child.trip_id), `orphan child ${child.id}`);
  }
  for (const pickup of trip_pickups) assert.ok(pickupIds.has(pickup.pickup_point_id));
  const pickupKeys = trip_pickups.map((p) => `${p.trip_id}|${p.pickup_point_id}`);
  assert.equal(new Set(pickupKeys).size, pickupKeys.length, "duplicate trip/pickup pair");
  const sections = byId(data.content_sections);
  const pages = byId(data.content_pages);
  for (const section of data.content_sections) assert.ok(pages.has(section.page_id));
  for (const item of data.content_items) assert.ok(sections.has(item.section_id));
  for (const faq of data.faqs) assert.ok(data.faq_categories.some((c) => c.id === faq.category_id));
  const media = byId(data.media_assets);
  for (const setting of data.site_settings) if (setting.value_media_id) assert.ok(media.has(setting.value_media_id));
});

test("departures are future (Nov-Dec 2026), coherent and never fake-booked", () => {
  assert.ok(trip_departures.length >= 20);
  for (const departure of trip_departures) {
    assert.match(departure.departure_date, /^2026-(11|12)-\d\d$/);
    assert.ok(departure.departure_date > "2026-10-22", "must be after the spec date");
    assert.ok(departure.capacity > 0);
    assert.equal(departure.seats_reserved, 0, "no invented bookings");
    assert.ok(departure.seats_reserved <= departure.capacity);
    assert.equal(departure.status, "open");
    if (departure.end_date) assert.ok(departure.end_date >= departure.departure_date);
    for (const override of [departure.price_adult_override, departure.price_child_override]) {
      assert.ok(override === null || override >= 0);
    }
    const trip = trips.find((t) => t.id === departure.trip_id);
    const days = departure.end_date
      ? (Date.parse(departure.end_date) - Date.parse(departure.departure_date)) / 86_400_000 + 1
      : 1;
    assert.equal(days, trip.duration_days, `${trip.slug} ${departure.departure_date}: dates must match duration_days`);
  }
});

test("prices and child ages are valid; child age is defined per trip", () => {
  for (const trip of trips) {
    assert.ok(trip.price_adult > 0 && trip.price_child >= 0 && trip.price_child <= trip.price_adult, trip.slug);
    assert.ok(Number.isInteger(trip.child_free_under_age) && trip.child_free_under_age >= 0 && trip.child_free_under_age <= 17);
    assert.ok(trip.deposit_percent === null || (trip.deposit_percent >= 0 && trip.deposit_percent <= 100));
  }
  assert.ok(new Set(trips.map((t) => t.child_free_under_age)).size > 1, "ages should differ between trips to show it is per-trip");
});

test("every public text has Arabic, and English for all seeded rows (so the demo shows no fallback)", () => {
  for (const { table, rows } of data.seedTables) {
    for (const row of rows) {
      for (const key of Object.keys(row)) {
        if (!key.endsWith("_en")) continue;
        const ar = row[`${key.slice(0, -3)}_ar`];
        const en = row[key];
        if (ar === null || ar === undefined || (Array.isArray(ar) && ar.length === 0)) continue;
        assert.ok(en !== null && en !== undefined && String(en).trim() !== "" && !(Array.isArray(en) && en.length === 0), `${table} ${row.slug ?? row.key ?? row.id} ${key} missing`);
        if (Array.isArray(ar)) assert.equal(ar.length, en.length, `${table} ${key} list lengths differ`);
        assert.doesNotMatch(Array.isArray(en) ? en.join(" ") : String(en), /[\u0600-\u06FF]/, `${table} ${key} contains Arabic`);
      }
    }
  }
});

test("honesty: demo rows are flagged, images are illustrative, no PII or invented activity", () => {
  for (const trip of trips) assert.equal(trip.is_demo, true);
  for (const image of trip_images) {
    assert.equal(image.is_illustrative, true);
    assert.match(image.alt_en, /illustrative/i);
    assert.match(image.alt_ar, /توضيحية/);
    assert.match(image.url, /^https:\/\/images\.unsplash\.com\//);
  }
  const noImageTrips = trips.filter((t) => !trip_images.some((i) => i.trip_id === t.id)).map((t) => t.slug);
  assert.deepEqual(noImageTrips.sort(), ["giza-pyramids-sphinx-day-tour", "saqqara-memphis-day-tour"], "pyramids trips must not use a placeholder asserting the real place");
  const names = new Set(data.seedTables.map((t) => t.table));
  for (const forbidden of ["bookings", "payments", "reviews", "inquiries", "profiles", "booking_events"]) {
    assert.ok(!names.has(forbidden), `${forbidden} must not be seeded`);
  }
  const everything = JSON.stringify(data.seedTables.map((t) => t.rows));
  assert.doesNotMatch(everything, /@[a-z0-9-]+\.[a-z]{2,}/i, "no e-mail addresses");
  assert.doesNotMatch(everything, /\b01[0125]\d{8}\b/, "no Egyptian phone numbers");
  assert.doesNotMatch(everything, /\b\+?20\d{10}\b/, "no international phone numbers");
  for (const setting of data.site_settings.filter((s) => s.key.startsWith("contact.") || s.key.startsWith("social.") || s.key.startsWith("payment.") || s.key.startsWith("notifications."))) {
    assert.ok(setting.value_text === null && setting.value_ar === null && setting.value_en === null, `${setting.key} must stay empty`);
  }
  assert.equal(data.site_settings.find((s) => s.key === "system.demo_data").value_boolean, true);
});

test("seeded public and admin demo copy uses Western digits", () => {
  assert.doesNotMatch(JSON.stringify(data.seedTables.map((table) => table.rows)), /[٠-٩]/);
});

test("owner-editable content is seeded: navigation, pages, templates, FAQs", () => {
  assert.ok(["header", "footer_links", "footer_policies"].every((p) => data.navigation_items.some((n) => n.placement === p)));
  for (const key of ["home", "about", "groups", "contact", "policy-cancellation", "policy-privacy", "policy-terms"]) {
    assert.ok(data.content_pages.some((p) => p.page_key === key), key);
  }
  assert.ok(data.content_sections.some((s) => s.page_id === data.content_pages[0].id && s.section_key === "hero"));
  assert.ok(data.content_sections.some((s) => s.section_key === "why-us"));
  for (const key of ["whatsapp.booking_request", "whatsapp.booking_cancelled", "email.booking_status_awaiting_payment", "email.booking_status_confirmed", "email.booking_status_cancelled"]) {
    assert.ok(data.message_templates.some((template) => template.key === key), key);
  }
  assert.ok(data.faqs.length >= 5);
  for (const page of data.content_pages.filter((p) => p.page_key.startsWith("policy-"))) assert.equal(page.is_published, false);
});

test("live status-notification setup SQL is idempotent and contains only the four new templates", () => {
  const sql = read("supabase-setup/3-status-notification-templates.sql");
  for (const key of ["whatsapp.booking_cancelled", "email.booking_status_awaiting_payment", "email.booking_status_confirmed", "email.booking_status_cancelled"]) assert.ok(sql.includes(`'${key}'`), key);
  assert.equal((sql.match(/'whatsapp\.|'email\./g) ?? []).length, 4);
  assert.match(sql, /on conflict \(key\) do nothing;/);
  assert.doesNotMatch(sql, /do update|delete|truncate/i);
});

test("SQL literals escape quotes and reject backslashes", () => {
  assert.equal(sqlLiteral("it's"), "'it''s'");
  assert.equal(sqlLiteral(null), "null");
  assert.equal(sqlLiteral(true), "true");
  assert.equal(sqlLiteral(25), "25");
  assert.equal(sqlLiteral([]), "'{}'::text[]");
  assert.equal(sqlLiteral(["a", "b'c"]), "array['a', 'b''c']::text[]");
  assert.throws(() => sqlLiteral("back\\slash"));
});

test("supabase/seed.sql is re-runnable: transactional, insert-only, conflict-safe, no destructive statements", () => {
  const sql = read("supabase/seed.sql");
  assert.match(sql, /^begin;$/m);
  assert.match(sql, /^commit;$/m);
  const inserts = sql.match(/^insert into /gm) ?? [];
  const conflicts = sql.match(/^on conflict do nothing;$/gm) ?? [];
  assert.equal(inserts.length, conflicts.length);
  assert.ok(inserts.length >= 17);
  assert.doesNotMatch(sql, /^\s*(delete|truncate|drop|update|alter)\b/im);
  assert.doesNotMatch(sql, /insert into public\.(profiles|bookings|payments|reviews|inquiries|booking_events)\b/);
  assert.doesNotMatch(sql, /do update/i, "re-running must never overwrite owner edits");
});

test("generated files are up to date with the data module (run: npm run seed:generate)", () => {
  assert.equal(read("supabase/seed.sql"), renderSeedSql());
  assert.equal(read("TRANSLATIONS_TO_REVIEW.md"), renderTranslationsReview());
});

test("TRANSLATIONS_TO_REVIEW.md lists every English value, not just examples", () => {
  const doc = read("TRANSLATIONS_TO_REVIEW.md");
  const en = JSON.parse(read("messages/en.json"));
  const flat = (o) => Object.values(o).flatMap((v) => (typeof v === "object" ? flat(v) : [v]));
  for (const text of flat(en)) assert.ok(doc.includes(text.replaceAll("|", "\\|").replaceAll("\n", "<br>")), `missing UI text: ${text}`);
  for (const { table, rows } of data.seedTables) {
    for (const row of rows) {
      for (const key of Object.keys(row)) {
        if (!key.endsWith("_en") || row[key] === null || (Array.isArray(row[key]) && row[key].length === 0)) continue;
        const text = Array.isArray(row[key]) ? row[key].join("; ") : row[key];
        assert.ok(doc.includes(text.replaceAll("|", "\\|").replaceAll("\n", "<br>")), `${table}.${key} missing: ${text}`);
      }
    }
  }
  const total = Number(doc.match(/Total English values listed: \*\*(\d+)\*\*/)[1]);
  assert.ok(total > 300, `only ${total} values listed`);
});
