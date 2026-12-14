import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, resolve } from "node:path";
import ts from "typescript";
import { listFiles } from "./helpers.mjs";
import { message_templates, site_settings } from "../supabase/seed/demo-data.mjs";

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, "..");
const readText = (path) => readFileSync(resolve(root, path), "utf8");
const messages = JSON.parse(readText("messages/admin/settings.json"));

/** TypeScript -> CommonJS loader; relative imports are loaded recursively, bare names can be faked. */
function loader(overrides = {}) {
  const cache = new Map();
  return function load(path) {
    const filename = resolve(root, path);
    if (cache.has(filename)) return cache.get(filename);
    const out = { exports: {} };
    cache.set(filename, out.exports);
    const code = ts.transpileModule(readText(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    const local = (name) => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (name === "server-only") return {};
      if (name.startsWith(".")) {
        const target = resolve(dirname(filename), name);
        return extname(target) === ".json" ? JSON.parse(readFileSync(target, "utf8")) : load(extname(target) ? target : `${target}.ts`);
      }
      return require(name);
    };
    new Function("require", "module", "exports", code)(local, out, out.exports);
    cache.set(filename, out.exports);
    return out.exports;
  };
}

const plain = loader();
const settings = plain("lib/content/settings.ts");
const model = plain("lib/admin/settings/model.ts");
const tpl = plain("lib/admin/settings/templates-model.ts");
const templates = plain("lib/content/templates.ts");
const def = (key) => settings.getSettingDefinition(key);
const check = (key, value) => model.validateSave(def(key), value);

test("settings screen is generated from the registry and leaves announcement.* to the content module", () => {
  const keys = model.managedDefinitions.map((d) => d.key);
  assert.ok(keys.length > 40);
  assert.ok(!keys.some((key) => key.startsWith("announcement.")));
  for (const key of ["branding.site_name", "contact.whatsapp_number", "social.facebook_url", "booking.deposit_percent", "booking.seat_hold_hours", "booking.max_requests_per_phone_per_day", "payment.instapay_handle", "notifications.admin_email", "features.show_reviews", "seo.default_title", "ui_copy.site.trips"]) assert.ok(keys.includes(key), key);
  const groups = model.groupedDefinitions().map((g) => g.group);
  assert.deepEqual(groups.slice(0, 9), ["branding", "contact", "social", "booking", "payment", "notifications", "features", "seo", "ui_copy"]);
  assert.ok(groups.every((g) => model.adminSettingGroups.includes(g)), "every group is known to the screen");
  for (const group of groups.filter((g) => g !== "system")) assert.ok(messages.groups[group] && messages.groupHints[group], `copy for ${group}`);
  assert.ok(messages.groups.system);
});

test("every managed default passes the shared validation, and the form round-trips it", () => {
  for (const definition of model.managedDefinitions) {
    const form = model.toForm(definition, definition.defaultValue);
    const back = model.fromForm(definition, form);
    if (definition.type === "number") continue;
    const result = model.validateSave(definition, back);
    assert.equal(result.ok, true, definition.key);
    assert.ok(model.sameValue(result.value, definition.defaultValue), definition.key);
  }
  assert.equal(model.fromForm(def("contact.phone"), "   "), null, "blank text clears the value");
  assert.deepEqual(model.fromForm(def("contact.address"), { ar: " عنوان ", en: "" }), { ar: "عنوان", en: null });
  assert.equal(model.fromForm(def("booking.deposit_percent"), "30"), 30);
});

test("validators per type: text formats, localized plain text, numbers, boolean, media", () => {
  assert.equal(check("contact.phone", "+20 100 000 0001").ok, true);
  assert.deepEqual(check("contact.phone", "abc"), { ok: false, error: "phone" });
  assert.equal(check("contact.phone", null).ok, true, "null clears an optional text");
  assert.deepEqual(check("contact.email", "not-an-email"), { ok: false, error: "email" });
  assert.equal(check("notifications.admin_email", "owner@example.com").ok, true);
  assert.equal(check("social.facebook_url", "https://facebook.com/page").ok, true);
  assert.deepEqual(check("social.facebook_url", "http://insecure.example"), { ok: false, error: "url" });
  assert.deepEqual(check("social.facebook_url", "javascript:alert(1)"), { ok: false, error: "url" });
  assert.equal(check("payment.instapay_handle", "abdallah@instapay").ok, true);
  assert.deepEqual(check("contact.phone", "1".repeat(501)), { ok: false, error: "length" });

  assert.equal(check("ui_copy.site.trips", { ar: "نص عادي", en: null }).ok, true);
  assert.deepEqual(check("ui_copy.site.trips", { ar: "<b>bold</b>", en: null }), { ok: false, error: "plain" });
  assert.deepEqual(check("ui_copy.site.trips", { ar: "hello {name}", en: null }), { ok: false, error: "plain" });
  assert.deepEqual(check("seo.default_title", { ar: null, en: "English only" }), { ok: false, error: "required" }, "an Arabic default keeps an Arabic part");
  assert.equal(check("branding.tagline", { ar: "جملة", en: null }).ok, true);
  assert.deepEqual(check("seo.default_description", { ar: "x".repeat(2001), en: null }), { ok: false, error: "length" });

  assert.equal(check("booking.deposit_percent", 25).ok, true);
  assert.deepEqual(check("booking.deposit_percent", 101), { ok: false, error: "range" });
  assert.deepEqual(check("booking.deposit_percent", -1), { ok: false, error: "range" });
  assert.deepEqual(check("booking.deposit_percent", null), { ok: false, error: "required" });
  assert.deepEqual(check("booking.deposit_percent", Number.NaN), { ok: false, error: "number" });
  assert.deepEqual(check("booking.seat_hold_hours", 12.5), { ok: false, error: "integer" });
  assert.deepEqual(check("booking.seat_hold_hours", 0), { ok: false, error: "range" });
  assert.deepEqual(check("booking.seat_hold_hours", 169), { ok: false, error: "range" });
  assert.deepEqual(check("booking.max_requests_per_phone_per_day", 51), { ok: false, error: "range" });
  assert.equal(check("features.show_reviews", false).ok, true);
  assert.equal(check("features.show_reviews", "yes").ok, false);
  assert.equal(check("branding.logo_icon", "b1000000-0000-4000-8000-000000000001").ok, true);
  assert.equal(check("branding.logo_icon", null).ok, true);
  assert.deepEqual(check("branding.logo_icon", "not-a-uuid"), { ok: false, error: "media" });
  assert.equal(model.validateSave(def("announcement.enabled"), true).ok, true, "validation itself is key agnostic; skipping is a screen/action rule");
  assert.equal(model.isManagedSetting(def("announcement.text")), false);
});

test("value columns: one column per type, the others NULL, and the seed shape is reproduced", () => {
  const nulls = { value_text: null, value_ar: null, value_en: null, value_number: null, value_boolean: null, value_media_id: null };
  assert.deepEqual(model.settingColumns(def("contact.phone"), "01000000001"), { ...nulls, value_text: "01000000001" });
  assert.deepEqual(model.settingColumns(def("contact.phone"), null), nulls);
  assert.deepEqual(model.settingColumns(def("branding.tagline"), { ar: "أ", en: null }), { ...nulls, value_ar: "أ" });
  assert.deepEqual(model.settingColumns(def("booking.deposit_percent"), 30), { ...nulls, value_number: 30 });
  assert.deepEqual(model.settingColumns(def("features.show_blog"), false), { ...nulls, value_boolean: false });
  assert.deepEqual(model.settingColumns(def("branding.logo_light"), "b1000000-0000-4000-8000-000000000003"), { ...nulls, value_media_id: "b1000000-0000-4000-8000-000000000003" });

  const seedByKey = new Map(site_settings.map((row) => [row.key, row]));
  for (const definition of settings.settingDefinitions) {
    const row = model.settingRow(definition, definition.defaultValue, null);
    const seed = seedByKey.get(definition.key);
    assert.ok(seed, definition.key);
    for (const column of ["key", "group_key", "value_type", "is_public", "label_ar", "label_en", "help_ar", "help_en", "sort_order"]) assert.equal(row[column], seed[column], `${definition.key}.${column}`);
    if (definition.type !== "media") for (const column of Object.keys(nulls)) assert.equal(row[column], seed[column], `${definition.key}.${column}`);
  }
  // Every column set round-trips through the public resolver, so what is written is what is read.
  for (const [key, value] of [["contact.email", "a@example.com"], ["seo.default_title", { ar: "ع", en: "E" }], ["booking.seat_hold_hours", 48], ["features.show_offers", false]]) {
    const row = model.settingRow(def(key), value);
    assert.ok(model.sameValue(settings.rowToValue(def(key), row), value), key);
  }
});

test("a setting is 'saved' only when it differs from the default; invalid rows fall back like the public site", () => {
  const phone = def("contact.phone");
  assert.deepEqual(model.settingEntry(phone, undefined), { value: null, saved: false });
  assert.deepEqual(model.settingEntry(phone, { key: phone.key, value_text: null }), { value: null, saved: false }, "an empty seeded row is the default");
  assert.deepEqual(model.settingEntry(phone, { key: phone.key, value_text: "01000000001" }), { value: "01000000001", saved: true });
  const deposit = def("booking.deposit_percent");
  assert.equal(model.settingEntry(deposit, { key: deposit.key, value_number: 25 }).saved, false);
  assert.equal(model.settingEntry(deposit, { key: deposit.key, value_number: "40" }).saved, true, "numeric columns can arrive as strings");
  assert.deepEqual(model.settingEntry(deposit, { key: deposit.key, value_number: 500 }), { value: 25, saved: false });
  const name = def("branding.site_name");
  assert.equal(model.settingEntry(name, { key: name.key, value_ar: name.defaultValue.ar, value_en: name.defaultValue.en }).saved, false);
  assert.equal(model.settingEntry(name, { key: name.key, value_ar: "اسم جديد", value_en: null }).saved, true);
});

test("help for the deposit, hold hours and max requests is shown from the registry with their limits", () => {
  for (const key of ["booking.deposit_percent", "booking.seat_hold_hours", "booking.max_requests_per_phone_per_day"]) {
    const definition = def(key);
    assert.ok(definition.help.ar.length > 20, key);
    assert.ok(definition.min !== undefined && definition.max !== undefined, `${key} exposes a range`);
  }
  const component = readText("components/admin/settings/SettingsEditor.tsx");
  assert.match(component, /definition\.help\.ar/);
  assert.match(component, /ui\.range/);
  assert.ok(messages.ui.range.includes("%min%") && messages.ui.range.includes("%max%"));
});

test("message templates: key-bound allowlist, live issues, insertion and preview with fictional values", () => {
  assert.deepEqual(tpl.checkTemplateBody("whatsapp.review_request", "Hi {customer_name}", true), []);
  assert.deepEqual(tpl.checkTemplateBody("whatsapp.review_request", "Hi {ref}", true), [{ kind: "unknown", names: ["ref"] }], "ref is not allowed for this key");
  assert.deepEqual(tpl.checkTemplateBody("whatsapp.review_request", "Hi {customer_name", true), [{ kind: "unbalanced" }]);
  assert.deepEqual(tpl.checkTemplateBody("whatsapp.review_request", "  ", true), [{ kind: "required" }]);
  assert.deepEqual(tpl.checkTemplateBody("whatsapp.review_request", "", false), [], "English is optional");
  assert.deepEqual(tpl.checkTemplateBody("whatsapp.review_request", "x".repeat(4001), true), [{ kind: "tooLong" }]);
  assert.deepEqual(tpl.checkTemplateBody("no.such_key", "hello", true), [{ kind: "unknown", names: ["no.such_key"] }]);
  assert.equal(tpl.isKnownTemplateKey("no.such_key"), false);
  assert.equal(tpl.isKnownTemplateKey("constructor"), false);
  assert.deepEqual([...tpl.placeholdersFor("whatsapp.review_request")], ["customer_name", "trip_name"]);
  assert.deepEqual([...tpl.placeholdersFor("whatsapp.booking_cancelled")], ["customer_name", "trip_name", "date", "ref"]);
  assert.deepEqual([...tpl.placeholdersFor("email.booking_status_awaiting_payment")], ["customer_name", "ref", "trip_name", "date", "deposit_amount", "hold_hours", "payment_details", "tracking_url"]);
  assert.deepEqual([...tpl.placeholdersFor("email.booking_status_confirmed")], ["customer_name", "ref", "trip_name", "date", "pickup", "pickup_time", "tracking_url"]);
  assert.deepEqual([...tpl.placeholdersFor("email.booking_status_cancelled")], ["customer_name", "ref", "trip_name", "date", "tracking_url"]);
  assert.deepEqual([...tpl.placeholdersFor("no.such_key")], []);
  // Chips come from code: tampering with a row's own placeholders column changes nothing.
  const tampered = { key: "whatsapp.review_request", placeholders: ["ref", "secret"] };
  assert.deepEqual([...tpl.placeholdersFor(tampered.key)], [...templates.templatePlaceholders["whatsapp.review_request"]]);

  assert.deepEqual(tpl.insertPlaceholder("Hello ", "ref", 6, 6), { body: "Hello {ref}", caret: 11 });
  assert.deepEqual(tpl.insertPlaceholder("Hello XX!", "date", 6, 8), { body: "Hello {date}!", caret: 12 });
  assert.deepEqual(tpl.insertPlaceholder("ab", "ref", 99, -5), { body: "ab{ref}", caret: 7 }, "out of range selections are clamped");

  assert.deepEqual(tpl.normalizeTemplateSave("k", "  body  ", "   ", true), { key: "k", body_ar: "body", body_en: null, is_active: true });
  assert.equal(tpl.normalizeTemplateSave("k", "a", " english ", false).body_en, "english");

  // The sample values cover every placeholder of every template, in both languages.
  const samplesAr = messages.samplesAr;
  const samplesEn = messages.samplesEn;
  for (const key of Object.keys(templates.templatePlaceholders)) for (const name of templates.templatePlaceholders[key]) {
    assert.ok(samplesAr[name] && samplesEn[name] && messages.placeholderNames[name], `${key}.${name} has samples and an Arabic name`);
  }
  for (const row of message_templates) {
    const arabic = tpl.previewTemplate(row.key, row.body_ar, samplesAr);
    const english = tpl.previewTemplate(row.key, row.body_en, samplesEn);
    assert.ok(arabic && !/[{}]/.test(arabic), `${row.key} ar preview`);
    assert.ok(english && !/[{}]/.test(english), `${row.key} en preview`);
    assert.deepEqual(tpl.checkTemplateBody(row.key, row.body_ar, true), [], `${row.key} seed body is valid`);
  }
  assert.equal(tpl.previewTemplate("whatsapp.review_request", "Hi {ref}", samplesAr), null, "invalid bodies have no preview");
  assert.equal(tpl.previewTemplate("whatsapp.review_request", "Hi {customer_name}", {}), null, "a missing sample fails closed");
  assert.ok(samplesAr.email.endsWith("example.invalid") && samplesAr.phone.startsWith("0100000000"), "samples are fictional");
});

function actionHarness({ mode = "live", role = "owner", dbError = null } = {}) {
  const calls = [];
  const paths = [];
  const chain = (record) => {
    const query = { eq: (column, value) => { record.where = { column, value }; return query; }, select: () => query, single: async () => ({ data: { key: record.values?.key ?? "k" }, error: dbError }), then: (resolve) => resolve({ error: dbError }) };
    return query;
  };
  const db = {
    from: (table) => ({
      upsert: async (row, options) => { calls.push({ table, op: "upsert", row, options }); return { error: dbError }; },
      delete: () => { const record = { table, op: "delete" }; calls.push(record); return chain(record); },
      update: (values) => { const record = { table, op: "update", values }; calls.push(record); return chain(record); },
    }),
  };
  const identity = { mode, role, user: { id: "11111111-1111-4111-8111-111111111111" } };
  const redirect = Object.assign(new Error("redirect"), { digest: "NEXT_REDIRECT;replace;/admin/no-access" });
  const requireOwner = async () => { if (role !== "owner") throw redirect; return identity; };
  const revalidatePath = (path, type) => paths.push(type ? [path, type] : [path]);
  const load = loader({
    "next/cache": { revalidatePath },
    "./auth": { requireOwner, requireStaff: async () => identity },
    "@/lib/admin/auth": { requireOwner },
    "@/lib/supabase/admin-session": { createAdminSessionClient: async () => db },
  });
  const actionModule = load("lib/admin/action.ts");
  const overrides = {
    "@/lib/admin/action": actionModule,
    "@/lib/content/settings": load("lib/content/settings.ts"),
    "@/lib/admin/settings/model": load("lib/admin/settings/model.ts"),
    "@/lib/admin/settings/templates-model": load("lib/admin/settings/templates-model.ts"),
  };
  const full = loader({ "next/cache": { revalidatePath }, "./auth": { requireOwner, requireStaff: async () => identity }, "@/lib/admin/auth": { requireOwner }, "@/lib/supabase/admin-session": { createAdminSessionClient: async () => db }, ...overrides });
  return { actions: full("lib/admin/settings/actions.ts"), calls, paths, redirect };
}

test("saveSetting writes the typed value column with the owner session and refreshes the whole public site", async () => {
  const h = actionHarness();
  const result = await h.actions.saveSetting({ key: "booking.deposit_percent", value: 30 });
  assert.equal(result.ok, true);
  assert.equal(result.data.saved, true);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].table, "site_settings");
  assert.deepEqual(h.calls[0].options, { onConflict: "key" });
  assert.equal(h.calls[0].row.value_number, 30);
  assert.equal(h.calls[0].row.value_text, null);
  assert.equal(h.calls[0].row.group_key, "booking");
  assert.equal(h.calls[0].row.updated_by, "11111111-1111-4111-8111-111111111111");
  assert.ok(h.paths.some(([path, type]) => path === "/" && type === "layout"), "layout revalidation");
  for (const path of ["/", "/en", "/admin", "/admin/settings"]) assert.ok(h.paths.some(([p]) => p === path), path);

  const localized = await h.actions.saveSetting({ key: "seo.default_title", value: { ar: "عنوان", en: null } });
  assert.equal(localized.ok, true);
  assert.equal(h.calls[1].row.value_ar, "عنوان");
  assert.equal(h.calls[1].row.value_en, null);
});

