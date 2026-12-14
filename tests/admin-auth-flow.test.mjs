import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, resolve } from "node:path";
import ts from "typescript";
import { listFiles } from "./helpers.mjs";
import { runReactBrowserTest } from "./react-browser-harness.mjs";

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, "..");
const readText = (path) => readFileSync(resolve(root, path), "utf8");
const shell = JSON.parse(readText("messages/admin/shell.json"));

function loader(overrides = {}) {
  const cache = new Map();
  return function load(path) {
    const filename = resolve(root, path);
    if (cache.has(filename)) return cache.get(filename);
    const out = { exports: {} };
    cache.set(filename, out.exports);
    const code = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    const local = (name) => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (name === "server-only") return {};
      if (name.startsWith("@/") || name.startsWith(".")) {
        const target = name.startsWith("@/") ? resolve(root, name.slice(2)) : resolve(dirname(filename), name);
        return extname(target) === ".json" ? JSON.parse(readFileSync(target, "utf8")) : load(extname(target) ? target : `${target}.ts`);
      }
      return require(name);
    };
    new Function("require", "module", "exports", code)(local, out, out.exports);
    cache.set(filename, out.exports);
    return out.exports;
  };
}

const load = loader();
const { safeAdminNext } = load("lib/admin/auth-flow/safe-next.ts");
const { confirmLink } = load("lib/admin/auth-flow/confirm.ts");
const { validateNewPassword, mapUpdatePasswordError } = load("lib/admin/auth-flow/password.ts");
const { performSetPassword } = load("lib/admin/auth-flow/set-password.ts");
const { requestPasswordReset } = load("lib/admin/auth-flow/forgot.ts");
const { callbackRedirectUrl, confirmRedirectUrl, siteUrl } = load("lib/admin/auth-flow/urls.ts");
const { completeAdminAuthCallback } = load("lib/admin/auth-flow/callback.ts");
const { adminCallbackBrowserScript } = load("lib/admin/auth-flow/callback-browser.ts");

const arabic = /[\u0600-\u06ff]/;
const SECRET = "correct horse battery staple 42";

test("safe next accepts only internal /admin paths", () => {
  assert.equal(safeAdminNext("/admin/set-password"), "/admin/set-password");
  assert.equal(safeAdminNext("/admin"), "/admin");
  assert.equal(safeAdminNext("/admin/bookings?status=pending"), "/admin/bookings?status=pending");
  assert.equal(safeAdminNext("/admin/users#x"), "/admin/users", "fragments are dropped");
  const bad = [
    "https://evil.example/admin/x", "http://evil.example", "//evil.example/admin", "//admin/x", "///evil.example", "/\\evil.example", "\\\\evil.example", "/admin\\..\\evil",
    "/admin/..%2f..%2fevil", "/admin/%5cevil", "/admin/../evil", "/admin/%2e%2e/evil", "/administrator", "/adminx/y", "/", "/login", "admin/x", "javascript:alert(1)", "/admin/\nx", "/admin/\u0000", "",
    " /admin", "/admin/" + "a".repeat(600),
  ];
  for (const value of bad) assert.equal(safeAdminNext(value), "/admin/set-password", JSON.stringify(value).slice(0, 60));
  for (const value of [undefined, null, 12, {}, ["/admin"]]) assert.equal(safeAdminNext(value), "/admin/set-password");
  assert.equal(safeAdminNext("https://evil.example", "/admin"), "/admin", "the fallback is configurable");
});

function confirmHarness({ isDemo = false, verifyError = null, throws = false, clientError = null } = {}) {
  const log = { clients: 0, verified: [] };
  const deps = {
    isDemo,
    createClient: async () => {
      log.clients++;
      if (clientError) throw clientError;
      return { auth: { verifyOtp: async (params) => { log.verified.push(params); if (throws) throw new Error("network"); return { error: verifyError }; } } };
    },
  };
  return { log, run: (query) => confirmLink(`https://site.example/admin/auth/confirm?${query}`, deps) };
}
const where = (response) => new URL(response.headers.get("location")).pathname + new URL(response.headers.get("location")).search;

