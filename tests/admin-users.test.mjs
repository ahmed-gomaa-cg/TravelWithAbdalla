import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, resolve } from "node:path";
import ts from "typescript";
import { listFiles } from "./helpers.mjs";

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, "..");
const readText = (path) => readFileSync(resolve(root, path), "utf8");
const copy = JSON.parse(readText("messages/admin/users.json"));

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

const model = loader()("lib/admin/users/model.ts");
const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const lastOwnerError = { code: "23514", message: "the last active owner cannot be removed, deactivated or demoted" };

test("invite input is normalised and validated; roles are only owner or staff", () => {
  const ok = model.inviteSchema.safeParse({ email: "  New.Person@Example.COM ", displayName: "  Sara  ", role: "staff" });
  assert.equal(ok.success, true);
  assert.deepEqual(ok.data, { email: "new.person@example.com", displayName: "Sara", role: "staff" });
  for (const bad of [{ email: "nope", displayName: "x", role: "staff" }, { email: "a@b.co", displayName: "", role: "staff" }, { email: "a@b.co", displayName: "x", role: "admin" }, { email: "a@b.co", displayName: "x".repeat(101), role: "owner" }, { email: "a@b.co", displayName: "x" }]) {
    assert.equal(model.inviteSchema.safeParse(bad).success, false, JSON.stringify(bad));
  }
  assert.deepEqual([...model.userRoles], ["owner", "staff"]);
});

test("the last-owner guard error and Auth failures map to stable codes with clear Arabic messages", () => {
  assert.deepEqual(model.classifyProfileError(lastOwnerError), { code: "last_owner" });
  const other = { code: "23514", message: "profiles.id is immutable" };
  assert.equal(model.classifyProfileError(other), other, "other check violations are left to the shared mapping");
  assert.equal(model.classifyProfileError(null), null);

  assert.deepEqual(model.classifyAuthError({ code: "email_exists", status: 422 }), { code: "user_exists" });
  assert.deepEqual(model.classifyAuthError({ message: "A user with this email address has already been registered" }), { code: "user_exists" });
  assert.deepEqual(model.classifyAuthError({ status: 429 }), { code: "rate_limited" });
  assert.deepEqual(model.classifyAuthError({ name: "SupabaseNotConfiguredError" }), { code: "not_configured" });
  assert.deepEqual(model.classifyAuthError(new Error("boom")), { code: "invite_failed" });
  assert.deepEqual(model.classifyAuthError(null), { code: "invite_failed" });

  for (const [code, key] of Object.entries(model.userErrorKeys)) {
    assert.ok(copy.errors[key], `${code} has an Arabic message`);
    assert.match(copy.errors[key], /[\u0600-\u06ff]/);
    assert.deepEqual(model.localizeUserError({ ok: false, code, error: "generic" }, copy.errors), { ok: false, code, error: copy.errors[key] });
  }
  assert.match(copy.errors.lastOwner, /آخر مالك/);
  assert.deepEqual(model.localizeUserError({ ok: false, code: "23505", error: "dup" }, copy.errors), { ok: false, code: "23505", error: "dup" });
  const success = { ok: true, data: 1 };
  assert.equal(model.localizeUserError(success, copy.errors), success);
});

function inviteHarness({ identity = { mode: "live", role: "owner", user: { id: OWNER_ID } }, requireOwnerError = null, inviteResult, profileError = null, serviceError = null } = {}) {
  const log = { service: 0, invites: [], inserts: [], deleted: [], lookups: [] };
  const created = new Date().toISOString();
  const admin = {
    auth: {
      admin: {
        inviteUserByEmail: async (email, options) => { log.invites.push({ email, options }); return inviteResult ?? { data: { user: { id: OTHER_ID, created_at: created } }, error: null }; },
        deleteUser: async (id) => { log.deleted.push(id); return { error: null }; },
        getUserById: async (id) => { log.lookups.push(id); if (id === "bad") throw new Error("lookup failed"); return { data: { user: { email: `${id.slice(0, 4)}@example.invalid` } }, error: null }; },
      },
    },
  };
  const session = { from: (table) => ({ insert: async (row) => { log.inserts.push({ table, row }); return { error: profileError }; } }) };
  const load = loader({
    "../auth": { requireOwner: async () => { if (requireOwnerError) throw requireOwnerError; return identity; } },
    "../../supabase/admin-session": { createAdminSessionClient: async () => session },
    "../../supabase/server": { createServiceRoleClient: () => { log.service++; if (serviceError) throw serviceError; return admin; } },
  });
  return { invite: load("lib/admin/users/invite.server.ts"), log };
}
const validInvite = { email: "Sara@Example.com", displayName: "Sara", role: "staff" };