test("saveSetting refuses invalid values, unknown keys and announcement.* before touching the database", async () => {
  const h = actionHarness();
  for (const input of [
    { key: "booking.deposit_percent", value: 150 },
    { key: "booking.seat_hold_hours", value: 1.5 },
    { key: "ui_copy.site.trips", value: { ar: "<script>", en: null } },
    { key: "contact.email", value: "nope" },
    { key: "does.not_exist", value: 1 },
    { key: "announcement.enabled", value: true },
    { key: "announcement.text", value: { ar: "x", en: null } },
    { key: "branding.site_name", value: { ar: null, en: "x" } },
    {},
  ]) {
    const result = await h.actions.saveSetting(input);
    assert.equal(result.ok, false, JSON.stringify(input));
  }
  assert.equal(h.calls.length, 0);
  assert.equal(h.paths.length, 0);
});

test("resetSetting deletes the row (restoring the default) and announcement.* cannot be reset here", async () => {
  const h = actionHarness();
  const result = await h.actions.resetSetting({ key: "booking.deposit_percent" });
  assert.deepEqual([result.ok, result.data.value], [true, 25]);
  assert.deepEqual([h.calls[0].table, h.calls[0].op, h.calls[0].where], ["site_settings", "delete", { column: "key", value: "booking.deposit_percent" }]);
  assert.equal((await h.actions.resetSetting({ key: "announcement.enabled" })).ok, false);
  assert.equal(h.calls.length, 1);
});