test("confirm: a valid invite or recovery token is verified on the cookie-session client, then redirects to the safe next", async () => {
  for (const type of ["invite", "recovery"]) {
    const h = confirmHarness();
    const response = await h.run(`token_hash=abc123&type=${type}&next=/admin/set-password`);
    assert.equal(response.status, 303);
    assert.equal(where(response), "/admin/set-password");
    assert.equal(new URL(response.headers.get("location")).origin, "https://site.example");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(h.log.verified, [{ type, token_hash: "abc123" }]);
  }
  const noNext = await confirmHarness().run("token_hash=abc&type=recovery");
  assert.equal(where(noNext), "/admin/set-password", "recovery without next still ends on set-password");
  const email = await confirmHarness().run("token_hash=abc&type=email");
  assert.equal(where(email), "/admin");
});

test("confirm: an unsafe next never leaves the admin area", async () => {
  for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "/admin/../evil", "javascript:alert(1)"]) {
    const response = await confirmHarness().run(`token_hash=abc&type=invite&next=${encodeURIComponent(next)}`);
    assert.equal(where(response), "/admin/set-password", next);
    assert.equal(new URL(response.headers.get("location")).origin, "https://site.example");
  }
});

test("confirm: every failure lands on the login page with error=link and echoes nothing", async () => {
  const cases = [
    ["rejected token", confirmHarness({ verifyError: { status: 403, message: "Email link is invalid or has expired" } }), "token_hash=bogus&type=invite"],
    ["verify throws", confirmHarness({ throws: true }), "token_hash=bogus&type=recovery"],
    ["not configured", confirmHarness({ clientError: new Error("Supabase is not configured") }), "token_hash=bogus&type=invite"],
    ["missing token", confirmHarness(), "type=invite"],
    ["missing type", confirmHarness(), "token_hash=abc"],
    ["unsupported type", confirmHarness(), "token_hash=abc&type=signup"],
    ["magiclink type", confirmHarness(), "token_hash=abc&type=magiclink"],
    ["oversized token", confirmHarness(), `token_hash=${"a".repeat(600)}&type=invite`],
  ];
  for (const [name, h, query] of cases) {
    const response = await h.run(query);
    assert.equal(response.status, 303, name);
    assert.equal(where(response), "/admin/login?error=link", name);
    assert.doesNotMatch(response.headers.get("location"), /bogus|abc/, name);
  }
  const missing = confirmHarness();
  await missing.run("type=invite");
  assert.equal(missing.log.clients, 0, "no client is created without a token");
});

test("confirm: DEMO never verifies anything and returns to the login page with the preview message", async () => {
  const h = confirmHarness({ isDemo: true });
  const response = await h.run("token_hash=abc&type=invite&next=/admin/set-password");
  assert.equal(where(response), "/admin/login?error=preview");
  assert.equal(h.log.clients, 0);
  assert.deepEqual(h.log.verified, []);
});

test("the confirm route is a GET-only handler wired to the cookie-session client and the demo switch", async () => {
  assert.ok(existsSync(resolve(root, "app/admin/auth/confirm/route.ts")));
  const source = readText("app/admin/auth/confirm/route.ts");
  assert.deepEqual([...source.matchAll(/export (?:async )?function (\w+)/g)].map((m) => m[1]), ["GET"]);
  const previous = { ...process.env };
  try {
    for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "VERCEL_ENV"]) delete process.env[name];
    let created = 0;
    const route = loader({ "@/lib/supabase/admin-session": { createAdminSessionClient: async () => { created++; throw new Error("must not be called in DEMO"); } } })("app/admin/auth/confirm/route.ts");
    const response = await route.GET(new Request("http://localhost:3000/admin/auth/confirm?token_hash=bogus&type=invite&next=/admin/set-password"));
    assert.equal(where(response), "/admin/login?error=preview");
    assert.equal(created, 0);
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "a".repeat(40);
    const live = await route.GET(new Request("http://localhost:3000/admin/auth/confirm?token_hash=bogus&type=invite"));
    assert.equal(where(live), "/admin/login?error=link", "a failing live verification is the link error");
    assert.equal(created, 1);
  } finally {
    for (const name of Object.keys(process.env)) if (!(name in previous)) delete process.env[name];
    Object.assign(process.env, previous);
  }
});