test("the invite module refuses staff, DEMO and signed-out callers before any elevated client exists", async () => {
  for (const identity of [{ mode: "live", role: "staff", user: { id: OTHER_ID } }, { mode: "demo", role: "owner", user: { id: "demo" } }]) {
    const h = inviteHarness({ identity });
    await assert.rejects(h.invite.inviteStaffUser(validInvite), (error) => error.code === "forbidden");
    await assert.rejects(h.invite.getUserEmails([OWNER_ID]), (error) => error.code === "forbidden");
    assert.equal(h.log.service, 0, "no elevated client for a non-owner");
    assert.equal(h.log.invites.length + h.log.inserts.length + h.log.lookups.length, 0);
  }
  const redirect = Object.assign(new Error("redirect"), { digest: "NEXT_REDIRECT;replace;/admin/no-access" });
  const h = inviteHarness({ requireOwnerError: redirect });
  await assert.rejects(h.invite.inviteStaffUser(validInvite), (error) => error === redirect);
  await assert.rejects(h.invite.getUserEmails([OWNER_ID]), (error) => error === redirect);
  assert.equal(h.log.service, 0);
});

test("an owner invite goes through Auth Admin, then creates the profile row with the owner's own session", async () => {
  const h = inviteHarness();
  const result = await h.invite.inviteStaffUser(validInvite);
  assert.deepEqual(result, { id: OTHER_ID, email: "sara@example.com" });
  assert.equal(h.log.invites.length, 1);
  assert.equal(h.log.invites[0].email, "sara@example.com");
  assert.match(h.log.invites[0].options.redirectTo, /\/admin\/auth\/callback\?next=\/admin\/set-password$/);
  assert.deepEqual(h.log.invites[0].options.data, { display_name: "Sara" });
  assert.deepEqual(h.log.inserts, [{ table: "profiles", row: { id: OTHER_ID, role: "staff", display_name: "Sara", is_active: true } }]);
  // The redirect URL legitimately names the /admin/set-password page; no password value is ever handled here.
  assert.equal(JSON.stringify({ ...h.log, invites: h.log.invites.map(({ email, options }) => ({ email, data: options.data })) }).match(/password/i), null, "no password is ever handled");
});

test("invite failures: invalid input, existing user, rate limit and a missing server key", async () => {
  let h = inviteHarness();
  await assert.rejects(h.invite.inviteStaffUser({ email: "bad", displayName: "x", role: "staff" }), (error) => error.code === "invalid_request");
  assert.equal(h.log.service, 0, "invalid input never reaches Auth");

  h = inviteHarness({ inviteResult: { data: { user: null }, error: { code: "email_exists", status: 422 } } });
  await assert.rejects(h.invite.inviteStaffUser(validInvite), (error) => error.code === "user_exists");
  assert.equal(h.log.inserts.length, 0, "no profile when the invite failed");

  h = inviteHarness({ inviteResult: { data: { user: null }, error: { status: 429 } } });
  await assert.rejects(h.invite.inviteStaffUser(validInvite), (error) => error.code === "rate_limited");

  h = inviteHarness({ serviceError: Object.assign(new Error("missing key"), { name: "SupabaseNotConfiguredError" }) });
  await assert.rejects(h.invite.inviteStaffUser(validInvite), (error) => error.code === "not_configured");
});

