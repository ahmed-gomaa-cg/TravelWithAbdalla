import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import ts from "typescript";
import { read, readJson, root } from "./helpers.mjs";

const require = createRequire(import.meta.url);
function loadTs(relativePath, overrides = {}) {
  const filename = join(root, relativePath);
  const source = readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  const localRequire = (name) => Object.hasOwn(overrides, name) ? overrides[name] : require(name);
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}

test("admin DEMO gate allows only completely unconfigured non-production environments", () => {
  const env = loadTs("lib/env/schema.ts");
  const demo = loadTs("lib/admin/demo-mode.ts", { "../env/schema": env });
  assert.equal(demo.canUseAdminDemo({}), true);
  assert.equal(demo.canUseAdminDemo({ VERCEL_ENV: "preview" }), true);
  assert.equal(demo.canUseAdminDemo({ VERCEL_ENV: "production" }), false);
  for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) assert.equal(demo.canUseAdminDemo({ [key]: "configured" }), false, key);
  assert.equal(demo.canUseAdminDemo({ NEXT_PUBLIC_SUPABASE_URL: "  " }), true);
});

test("staff guards redirect anonymous, profile-less, inactive and non-owner users", async () => {
  const redirectError = (url) => Object.assign(new Error("redirect"), { destination: url });
  const makeAuth = ({ user, role, profile, active = true }) => {
    const db = {
      auth: { getUser: async () => ({ data: { user } }) },
      rpc: async () => ({ data: role }),
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile ? { role: profile, is_active: active } : null, error: null }) }) }) }),
    };
    return loadTs("lib/admin/auth.ts", {
      "server-only": {}, "next/navigation": { redirect: (url) => { throw redirectError(url); } },
      "../supabase/admin-session": { createAdminSessionClient: async () => db },
      "./demo-mode": { canUseAdminDemo: () => false }, "./demo/session": { readDemoRole: async () => null },
    });
  };
  await assert.rejects(makeAuth({ user: null }).requireStaff(), (error) => error.destination === "/admin/login");
  await assert.rejects(makeAuth({ user: { id: "staff" }, role: "staff", profile: null }).requireStaff(), (error) => error.destination === "/admin/no-access");
  await assert.rejects(makeAuth({ user: { id: "inactive" }, role: "staff", profile: "staff", active: false }).requireStaff(), (error) => error.destination === "/admin/no-access");
  await assert.rejects(makeAuth({ user: { id: "staff" }, role: "staff", profile: "staff" }).requireOwner(), (error) => error.destination === "/admin/no-access");
  assert.equal((await makeAuth({ user: { id: "owner" }, role: "owner", profile: "owner" }).requireOwner()).role, "owner");
});

test("admin nav filters owner-only links from staff", () => {
  const nav = loadTs("lib/admin/nav.ts");
  const staff = nav.filterAdminNav("staff");
  const owner = nav.filterAdminNav("owner");
  assert.deepEqual(staff.map((item) => item.href), ["/admin", "/admin/bookings", "/admin/manifest", "/admin/trips", "/admin/departures", "/admin/reviews"]);
  assert.ok(staff.every((item) => item.role === "staff"));
  assert.deepEqual(owner, nav.adminNav);
  for (const href of ["/admin/catalog/destinations", "/admin/catalog/types", "/admin/catalog/pickups", "/admin/offers", "/admin/inquiries", "/admin/content/blog", "/admin/content/faqs", "/admin/content/pages", "/admin/content/navigation", "/admin/content/announcement", "/admin/content/media", "/admin/reports", "/admin/settings/templates"]) assert.ok(nav.adminNav.some((item) => item.href === href && item.role === "owner"), href);
});