function callbackHarness({ isDemo = false, currentUser = null, verifiedUser = { id: "user-1", email: "recipient@example.com" }, setError = null, exchangeError = null, redirectType = "recovery", role = "staff", profile = { role: "staff", is_active: true }, profileError = null, roleError = null, throws = false } = {}) {
  const log = { clients: 0, getUsers: 0, sessions: [], exchanges: [], profiles: [], rpcs: [] };
  const deps = {
    isDemo,
    createClient: async () => {
      log.clients++;
      if (throws) throw new Error("private callback failure");
      return {
        auth: {
          getUser: async () => {
            log.getUsers++;
            return { data: { user: log.getUsers === 1 ? currentUser : verifiedUser }, error: log.getUsers === 1 ? null : verifiedUser ? null : { status: 401 } };
          },
          setSession: async (tokens) => { log.sessions.push(tokens); return { error: setError }; },
          exchangeCodeForSession: async (code, options) => { log.exchanges.push({ code, options }); return { data: { redirectType }, error: exchangeError }; },
        },
        rpc: async (name) => { log.rpcs.push(name); return { data: role, error: roleError }; },
        from: () => ({ select: () => ({ eq: (_field, id) => ({ maybeSingle: async () => { log.profiles.push(id); return { data: profile, error: profileError }; } }) }) }),
      };
    },
  };
  return { log, run: (payload) => completeAdminAuthCallback(payload, deps) };
}

test("default implicit invite and recovery callbacks validate with Auth, then enforce the active profile gate", async () => {
  for (const type of ["invite", "recovery"]) {
    const h = callbackHarness();
    const result = await h.run({ kind: "implicit", accessToken: `access-${type}`, refreshToken: `refresh-${type}`, type, email: "Recipient@Example.com", next: "/admin/set-password" });
    assert.deepEqual(result, { ok: true, next: "/admin/set-password" });
    assert.deepEqual(h.log.sessions, [{ access_token: `access-${type}`, refresh_token: `refresh-${type}` }]);
    assert.equal(h.log.getUsers, 2, "the incoming session is checked before replacement and the new token is verified afterwards");
    assert.deepEqual(h.log.rpcs, ["current_app_role"]);
    assert.deepEqual(h.log.profiles, ["user-1"]);
  }
});

test("PKCE callback exchanges only a recovery code and passes the correlated flow id", async () => {
  const h = callbackHarness();
  const result = await h.run({ kind: "pkce", code: "single-use-code", flowId: "flow_id-12345678", next: "/admin/set-password" });
  assert.deepEqual(result, { ok: true, next: "/admin/set-password" });
  assert.deepEqual(h.log.exchanges, [{ code: "single-use-code", options: { flowId: "flow_id-12345678" } }]);
  assert.deepEqual(h.log.sessions, []);

  for (const options of [
    { exchangeError: { code: "pkce_verifier_missing" } },
    { exchangeError: { code: "otp_expired" } },
    { redirectType: null },
    { redirectType: "invite" },
  ]) {
    const failed = callbackHarness(options);
    assert.deepEqual(await failed.run({ kind: "pkce", code: "expired-code" }), { ok: false, error: "link" });
    assert.equal(failed.log.profiles.length, 0);
  }
});

test("callback fails closed for malformed, partial, mixed, duplicate-shaped and unknown inputs", async () => {
  const malformed = [
    null, {}, { kind: "error", detail: "private" },
    { kind: "implicit", accessToken: "a", type: "invite" },
    { kind: "implicit", accessToken: "a", refreshToken: "r", type: "signup" },
    { kind: "implicit", accessToken: "a", refreshToken: "r", type: "invite", code: "mixed" },
    { kind: "implicit", accessToken: "a".repeat(8193), refreshToken: "r", type: "invite" },
    { kind: "pkce" }, { kind: "pkce", code: "" },
    { kind: "pkce", code: "x", flowId: "short" },
    { kind: "pkce", code: "x", accessToken: "mixed" },
  ];
  for (const payload of malformed) {
    const h = callbackHarness();
    assert.deepEqual(await h.run(payload), { ok: false, error: "link" });
    assert.equal(h.log.clients, 0, JSON.stringify(payload));
  }
});