test("a failed profile insert removes only the auth user this call just created", async () => {
  let h = inviteHarness({ profileError: { code: "23505", message: "duplicate" } });
  await assert.rejects(h.invite.inviteStaffUser(validInvite), (error) => error.code === "23505");
  assert.deepEqual(h.log.deleted, [OTHER_ID]);

  h = inviteHarness({ profileError: { code: "42501" }, inviteResult: { data: { user: { id: OTHER_ID, created_at: "2020-01-01T00:00:00Z" } }, error: null } });
  await assert.rejects(h.invite.inviteStaffUser(validInvite), (error) => error.code === "42501");
  assert.deepEqual(h.log.deleted, [], "an older, pre-existing auth user is never deleted");
});

test("emails are read server-side per profile id; failed lookups are simply missing", async () => {
  const h = inviteHarness();
  const emails = await h.invite.getUserEmails([OWNER_ID, OTHER_ID, "bad"]);
  assert.deepEqual(emails, { [OWNER_ID]: "1111@example.invalid", [OTHER_ID]: "2222@example.invalid" });
  assert.deepEqual(h.log.lookups.sort(), [OWNER_ID, OTHER_ID, "bad"].sort());
  const empty = inviteHarness();
  assert.deepEqual(await empty.invite.getUserEmails([]), {});
  assert.equal(empty.log.service, 0);
  const unconfigured = inviteHarness({ serviceError: new Error("no key") });
  assert.deepEqual(await unconfigured.invite.getUserEmails([OWNER_ID]), {}, "the list still renders without emails");
});

function actionsHarness({ mode = "live", rowError = null } = {}) {
  const calls = [];
  const paths = [];
  const chain = (record) => {
    const query = { eq: (column, value) => { record.where = { column, value }; return query; }, select: () => query, single: async () => ({ data: { id: record.where?.value }, error: rowError }) };
    return query;
  };
  const db = { from: (table) => ({ update: (values) => { const record = { table, values }; calls.push(record); return chain(record); } }) };
  const identity = { mode, role: "owner", user: { id: OWNER_ID } };
  const requireOwner = async () => identity;
  const base = loader({ "next/cache": { revalidatePath: (path) => paths.push(path) }, "./auth": { requireOwner, requireStaff: requireOwner } });
  const invited = [];
  const overrides = {
    "@/lib/admin/action": base("lib/admin/action.ts"),
    "@/lib/admin/auth": { requireOwner },
    "@/lib/supabase/admin-session": { createAdminSessionClient: async () => db },
    "@/lib/admin/users/invite.server": { inviteStaffUser: async (input) => { invited.push(input); return { id: OTHER_ID, email: input.email }; } },
    "@/lib/admin/users/model": base("lib/admin/users/model.ts"),
    "@/messages/admin/users.json": copy,
  };
  return { actions: loader(overrides)("lib/admin/users/actions.ts"), calls, paths, invited };
}

test("changing a role or status updates the profile with the owner session and reports the last-owner guard clearly", async () => {
  const h = actionsHarness();
  assert.equal((await h.actions.setUserRole({ id: OTHER_ID, role: "owner" })).ok, true);
  assert.deepEqual(h.calls[0], { table: "profiles", values: { role: "owner" }, where: { column: "id", value: OTHER_ID } });
  assert.equal((await h.actions.setUserActive({ id: OTHER_ID, active: false })).ok, true);
  assert.deepEqual(h.calls[1].values, { is_active: false });
  assert.ok(h.paths.includes("/admin/users"));

  const guarded = actionsHarness({ rowError: lastOwnerError });
  for (const result of [await guarded.actions.setUserRole({ id: OTHER_ID, role: "staff" }), await guarded.actions.setUserActive({ id: OTHER_ID, active: false })]) {
    assert.equal(result.ok, false);
    assert.equal(result.code, "last_owner");
    assert.equal(result.error, copy.errors.lastOwner);
  }
});

