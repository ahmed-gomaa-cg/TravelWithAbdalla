// Architecture guards: dependency policy, secrets never reach client code, logical CSS only,
// documentation and ignore files, and package scripts required by the review.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { listFiles, read, readJson, root } from "./helpers.mjs";

const pkg = readJson("package.json");

test("package scripts required for review exist", () => {
  for (const script of ["dev", "build", "start", "typecheck", "lint", "test", "seed:generate", "seed:check", "test:db", "test:db:local", "verify:admin"]) {
    assert.ok(pkg.scripts[script], `missing npm script ${script}`);
  }
  assert.match(pkg.scripts.test, /node --test/);
  assert.match(pkg.scripts.typecheck, /tsc --noEmit/);
  assert.doesNotMatch(JSON.stringify(pkg.scripts), /\brm\b|&&\s*export|\$\(|`/, "scripts must be Windows friendly");
});

test("only approved direct dependencies are installed (spec section 3 + framework essentials)", () => {
  const approvedRuntime = ["next", "react", "react-dom", "next-intl", "@supabase/ssr", "@supabase/supabase-js", "zod"];
  const approvedDev = [
    "typescript", "@types/node", "@types/react", "@types/react-dom", "tailwindcss", "@tailwindcss/postcss",
    "postcss", "eslint", "eslint-config-next", "@electric-sql/pglite", "@opennextjs/cloudflare", "wrangler",
  ];
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), [...approvedRuntime].sort());
  assert.deepEqual(Object.keys(pkg.devDependencies).sort(), [...approvedDev].sort());
  for (const forbidden of ["supabase", "dotenv", "playwright", "@playwright/test", "jest", "vitest", "resend", "react-hook-form", "lucide-react"]) {
    assert.ok(!(forbidden in pkg.dependencies) && !(forbidden in pkg.devDependencies), `${forbidden} needs the owner's approval first`);
  }
});

test("a lockfile is committed for reproducible installs", () => {
  assert.ok(existsSync(join(root, "package-lock.json")));
});

const sourceFiles = listFiles(["app", "components", "lib", "i18n", "types"], [".ts", ".tsx"]).concat(["proxy.ts", "next.config.ts"]);

test("the service-role key is only referenced by server-only modules", () => {
  const offenders = sourceFiles.filter((file) => /SERVICE_ROLE|serviceRole/i.test(read(file)));
  assert.deepEqual(offenders.sort(), ["components/site/BookingStatusView.tsx", "lib/admin/users/invite.server.ts", "lib/booking/actions.ts", "lib/env/schema.ts", "lib/payments/manual.ts", "lib/supabase/server.ts"]);
  for (const file of ["components/site/BookingStatusView.tsx", "lib/admin/users/invite.server.ts", "lib/booking/actions.ts", "lib/payments/manual.ts"]) assert.match(read(file), /^import "server-only";/m);
  const server = read("lib/supabase/server.ts");
  assert.match(server, /^import "server-only";/m);
});

test("admin routes are permitted but admin read paths never use service-role clients", () => {
  const adminFiles = sourceFiles.filter((file) => file.startsWith("lib/admin/") || file.startsWith("app/admin/"));
  // The only admin module allowed to use the elevated Auth Admin client (invites and e-mail lookup).
  const serviceRoleReadAllowlist = ["lib/admin/users/invite.server.ts"];
  for (const file of adminFiles.filter((path) => /source|repository|read/i.test(path))) {
    if (!serviceRoleReadAllowlist.includes(file)) assert.doesNotMatch(read(file), /createServiceRoleClient|SERVICE_ROLE_KEY|service_role/i, `${file} must use the user session`);
  }
  assert.match(read("lib/supabase/admin-session.ts"), /createServerClient/);
  assert.doesNotMatch(read("lib/supabase/admin-session.ts"), /SERVICE_ROLE|service_role/i);
});

test("no NEXT_PUBLIC variable carries a secret", () => {
  for (const file of sourceFiles) {
    for (const m of read(file).matchAll(/NEXT_PUBLIC_(\w+)/g)) {
      assert.doesNotMatch(m[1], /SERVICE|SECRET|PRIVATE|PASSWORD|RESEND/i, `${file}: NEXT_PUBLIC_${m[1]}`);
    }
  }
  assert.doesNotMatch(read(".env.example"), /^NEXT_PUBLIC_\w*(SERVICE|SECRET|PRIVATE|PASSWORD|RESEND)\w*=/im);
});

test("client components never import server-only code or read secrets", () => {
  const clientFiles = sourceFiles.filter((file) => /^\s*["']use client["']/.test(read(file)));
  assert.ok(clientFiles.length >= 2, "expected client components to exist");
  for (const file of clientFiles) {
    const code = read(file);
    assert.doesNotMatch(code, /supabase\/server|server-only|process\.env\.(?!NEXT_PUBLIC_)/, `${file} reaches server-only code`);
  }
});

test("the browser client uses only the public config and never the service key", () => {
  const browser = read("lib/supabase/browser.ts").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(browser, /readPublicSupabaseConfig/);
  assert.doesNotMatch(browser, /SERVICE|serviceRole/i);
  assert.match(browser, /process\.env\.NEXT_PUBLIC_SUPABASE_URL/);
  assert.match(browser, /process\.env\.NEXT_PUBLIC_SUPABASE_ANON_KEY/);
});

test("styles and components use logical properties only (no left/right)", () => {
  const styled = listFiles(["app", "components"], [".tsx", ".css"]);
  assert.ok(styled.length >= 8);
  const physical = /(?<![\w-])(?:-?(?:ml|mr|pl|pr)-|(?:left|right)-\d|(?:left|right)-\[|text-(?:left|right)\b|rounded-(?:l|r|tl|tr|bl|br)-|border-(?:l|r)(?:-|\s|")|float-(?:left|right)|float:\s*(?:left|right)|(?:margin|padding)-(?:left|right)\s*:|(?:^|[\s;{])(?:left|right)\s*:)/;
  for (const file of styled) {
    const code = read(file).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(code, physical, `${file} uses a physical left/right property`);
  }
});

test("design tokens from approved option A are present", () => {
  const css = read("app/globals.css");
  for (const token of ["#0b1f3a", "#c9a35b", "#f7f4ee", "#0e7c86", "#1f2933", "#25d366"]) {
    assert.ok(css.toLowerCase().includes(token), token);
  }
  for (const font of ["IBM Plex Sans Arabic", "Inter", "Playfair Display"]) assert.ok(css.includes(font), font);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /--radius-card:\s*16px/);
});

test("env example holds no values and .gitignore protects secrets", () => {
  const example = read(".env.example");
  const assignments = example.split("\n").filter((line) => /^[A-Z_]+=/.test(line));
  assert.ok(assignments.length >= 4);
  for (const line of assignments) {
    const [name, value] = line.split("=");
    if (name === "NEXT_PUBLIC_SITE_URL") assert.equal(value, "http://localhost:3000");
    else assert.equal(value, "", `${name} must be empty in .env.example`);
  }
  const ignore = read(".gitignore");
  for (const entry of [".env", ".env.*", "!.env.example", "node_modules/", ".next/", ".next*", "receipts/"]) {
    assert.ok(ignore.split("\n").includes(entry), `.gitignore is missing ${entry}`);
  }
});

test("documentation exists and states the required facts honestly", () => {
  const readme = read("README.md");
  for (const needle of [
    "npm install", "npm run typecheck", "npm run lint", "npm test", "npm run build", "npm audit --omit=dev",
    ".env.local", "20261022000100_helpers.sql", "20261022000800_storage.sql", "seed.sql", "test:db",
    "الخطوة", "SUPABASE_SERVICE_ROLE_KEY",
  ]) {
    assert.ok(readme.includes(needle), `README is missing: ${needle}`);
  }
  assert.match(readme, /لم تُشغَّل|NOT RUN/);
  assert.match(readme, /@supabase\/ssr/);
  assert.ok(existsSync(join(root, "TRANSLATIONS_TO_REVIEW.md")));
});

test("step 3 writes stay in server actions and step 4 admin foundation is present", () => {
  const files = listFiles(["app"], [".ts", ".tsx"]);
  const apiFiles = files.filter((f) => /(^|\/)api\//.test(f));
  assert.ok(apiFiles.every((f) => f.startsWith("app/api/og/")), "only read-only OG image API routes are allowed");
  for (const file of apiFiles) assert.doesNotMatch(read(file), /create_booking|create_inquiry|createServiceRoleClient|SUPABASE_SERVICE_ROLE_KEY/, `${file}: public image routes must never write or elevate`);
  assert.ok(files.some((f) => f.startsWith("app/admin/(panel)/")), "step 4 admin placeholders are present");
  assert.match(read("app/admin/(panel)/[...slug]/page.tsx"), /requireOwner/);
  const action = read("lib/booking/actions.ts");
  assert.match(action, /^\"use server\";/);
  assert.match(action, /createServiceRoleClient/);
  assert.match(action, /\.rpc\("create_booking"/);
  assert.match(action, /\.rpc\("create_inquiry"/);
  const clientFiles = sourceFiles.filter((f) => /^\s*["']use client["']/.test(read(f)));
  for (const file of clientFiles) assert.doesNotMatch(read(file), /SERVICE_ROLE|SUPABASE_SERVICE_ROLE_KEY|\.rpc\(|\.from\(["'](?:bookings|payments|inquiries)["']\)/, `${file}: client bundles must not access server secrets or customer tables`);
  for (const file of sourceFiles.filter((f) => f !== "lib/booking/actions.ts")) assert.doesNotMatch(read(file), /\.rpc\("(?:create_booking|create_inquiry)"/, `${file}: only Server Actions may submit customer writes`);
  assert.ok(existsSync(join(root, "lib/payments/manual.ts")), "manual PaymentProvider seam belongs to step 3");
  assert.ok(existsSync(join(root, "lib/booking/core.ts")));
});