test("callback refuses session replacement and never grants inactive or mismatched profiles", async () => {
  const signedIn = callbackHarness({ currentUser: { id: "owner-already-here" } });
  assert.deepEqual(await signedIn.run({ kind: "implicit", accessToken: "new", refreshToken: "new-r", type: "invite", email: "recipient@example.com" }), { ok: false, error: "link" });
  assert.deepEqual(signedIn.log.sessions, []);

  const wrongRecipient = callbackHarness();
  assert.deepEqual(await wrongRecipient.run({ kind: "implicit", accessToken: "a", refreshToken: "r", type: "invite", email: "attacker@example.com" }), { ok: false, error: "link" });
  assert.equal(wrongRecipient.log.profiles.length, 0, "a mismatched recipient never reaches the profile gate");

  for (const options of [
    { profile: { role: "staff", is_active: false } },
    { profile: { role: "owner", is_active: true }, role: "staff" },
    { profile: null },
    { profileError: { status: 500 } },
    { roleError: { status: 500 } },
    { verifiedUser: null },
  ]) {
    const h = callbackHarness(options);
    assert.deepEqual(await h.run({ kind: "implicit", accessToken: "a", refreshToken: "r", type: "recovery", email: "recipient@example.com" }), { ok: false, error: "link" });
  }
});

test("callback DEMO and exceptions reveal only generic outcomes and never touch Auth in DEMO", async () => {
  const demo = callbackHarness({ isDemo: true });
  assert.deepEqual(await demo.run({ kind: "implicit", accessToken: SECRET, refreshToken: SECRET, type: "invite", email: "recipient@example.com" }), { ok: false, error: "preview" });
  assert.equal(demo.log.clients, 0);
  const broken = callbackHarness({ throws: true });
  const result = await broken.run({ kind: "pkce", code: SECRET });
  assert.deepEqual(result, { ok: false, error: "link" });
  assert.ok(!JSON.stringify(result).includes(SECRET));
});

test("callback browser removes credentials first, posts strict payloads, and never persists tokens", async (t) => {
  const script = adminCallbackBrowserScript({ endpoint: "/admin/auth/callback" });
  assert.doesNotMatch(script, /callbackRuntime|\.toString\(\)|__name\b|__CALLBACK_OPTIONS__/, "the inline program must be standalone source, not a serialized bundled function");
  const result = await runReactBrowserTest({
    modules: {},
    testSource: `
      function expect(value,message){if(!value)throw new Error(message)}
      const requests=[];
      window.fetch=(input,init)=>{requests.push({input,init});return new Promise(()=>{})};
      localStorage.setItem("sentinel","local");sessionStorage.setItem("sentinel","session");
      const mount=document.createElement("div");document.body.appendChild(mount);
      const run=async(suffix,email)=>{
        mount.innerHTML='<form id="callback-email-form" hidden><input id="callback-email"><button type="submit">continue</button></form>';
        history.replaceState(null,"",location.pathname+suffix);(0,eval)(${JSON.stringify(script)});
        expect(location.search===""&&location.hash==="","callback credentials remained in URL before confirmation");
        const form=document.getElementById("callback-email-form");
        if(email!==undefined){
          expect(!form.hidden,"implicit callback did not show the recipient form");
          document.getElementById("callback-email").value=email;
          form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));
          await Promise.resolve();
        }else expect(form.hidden,"rejected or PKCE callback unexpectedly requested an e-mail");
        return JSON.parse(requests.at(-1).init.body)
      };
      for(const type of ["invite","recovery"]){
        for(const marker of ["","&sb="]){
          const body=await run("?next=/admin/set-password#access_token=access-"+type+"&refresh_token=refresh-"+type+"&type="+type+"&expires_in=3600&expires_at=2000000000&token_type=bearer"+marker,"recipient@example.com");
          expect(body.kind==="implicit"&&body.type===type,"implicit "+type+" was not posted");
          expect(body.email==="recipient@example.com","recipient confirmation was not posted");
          expect(body.accessToken==="access-"+type&&body.refreshToken==="refresh-"+type,"implicit tokens changed");
          expect(!Object.hasOwn(body,"sb"),"Supabase marker was sent to the server");
        }
      }
      const pkce=await run("?code=one-time-code&sb_flow_id=flow_id-12345678&next=/admin/set-password");
      expect(pkce.kind==="pkce"&&pkce.code==="one-time-code"&&pkce.flowId==="flow_id-12345678","PKCE payload was not posted");
      for(const suffix of [
        "#access_token=a&type=invite",
        "#access_token=a&refresh_token=r&type=signup",
        "?code=x#access_token=a&refresh_token=r&type=invite",
        "?code=x&code=y",
        "#access_token=a&refresh_token=r&type=invite&type=recovery",
        "#access_token="+"a".repeat(8193)+"&refresh_token=r&type=invite",
        "#access_token=a&refresh_token=r&type=invite&sb=&sb=",
        "#access_token=a&refresh_token=r&type=invite&sb=unexpected",
        "#access_token=a&refresh_token=r&type=invite&sb=&unknown=",
        "?sb=#access_token=a&refresh_token=r&type=invite&sb=",
        "?code=x&error=access_denied",
        "#error=access_denied&error_code=otp_expired&error_description=private&sb=",
        "?error=access_denied#access_token=a&refresh_token=r&type=invite&sb="
      ]){
        const body=await run(suffix);
        expect(body.kind==="error"&&Object.keys(body).length===1,"malformed callback was accepted or echoed details: "+suffix.slice(0,40));
      }
      expect(localStorage.length===1&&localStorage.getItem("sentinel")==="local","localStorage was modified");
      expect(sessionStorage.length===1&&sessionStorage.getItem("sentinel")==="session","sessionStorage was modified");
      expect(requests.every(({input,init})=>input==="/admin/auth/callback"&&init.method==="POST"&&init.credentials==="same-origin"),"callback did not use same-origin POST");
    `,
  });
  if (result.skipped) t.skip(result.reason);
});