test("admin source and uploads use cookie-session client and deny writes in DEMO", () => {
  assert.match(read("lib/admin/source.ts"), /createAdminSessionClient/);
  assert.doesNotMatch(read("lib/admin/source.ts"), /createServiceRoleClient|SERVICE_ROLE_KEY/);
  assert.match(read("lib/admin/action.ts"), /identity\.mode === "demo"/);
  assert.match(read("lib/admin/action.ts"), /demoReadOnly/);
  assert.match(read("lib/admin/media-actions.ts"), /validImage\(bytes, file\.type\)/);
  assert.match(read("lib/admin/media-actions.ts"), /identity\.role === "staff" && segments\[0\] !== "trips"/);
});

test("adminAction validates, guards roles, blocks DEMO writes and revalidates configured paths", async () => {
  const common = readJson("messages/admin/common.json");
  const paths = [];
  let calls = 0;
  const liveIdentity = { mode: "live", role: "staff", user: { id: "staff-id" } };
  const actionModule = loadTs("lib/admin/action.ts", {
    "server-only": {}, "next/cache": { revalidatePath: (path) => paths.push(path) },
    "./auth": { requireStaff: async () => liveIdentity, requireOwner: async () => ({ ...liveIdentity, role: "owner" }) },
    "../../messages/admin/common.json": common,
  });
  const { z } = require("zod");
  const handler = actionModule.adminAction({ schema: z.object({ id: z.string() }), role: "staff", paths: ["/admin/trips"], publicPaths: ["/trips"], handler: async (input, ctx) => { calls++; return `${ctx.role}:${input.id}`; } });
  assert.deepEqual(await handler({ id: "a" }), { ok: true, data: "staff:a" });
  assert.deepEqual(paths.sort(), ["/admin", "/admin/trips", "/trips"]);
  assert.equal((await handler({})).code, "invalid_request");
  const demo = actionModule.adminAction({ schema: z.object({ id: z.string() }), role: "staff", handler: async () => { calls++; } }, { requireStaff: async () => ({ mode: "demo", role: "staff" }), requireOwner: async () => ({ mode: "demo", role: "owner" }), revalidatePath: () => assert.fail("demo must not revalidate") });
  const result = await demo({ id: "x" });
  assert.equal(result.code, "demo_read_only");
  assert.equal(result.error, common.demoReadOnly);
  assert.equal(calls, 1);
});

test("admin actions map SQL machine codes and revalidate declared paths", () => {
  const action = read("lib/admin/action.ts");
  for (const code of ["forbidden", "invalid_transition", "not_enough_seats", "capacity_below_reserved", "departure_has_bookings"]) assert.match(action, new RegExp(`${code}:`));
  assert.match(action, /options\.publicPaths/);
  assert.match(action, /options\.paths/);
});

test("request config message merge places module dictionaries under Admin", () => {
  const loaded = loadTs("i18n/request.ts", {
    "next-intl": { hasLocale: () => true }, "next-intl/server": { getRequestConfig: (callback) => callback },
    "next/headers": { headers: async () => new Headers() }, "./routing": { routing: { locales: ["ar", "en"], defaultLocale: "ar" } },
    "../lib/public/repository": { getPublicCatalog: async () => ({}) }, "../lib/content/ui-copy": { resolveUiCopy: (messages) => ({ messages }) },
  });
  const merged = loaded.mergeAdminMessages({ Admin: { original: "base" } }, { shell: { title: "title" } });
  assert.deepEqual(merged.Admin, { original: "base", shell: { title: "title" } });
});

test("request config merges all Arabic-only admin modules under Admin", () => {
  const code = read("i18n/request.ts");
  for (const name of ["shell", "common", "dashboard", "bookings", "manifest", "trips", "departures", "catalog", "offers", "reviews", "inquiries", "content", "reports", "settings", "users", "demo"]) assert.ok(code.includes(`"${name}"`), name);
  assert.match(code, /Admin:\s*\{/);
});

test("live staff guards and all required placeholders exist", () => {
  assert.match(read("lib/admin/auth.ts"), /current_app_role/);
  assert.match(read("lib/admin/auth.ts"), /is_active/);
  assert.match(read("app/admin/(panel)/[...slug]/page.tsx"), /requireOwner/);
  assert.equal(readJson("messages/admin/common.json").creating, "قيد الإنشاء");
});