test("settings and template writes are owner-only and read-only in DEMO", async () => {
  const demo = actionHarness({ mode: "demo" });
  for (const [name, input] of [["saveSetting", { key: "booking.deposit_percent", value: 30 }], ["resetSetting", { key: "booking.deposit_percent" }], ["saveTemplate", { key: "whatsapp.review_request", body_ar: "x", body_en: null, is_active: true }]]) {
    assert.equal((await demo.actions[name](input)).code, "demo_read_only", name);
  }
  assert.equal(demo.calls.length, 0);
  assert.equal(demo.paths.length, 0);

  const staff = actionHarness({ role: "staff" });
  for (const [name, input] of [["saveSetting", { key: "booking.deposit_percent", value: 30 }], ["resetSetting", { key: "booking.deposit_percent" }], ["saveTemplate", { key: "whatsapp.review_request", body_ar: "x", body_en: null, is_active: true }]]) {
    await assert.rejects(staff.actions[name](input), (error) => error === staff.redirect, name);
  }
  assert.equal(staff.calls.length, 0);
});

test("saveTemplate validates against the key-bound allowlist and updates only the editable columns by key", async () => {
  const h = actionHarness();
  const ok = await h.actions.saveTemplate({ key: "whatsapp.review_request", body_ar: "  مرحبًا {customer_name}  ", body_en: "   ", is_active: false });
  assert.equal(ok.ok, true);
  assert.deepEqual(h.calls[0].values, { body_ar: "مرحبًا {customer_name}", body_en: null, is_active: false });
  assert.deepEqual(h.calls[0].where, { column: "key", value: "whatsapp.review_request" });
  for (const input of [
    { key: "whatsapp.review_request", body_ar: "{ref}", body_en: null, is_active: true },
    { key: "whatsapp.review_request", body_ar: "ok", body_en: "{secret}", is_active: true },
    { key: "whatsapp.review_request", body_ar: "{customer_name", body_en: null, is_active: true },
    { key: "whatsapp.review_request", body_ar: "   ", body_en: null, is_active: true },
    { key: "whatsapp.brand_new_key", body_ar: "hello", body_en: null, is_active: true },
  ]) assert.equal((await h.actions.saveTemplate(input)).ok, false, JSON.stringify(input));
  assert.equal(h.calls.length, 1);
});