test("callback route commits staged auth cookies only after successful validation", async () => {
  class FakeResponse {
    constructor(body, init = {}) { this.body = body; this.headers = new Headers(init.headers); this.cookies = { values: [], set: (...args) => this.cookies.values.push(args) }; }
    static json(value, init = {}) { const response = new FakeResponse(JSON.stringify(value), init); response.value = value; return response; }
  }
  let outcome = { ok: true, next: "/admin/set-password" };
  const route = loader({
    "next/server": { NextResponse: FakeResponse },
    "@/lib/admin/demo-mode": { canUseAdminDemo: () => false },
    "@/lib/admin/auth-flow/callback": { completeAdminAuthCallback: async (_payload, deps) => { await deps.createClient(); return outcome; } },
    "@/lib/supabase/admin-callback": { createAdminCallbackClient: (_cookies, stage) => { stage([{ name: "sb-session", value: "staged-secret", options: { httpOnly: true } }]); return {}; } },
  })("app/admin/auth/callback/route.ts");
  const request = (body = JSON.stringify({ kind: "error" })) => ({
    nextUrl: new URL("https://site.example/admin/auth/callback"),
    headers: new Headers({ origin: "https://site.example", "content-type": "application/json", "content-length": String(body.length), "sec-fetch-site": "same-origin" }),
    cookies: { get: (name) => name === "twa_admin_callback" ? { value: "a".repeat(32) } : undefined, getAll: () => [] },
    text: async () => body,
  });
  const success = await route.POST(request());
  assert.deepEqual(success.value, { redirect: "/admin/set-password" });
  assert.ok(success.cookies.values.some(([name]) => name === "sb-session"));

  outcome = { ok: false, error: "link" };
  const failure = await route.POST(request());
  assert.deepEqual(failure.value, { redirect: "/admin/login?error=link" });
  assert.ok(!failure.cookies.values.some(([name]) => name === "sb-session"), "a rejected callback committed a staged session");

  const crossSite = request();
  crossSite.headers.set("origin", "https://evil.example");
  const rejected = await route.POST(crossSite);
  assert.deepEqual(rejected.value, { redirect: "/admin/login?error=link" });
});

test("callback route is a resource-free no-referrer document and its client is anon-only", () => {
  const route = readText("app/admin/auth/callback/route.ts");
  assert.deepEqual([...route.matchAll(/export (?:async )?function (GET|POST)/g)].map((match) => match[1]), ["GET", "POST"]);
  assert.match(route, /default-src 'none'/);
  assert.match(route, /"referrer-policy": "no-referrer"/);
  assert.match(route, /origin === request\.nextUrl\.origin/);
  assert.match(route, /if \(result\.ok\)/);
  assert.doesNotMatch(route, /<script[^>]+src=/i);
  const client = readText("lib/supabase/admin-callback.ts");
  assert.match(client, /config\.anonKey/);
  assert.doesNotMatch(client, /service.role|SERVICE_ROLE|createServiceRoleClient/i);
  assert.match(readText("lib/supabase/admin-session.ts"), /appendPkceFlowIdToRedirects: true/);
});

