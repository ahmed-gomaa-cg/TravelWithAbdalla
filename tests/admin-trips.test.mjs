import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { root } from "./helpers.mjs";

const read = (path) => readFileSync(join(root, path), "utf8");
const dataUrl = (value) => `data:text/javascript;base64,${Buffer.from(value).toString("base64")}`;

async function loadModel() {
  const localized = ts.transpileModule(read("lib/i18n/localized.ts"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const modelSource = read("lib/admin/trips/model.ts").replace("../../i18n/localized", dataUrl(localized));
  const model = ts.transpileModule(modelSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`${dataUrl(model)}#${Date.now()}`);
}

const baseTrip = {
  id: "a4000000-0000-4000-8000-000000000001",
  slug: "sample-trip",
  type_id: "a2000000-0000-4000-8000-000000000001",
  destination_id: "a1000000-0000-4000-8000-000000000001",
  title_ar: "source title",
  title_en: "English title",
  summary_ar: "source summary",
  summary_en: "English summary",
  description_ar: null,
  description_en: null,
  duration_days: 1,
  duration_label_ar: null,
  duration_label_en: null,
  price_adult: 100,
  price_child: 50,
  child_free_under_age: 3,
  deposit_percent: null,
  includes_ar: [],
  includes_en: [],
  excludes_ar: [],
  excludes_en: [],
  what_to_bring_ar: [],
  what_to_bring_en: [],
  cancellation_note_ar: null,
  cancellation_note_en: null,
  seo_title_ar: null,
  seo_title_en: null,
  seo_description_ar: null,
  seo_description_en: null,
  is_featured: false,
  is_active: true,
};

const fakeTypes = [{ id: baseTrip.type_id, slug: "day-use", name_ar: "type", is_active: true }];
const fakeDestinations = [{ id: baseTrip.destination_id, slug: "fayoum", name_ar: "destination", is_active: true }];

test("trip overview composes injected fake source rows, translation gaps, and seat summaries", async () => {
  const { buildTripOverview } = await loadModel();
  const fakeSource = {
    trips: [{ ...baseTrip, title_en: "" }],
    types: fakeTypes,
    destinations: fakeDestinations,
    departures: [
      { trip_id: baseTrip.id, departure_date: "2026-11-01", capacity: 20, seats_reserved: 7, status: "open" },
      { trip_id: baseTrip.id, departure_date: "2026-12-01", capacity: 30, seats_reserved: 2, status: "open" },
    ],
  };
  const rows = buildTripOverview(fakeSource.trips, fakeSource.types, fakeSource.destinations, fakeSource.departures, { active: "all" }, "2026-10-01");
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].missing_translations, ["title"]);
  assert.equal(rows[0].next_departure, "2026-11-01");
  assert.equal(rows[0].next_capacity - rows[0].next_reserved, 13);
  assert.equal(rows[0].type_name, "type");
  assert.equal(rows[0].destination_name, "destination");
});

test("trip overview applies search, type, destination, and active filters", async () => {
  const { buildTripOverview } = await loadModel();
  const trips = [baseTrip, { ...baseTrip, id: "a4000000-0000-4000-8000-000000000002", slug: "hidden-trip", title_ar: "hidden", is_active: false }];
  assert.equal(buildTripOverview(trips, fakeTypes, fakeDestinations, [], { query: "sample", active: "active" }, "2026-01-01").length, 1);
  assert.equal(buildTripOverview(trips, fakeTypes, fakeDestinations, [], { active: "inactive" }, "2026-01-01")[0].slug, "hidden-trip");
  assert.equal(buildTripOverview(trips, fakeTypes, fakeDestinations, [], { type: "missing", active: "all" }, "2026-01-01").length, 0);
  assert.equal(buildTripOverview(trips, fakeTypes, fakeDestinations, [], { destination: "missing", active: "all" }, "2026-01-01").length, 0);
});

test("slug suggestions and public invalidation paths are deterministic", async () => {
  const { slugifyEnglish, publicPathsForTrip } = await loadModel();
  assert.equal(slugifyEnglish("  Wadi El Rayan 2026! "), "wadi-el-rayan-2026");
  assert.deepEqual(publicPathsForTrip("sample-trip", "day-use", "fayoum"), [
    "/", "/trips", "/en/trips", "/trips/sample-trip", "/en/trips/sample-trip",
    "/day-use", "/en/day-use", "/destinations/fayoum", "/en/destinations/fayoum",
  ]);
});

test("trips routes are concrete Arabic-free sources and use the authenticated source", () => {
  for (const route of ["page.tsx", "new/page.tsx", "[id]/page.tsx"]) {
    const code = read(`app/admin/(panel)/trips/${route}`);
    assert.doesNotMatch(code, /[\u0600-\u06ff]/);
    assert.match(code, /getAdminSource/);
  }
});

test("trip mutations are staff adminActions with Zod validation and the duplicate RPC", () => {
  const actions = read("lib/admin/trips/actions.ts");
  const schemas = read("lib/admin/trips/schemas.ts");
  for (const name of ["saveTrip", "saveItinerary", "savePickups", "saveExtras", "saveImages", "deleteTripImage", "setTripActive", "duplicateTrip"]) {
    assert.match(actions, new RegExp(`export const ${name} = adminAction`));
  }
  assert.match(actions, /role: "staff"/);
  assert.match(actions, /\.rpc\("admin_duplicate_trip"/);
  assert.match(actions, /trip_has_bookings/);
  assert.match(actions, /publicPathsForTrip/);
  for (const table of ["trips", "trip_images", "trip_itinerary_items", "trip_pickups", "trip_extras"]) assert.ok(actions.includes(`"${table}"`), table);
  assert.match(schemas, /z\.string\(\)\.trim\(\).*regex/);
  assert.match(schemas, /deposit_percent/);
});

test("trip editor uses the shared bilingual/list kit and persists uploaded image metadata", () => {
  const editor = read("components/admin/trips/TripEditor.tsx");
  const images = read("components/admin/trips/TripImageEditor.tsx");
  assert.match(editor, /BilingualField/);
  assert.match(editor, /ListEditor/);
  assert.match(editor, /saveItinerary/);
  assert.match(editor, /savePickups/);
  assert.match(editor, /saveExtras/);
  assert.match(images, /uploadTripImage/);
  assert.match(images, /is_illustrative/);
  assert.match(images, /is_cover/);
  assert.match(images, /draggable/);
  assert.doesNotMatch(editor + images, /[\u0600-\u06ff]/);
});

test("trips messages contain the full module dictionary", () => {
  const messages = JSON.parse(read("messages/admin/trips.json"));
  for (const key of ["title", "description", "createTrip", "translationIncomplete", "duplicate", "departures", "deleteBookedError", "editor"]) assert.ok(messages[key], key);
  for (const key of ["basicSection", "imagesSection", "itinerarySection", "pickupsSection", "extrasSection", "uploadChoose", "demoNotice"]) assert.ok(messages.editor[key], key);
});