test("a user cannot deactivate themselves, but can be reactivated, and ids/roles are validated", async () => {
  const h = actionsHarness();
  const self = await h.actions.setUserActive({ id: OWNER_ID, active: false });
  assert.equal(self.ok, false);
  assert.equal(self.code, "self_deactivate");
  assert.equal(self.error, copy.errors.selfDeactivate);
  assert.equal(h.calls.length, 0, "refused before any write");
  assert.equal((await h.actions.setUserActive({ id: OWNER_ID, active: true })).ok, true);
  for (const input of [{ id: "not-a-uuid", role: "staff" }, { id: OTHER_ID, role: "superuser" }, { id: OTHER_ID }]) assert.equal((await h.actions.setUserRole(input)).ok, false, JSON.stringify(input));
  assert.equal(h.calls.length, 1);
});

test("invites reach the invite module only after validation; all user writes are read-only in DEMO", async () => {
  const h = actionsHarness();
  assert.equal((await h.actions.inviteUser(validInvite)).ok, true);
  assert.deepEqual(h.invited, [{ email: "sara@example.com", displayName: "Sara", role: "staff" }]);
  assert.equal((await h.actions.inviteUser({ email: "bad", displayName: "x", role: "staff" })).ok, false);
  assert.equal(h.invited.length, 1);

  const demo = actionsHarness({ mode: "demo" });
  for (const [name, input] of [["inviteUser", validInvite], ["setUserRole", { id: OTHER_ID, role: "staff" }], ["setUserActive", { id: OTHER_ID, active: false }]]) {
    assert.equal((await demo.actions[name](input)).code, "demo_read_only", name);
  }
  assert.equal(demo.invited.length + demo.calls.length + demo.paths.length, 0);
});

test("the elevated Auth Admin client lives in one file; everything else in this module uses the owner session", () => {
  const files = listFiles(["lib/admin/users", "components/admin/users", "app/admin/(panel)/users", "lib/admin/demo"], [".ts", ".tsx"]).filter((file) => !file.includes("/demo/") || file.endsWith("settings.ts"));
  assert.ok(files.includes("lib/admin/users/invite.server.ts"));
  for (const file of files) {
    const code = readText(file);
    if (file === "lib/admin/users/invite.server.ts") {
      assert.match(code, /^import "server-only";/m);
      assert.match(code, /createServiceRoleClient/);
      assert.ok(code.indexOf("requireOwner()") < code.indexOf("createServiceRoleClient()"), "the owner check precedes the elevated client");
      assert.equal((code.match(/createServiceRoleClient\(\)/g) ?? []).length, 2, "only invite and the email lookup use it");
    } else assert.doesNotMatch(code, /createServiceRoleClient|SERVICE_ROLE/i, file);
    assert.doesNotMatch(code, /password/i, `${file}: no password handling in the app`);
  }
  assert.match(readText("lib/admin/users/data.ts"), /^import "server-only";/m);
  assert.match(readText("lib/admin/users/data.ts"), /getUserEmails/);
});

test("users screen is owner-only, Arabic-only and shows fictional users in DEMO", () => {
  const page = readText("app/admin/(panel)/users/page.tsx");
  assert.match(page, /await requireOwner\(\)/);
  for (const file of ["app/admin/(panel)/users/page.tsx", "components/admin/users/UsersForms.tsx", "lib/admin/demo/settings.ts", "lib/admin/users/model.ts"]) assert.doesNotMatch(readText(file), /[\u0600-\u06ff]/, file);
  const demo = loader()("lib/admin/demo/settings.ts").demoUsers;
  assert.ok(demo.length >= 3);
  assert.ok(demo.some((user) => user.role === "owner") && demo.some((user) => user.role === "staff") && demo.some((user) => !user.is_active));
  assert.equal(demo.filter((user) => user.self).length, 1);
  assert.ok(demo.every((user) => user.email.endsWith("@example.invalid")));
  const forms = readText("components/admin/users/UsersForms.tsx");
  assert.match(forms, /disabled=\{busy \|\| self\}/, "the self-deactivate button is disabled");
  assert.match(forms, /ConfirmButton/);
});