test("callback keeps no-referrer and DENY after global headers without a locale redirect", async () => {
  const config = loader({ "next-intl/plugin": () => (value) => value })("next.config.ts").default;
  const rules = await config.headers();
  const callbackHeaders = new Headers();
  for (const rule of rules) {
    if (rule.source === "/:path*" || rule.source === "/admin/auth/callback") {
      for (const header of rule.headers) callbackHeaders.set(header.key, header.value);
    }
  }
  assert.equal(callbackHeaders.get("referrer-policy"), "no-referrer");
  assert.equal(callbackHeaders.get("x-frame-options"), "DENY");
  assert.equal(callbackHeaders.get("x-content-type-options"), "nosniff");
  assert.ok(rules.findIndex((rule) => rule.source === "/admin/auth/callback") > rules.findIndex((rule) => rule.source === "/:path*"));

  const proxy = readText("proxy.ts");
  assert.match(proxy, /pathname === "\/admin" \|\| request\.nextUrl\.pathname\.startsWith\("\/admin\/"\)/);
  assert.match(proxy, /return response;\s*}\s*const response = handleI18nRouting/);
});

test("password rules: at least 10 characters and a matching confirmation, nothing else", () => {
  assert.deepEqual(validateNewPassword("short", "short"), { error: shell.auth.tooShort });
  assert.deepEqual(validateNewPassword("123456789", "123456789"), { error: shell.auth.tooShort });
  assert.deepEqual(validateNewPassword("abcdefghij", "abcdefghik"), { error: shell.auth.mismatch });
  assert.equal(validateNewPassword("abcdefghij", "abcdefghij"), null, "no digit/symbol/case rule");
  assert.equal(validateNewPassword("كلمةمرور١٢٣", "كلمةمرور١٢٣"), null, "Arabic passwords are counted by characters");
  assert.equal(validateNewPassword("          ", "          "), null);
  assert.equal(mapUpdatePasswordError({ code: "weak_password" }).error, shell.auth.weak);
  assert.equal(mapUpdatePasswordError({ code: "same_password" }).error, shell.auth.same);
  assert.equal(mapUpdatePasswordError({ code: "session_not_found" }).error, shell.auth.expired);
  assert.equal(mapUpdatePasswordError({ status: 401 }).error, shell.auth.expired);
  assert.equal(mapUpdatePasswordError(new Error(SECRET)).error, shell.auth.failed);
  assert.equal(mapUpdatePasswordError(null).error, shell.auth.failed);
});

class Redirected extends Error { constructor(path) { super(`redirect:${path}`); this.path = path; } }
function setHarness({ authenticated = true, identity = { mode: "live" }, afterIdentity = identity, updateError = null, updateThrows = false } = {}) {
  const log = { updates: [], clients: 0, access: 0 };
  const deps = {
    getAccess: async () => { log.access++; return log.access === 1 || !log.updates.length ? { authenticated, identity } : { authenticated, identity: afterIdentity }; },
    createClient: async () => { log.clients++; return { auth: { updateUser: async (attributes) => { log.updates.push(attributes); if (updateThrows) throw new Error(`failed with ${attributes.password}`); return { error: updateError }; } } }; },
    redirect: (path) => { throw new Redirected(path); },
  };
  const form = (password, confirm = password) => { const data = new FormData(); data.set("password", password); data.set("confirm", confirm); return data; };
  return { log, form, run: (data) => performSetPassword(data, deps) };
}

test("set-password requires an authenticated session before anything else happens", async () => {
  const h = setHarness({ authenticated: false, identity: null });
  await assert.rejects(h.run(h.form(SECRET)), (error) => error instanceof Redirected && error.path === "/admin/login");
  assert.equal(h.log.clients, 0);
  assert.deepEqual(h.log.updates, []);
});

test("set-password validates with Arabic messages and never reaches Auth for invalid input", async () => {
  const h = setHarness();
  const short = await h.run(h.form("short"));
  assert.equal(short.error, shell.auth.tooShort);
  assert.match(short.error, arabic);
  assert.equal((await h.run(h.form(SECRET, `${SECRET}x`))).error, shell.auth.mismatch);
  assert.equal((await h.run(new FormData())).error, shell.auth.tooShort);
  assert.equal(h.log.clients, 0);
  assert.deepEqual(h.log.updates, []);
});

test("set-password updates the password on the session client and redirects by profile status", async () => {
  const active = setHarness({ identity: { mode: "live" } });
  await assert.rejects(active.run(active.form(SECRET)), (error) => error instanceof Redirected && error.path === "/admin");
  assert.deepEqual(active.log.updates, [{ password: SECRET }]);

  const noProfile = setHarness({ identity: null, afterIdentity: null });
  await assert.rejects(noProfile.run(noProfile.form(SECRET)), (error) => error instanceof Redirected && error.path === "/admin/no-access");
  assert.equal(noProfile.log.updates.length, 1, "a signed-in person without a profile can still set a password");
});