test("settings and template pages are owner-only and every screen string comes from the messages", () => {
  for (const page of ["app/admin/(panel)/settings/page.tsx", "app/admin/(panel)/settings/templates/page.tsx"]) {
    const code = readText(page);
    assert.match(code, /await requireOwner\(\)/, page);
    assert.doesNotMatch(code, /[\u0600-\u06ff]/, page);
  }
  for (const file of ["components/admin/settings/SettingsEditor.tsx", "components/admin/settings/TemplatesEditor.tsx"]) assert.doesNotMatch(readText(file), /[\u0600-\u06ff]/, file);
  const editor = readText("components/admin/settings/SettingsEditor.tsx");
  for (const piece of ["BilingualField", "Toggle", "NumberField", "validateSave", "resetSetting"]) assert.match(editor, new RegExp(piece));
  const templatesEditor = readText("components/admin/settings/TemplatesEditor.tsx");
  for (const piece of ["placeholdersFor", "checkTemplateBody", "previewTemplate", "insertPlaceholder", 'role="tab"']) assert.ok(templatesEditor.includes(piece), piece);
  assert.doesNotMatch(templatesEditor, /\.placeholders\b/, "chips never read row metadata");
  assert.match(readText("lib/admin/settings/actions.ts"), /role: "owner"/);
  assert.match(readText("lib/admin/settings/actions.ts"), /revalidatePath\("\/", "layout"\)/);
  const settingsFiles = listFiles(["lib/admin/settings", "components/admin/settings", "app/admin/(panel)/settings"], [".ts", ".tsx"]);
  assert.ok(settingsFiles.length >= 8);
  for (const file of settingsFiles) assert.doesNotMatch(readText(file), /createServiceRoleClient|SERVICE_ROLE/i, `${file} must use the owner session only`);
});

test("settings copy: every group, error and placeholder has Arabic text and no English-only admin copy", () => {
  for (const key of ["save", "saved", "resetDefault", "confirmReset", "stateDefault", "stateSaved", "defaultIs", "range", "error_required", "error_phone", "error_email", "error_url", "error_number", "error_integer", "error_range", "error_plain", "error_length", "error_media", "error_generic"]) assert.ok(messages.ui[key], key);
  for (const key of ["save", "saved", "insertHint", "valid", "unknown", "unbalanced", "required", "preview", "previewNote", "unsupported"]) assert.ok(messages.templatesUi[key], key);
  for (const key of ["title", "templates", "description", "templatesDescription"]) assert.ok(messages[key], key);
  for (const [name, value] of Object.entries(messages.placeholderNames)) assert.match(value, /[\u0600-\u06ff]/, name);
  assert.ok(messages.templatesUi.unknown.includes("%names%"));
});
