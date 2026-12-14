import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [packageText, wrangler, openNext, gitignore] = await Promise.all([
  readFile(new URL("../package.json", import.meta.url), "utf8"),
  readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"),
  readFile(new URL("../open-next.config.ts", import.meta.url), "utf8"),
  readFile(new URL("../.gitignore", import.meta.url), "utf8"),
]);
const packageJson = JSON.parse(packageText);

test("Cloudflare tooling is pinned and cannot publish through a package script", () => {
  assert.equal(packageJson.devDependencies["@opennextjs/cloudflare"], "1.20.15");
  assert.equal(packageJson.devDependencies.wrangler, "4.156.0");
  assert.equal(packageJson.engines.node, ">=22.0.0");
  assert.equal(packageJson.scripts["build:cloudflare"], "opennextjs-cloudflare build && node scripts/finalize-cloudflare-build.mjs");
  assert.match(packageJson.scripts["preview:cloudflare"], /wrangler dev --local/);
  assert.equal(packageJson.scripts["deploy:cloudflare"], undefined);
});

test("Wrangler uses the official OpenNext entrypoint and required compatibility", () => {
  assert.match(wrangler, /"main"\s*:\s*"\.cloudflare-build\/\.open-next\/worker\.js"/);
  assert.match(wrangler, /"nodejs_compat"/);
  assert.match(wrangler, /"global_fetch_strictly_public"/);
  assert.match(wrangler, /"directory"\s*:\s*"\.cloudflare-build\/\.open-next\/assets"/);
  assert.match(openNext, /buildOutputPath = "\.cloudflare-build"/);
  assert.match(wrangler, /"binding"\s*:\s*"IMAGES"/);
  assert.doesNotMatch(openNext, /r2IncrementalCache/);
});

test("tracked Cloudflare configuration contains no application credentials", () => {
  const trackedConfig = `${wrangler}\n${openNext}`;
  for (const name of [
    "SUPABASE_SERVICE_ROLE_KEY",
    "BOOKING_VIEW_SECRET",
    "TURNSTILE_SECRET_KEY",
    "TURNSTILE_BYPASS_FOR_LOCAL_TESTING",
    "RESEND_API_KEY",
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
  ]) assert.doesNotMatch(trackedConfig, new RegExp(name));
});

test("generated and local-sensitive Cloudflare artifacts stay ignored", () => {
  for (const entry of [".open-next/", ".cloudflare-build/", ".wrangler/", ".dev.vars*", "artifacts/", "supabase_logs.json"])
    assert.ok(gitignore.split(/\r?\n/).includes(entry), `${entry} must be ignored`);
});