test("set-password failures are mapped to Arabic messages that never contain the password", async () => {
  for (const [updateError, expected] of [[{ code: "weak_password" }, shell.auth.weak], [{ code: "same_password" }, shell.auth.same], [{ code: "session_not_found", status: 403 }, shell.auth.expired], [{ message: `bad ${SECRET}` }, shell.auth.failed]]) {
    const h = setHarness({ updateError });
    const result = await h.run(h.form(SECRET));
    assert.deepEqual(result, { error: expected });
    assert.ok(!JSON.stringify(result).includes(SECRET));
  }
  const thrown = setHarness({ updateThrows: true });
  const result = await thrown.run(thrown.form(SECRET));
  assert.deepEqual(result, { error: shell.auth.failed });
});

test("set-password is a preview note in DEMO and never logs the password", async () => {
  const logged = [];
  const originals = {};
  for (const method of ["log", "info", "warn", "error", "debug"]) { originals[method] = console[method]; console[method] = (...args) => logged.push(args); }
  try {
    const demo = setHarness({ identity: { mode: "demo" } });
    assert.deepEqual(await demo.run(demo.form(SECRET)), { error: shell.auth.demo });
    assert.equal(demo.log.clients, 0);
    const failing = setHarness({ updateThrows: true });
    await failing.run(failing.form(SECRET));
    const ok = setHarness();
    await assert.rejects(ok.run(ok.form(SECRET)), Redirected);
  } finally {
    Object.assign(console, originals);
  }
  assert.ok(!JSON.stringify(logged).includes(SECRET));
  for (const file of listFiles(["lib/admin/auth-flow", "app/admin/set-password", "app/admin/auth", "app/admin/login"], [".ts", ".tsx"])) {
    assert.doesNotMatch(readText(file), /console\.|localStorage|sessionStorage/, `${file}: nothing is logged or stored`);
  }
});

function forgotHarness({ isDemo = false, knownEmails = ["owner@example.com"], throttled = false, authError = null, throws = false, throttleBroken = false } = {}) {
  const log = { sends: [], marks: 0, clients: 0 };
  const deps = {
    isDemo,
    createClient: async () => { log.clients++; return { auth: { resetPasswordForEmail: async (email, options) => { log.sends.push({ email, options, known: knownEmails.includes(email) }); if (throws) throw new Error("smtp down"); return { error: knownEmails.includes(email) ? authError : { code: "user_not_found", status: 400 } }; } } }; },
    throttle: { recentlySent: async () => { if (throttleBroken) throw new Error("cookies unavailable"); return throttled; }, markSent: async () => { log.marks++; } },
    redirectTo: undefined,
  };
  const form = (email) => { const data = new FormData(); if (email !== undefined) data.set("email", email); return data; };
  return { log, form, run: (email) => requestPasswordReset(form(email), deps) };
}

test("forgot password: the same neutral message for known, unknown, failing and throttled requests", async () => {
  const outcomes = [];
  for (const options of [{}, { authError: { status: 500 } }, { throws: true }, { throttled: true }, { throttleBroken: true }]) {
    const h = forgotHarness(options);
    outcomes.push(await h.run("owner@example.com"), await h.run("nobody@example.com"));
  }
  const neutral = { kind: "sent", message: shell.auth.forgotSent };
  for (const outcome of outcomes) assert.deepEqual(outcome, neutral);
  assert.match(neutral.message, arabic);
  assert.doesNotMatch(neutral.message, /غير مسجل|لا يوجد حساب|not found/i);
});

test("forgot password: sends the recovery redirect to the callback, throttles per session, and validates the address", async () => {
  const h = forgotHarness();
  await h.run("  Owner@Example.com ");
  assert.equal(h.log.sends.length, 1);
  assert.equal(h.log.sends[0].email, "Owner@Example.com");
  assert.equal(h.log.sends[0].options.redirectTo, confirmRedirectUrl());
  assert.match(h.log.sends[0].options.redirectTo, /\/admin\/auth\/callback\?next=\/admin\/set-password$/);
  assert.equal(h.log.marks, 1);

  const throttled = forgotHarness({ throttled: true });
  await throttled.run("owner@example.com");
  assert.deepEqual([throttled.log.sends.length, throttled.log.clients, throttled.log.marks], [0, 0, 0], "a throttled session sends nothing");

  for (const value of [undefined, "", "   ", "not-an-email", "a@b", "x".repeat(260) + "@example.com"]) {
    const bad = forgotHarness();
    const result = await bad.run(value);
    assert.deepEqual(result, { kind: "invalid", message: shell.auth.forgotInvalid }, String(value).slice(0, 20));
    assert.equal(bad.log.sends.length, 0);
  }

  const demo = forgotHarness({ isDemo: true });
  assert.deepEqual(await demo.run("owner@example.com"), { kind: "preview", message: shell.auth.forgotPreview });
  assert.deepEqual([demo.log.clients, demo.log.sends.length], [0, 0]);
});

test("redirect targets: default invite and reset links use the callback while the configured site stays authoritative", async () => {
  assert.equal(callbackRedirectUrl({ NEXT_PUBLIC_SITE_URL: "https://example.com/" }), "https://example.com/admin/auth/callback?next=/admin/set-password");
  assert.equal(confirmRedirectUrl({}), "http://localhost:3000/admin/auth/callback?next=/admin/set-password", "the old helper name remains a compatible alias");
  assert.equal(siteUrl({ NEXT_PUBLIC_SITE_URL: "  https://example.com//  " }), "https://example.com");
  const invite = readText("lib/admin/users/invite.server.ts");
  assert.match(invite, /callbackRedirectUrl\(process\.env\)/);
  assert.doesNotMatch(invite, /\/admin\/login/);
  const previous = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = "https://travel.example";
  try {
    const invited = [];
    const mod = loader({
      "../auth": { requireOwner: async () => ({ mode: "live", role: "owner", user: { id: "1" } }) },
      "../../supabase/admin-session": { createAdminSessionClient: async () => ({ from: () => ({ insert: async () => ({ error: null }) }) }) },
      "../../supabase/server": { createServiceRoleClient: () => ({ auth: { admin: { inviteUserByEmail: async (email, options) => { invited.push(options.redirectTo); return { data: { user: { id: "2", created_at: new Date().toISOString() } }, error: null }; } } } }) },
    })("lib/admin/users/invite.server.ts");
    await mod.inviteStaffUser({ email: "sara@example.com", displayName: "Sara", role: "staff" });
    assert.deepEqual(invited, ["https://travel.example/admin/auth/callback?next=/admin/set-password"]);
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL; else process.env.NEXT_PUBLIC_SITE_URL = previous;
  }
});

test("screens: login has the forgot form and error messages, set-password is session-gated, copy exists in Arabic", () => {
  const login = readText("app/admin/login/page.tsx");
  assert.match(login, /ForgotForm/);
  for (const key of [...login.matchAll(/"(auth\.\w+)"/g)].map((m) => m[1])) assert.ok(key.split(".").reduce((node, part) => node?.[part], shell), `${key} exists`);
  assert.deepEqual(Object.keys(shell.auth).filter((key) => !arabic.test(shell.auth[key])), [], "every auth message is Arabic");
  assert.equal(shell.auth.forgotTitle, "نسيت كلمة المرور؟");
  const page = readText("app/admin/set-password/page.tsx");
  assert.match(page, /getAdminAccessStatus/);
  assert.match(page, /if \(!access\.authenticated\) redirect\("\/admin\/login"\)/);
  assert.match(readText("app/admin/login/forgot-form.tsx"), /type="email"/);
  assert.match(readText("app/admin/set-password/form.tsx"), /autoComplete="new-password"/);
  assert.match(readText("lib/admin/auth-flow/actions.ts"), /^"use server";/);
});

test("the new auth paths add no elevated client and no new dependency", () => {
  for (const file of listFiles(["lib/admin/auth-flow", "app/admin/set-password", "app/admin/auth", "app/admin/login"], [".ts", ".tsx"])) {
    assert.doesNotMatch(readText(file), /createServiceRoleClient|SERVICE_ROLE|service_role/i, file);
  }
  const forms = ["app/admin/login/forgot-form.tsx", "app/admin/set-password/form.tsx"].map(readText).join("\n");
  assert.doesNotMatch(forms, /process\.env/);
  assert.doesNotMatch(readText("lib/admin/auth-flow/set-password.ts"), /\.insert\(|\.from\(|localStorage|cookies\(/);
});
