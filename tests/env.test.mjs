import test from "node:test";
import assert from "node:assert/strict";
import { describeEnvStatus, findPublicSecretLeaks, hasAnySupabaseConfig, readPublicSupabaseConfig, readServiceRoleConfig } from "../lib/env/schema.ts";

const url = "https://abcdefghijklmnop.supabase.co";
const anon = "anon-key-for-tests-0123456789";
const service = "service-key-for-tests-0123456789";

test("an empty environment is a supported state: nothing throws", () => {
  const publicConfig = readPublicSupabaseConfig({});
  assert.equal(publicConfig.configured, false);
  assert.equal(publicConfig.reason, "missing");
  const serviceConfig = readServiceRoleConfig({});
  assert.equal(serviceConfig.configured, false);
  assert.equal(serviceConfig.reason, "missing");
});

test("any partial Supabase configuration makes booking protection fail closed",()=>{
 assert.equal(hasAnySupabaseConfig({}),false);assert.equal(hasAnySupabaseConfig({NEXT_PUBLIC_SUPABASE_URL:" ",NEXT_PUBLIC_SUPABASE_ANON_KEY:"",SUPABASE_SERVICE_ROLE_KEY:""}),false);
 for(const env of [{NEXT_PUBLIC_SUPABASE_URL:url},{NEXT_PUBLIC_SUPABASE_ANON_KEY:anon},{SUPABASE_SERVICE_ROLE_KEY:service}])assert.equal(hasAnySupabaseConfig(env),true);
});

test("copied .env.example with empty values counts as not configured", () => {
  const env = { NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: "  ", SUPABASE_SERVICE_ROLE_KEY: "" };
  assert.equal(readPublicSupabaseConfig(env).configured, false);
  assert.equal(readServiceRoleConfig(env).configured, false);
});

test("a valid public configuration works and never exposes the service key", () => {
  const config = readPublicSupabaseConfig({
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: anon,
    SUPABASE_SERVICE_ROLE_KEY: service,
  });
  assert.deepEqual(config, { configured: true, url, anonKey: anon });
  assert.ok(!JSON.stringify(config).includes(service));
});

test("the public config never falls back to the service key", () => {
  const config = readPublicSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: service });
  assert.equal(config.configured, false);
  assert.equal(config.reason, "incomplete");
});

test("the service-role config needs the URL and the service key", () => {
  assert.deepEqual(readServiceRoleConfig({ NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: service }), {
    configured: true,
    url,
    serviceRoleKey: service,
  });
  assert.equal(readServiceRoleConfig({ NEXT_PUBLIC_SUPABASE_URL: url }).reason, "incomplete");
  assert.equal(readServiceRoleConfig({ SUPABASE_SERVICE_ROLE_KEY: service }).reason, "incomplete");
});

test("the service-role key must differ from the anon key", () => {
  const config = readServiceRoleConfig({
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: anon,
    SUPABASE_SERVICE_ROLE_KEY: anon,
  });
  assert.equal(config.configured, false);
  assert.equal(config.reason, "invalid");
});

test("invalid URLs and implausibly short keys are rejected", () => {
  assert.equal(readPublicSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: "not a url", NEXT_PUBLIC_SUPABASE_ANON_KEY: anon }).reason, "invalid");
  assert.equal(readPublicSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: "ftp://x.example", NEXT_PUBLIC_SUPABASE_ANON_KEY: anon }).reason, "invalid");
  assert.equal(readPublicSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: "short" }).reason, "invalid");
});

test("secret-looking NEXT_PUBLIC_ variables are detected", () => {
  assert.deepEqual(
    findPublicSecretLeaks({
      NEXT_PUBLIC_SUPABASE_URL: url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: anon,
      NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: service,
      NEXT_PUBLIC_RESEND_API_KEY: "x",
    }).sort(),
    ["NEXT_PUBLIC_RESEND_API_KEY", "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY"],
  );
  assert.deepEqual(findPublicSecretLeaks({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anon }), []);
});

test("describeEnvStatus reports states only, never values", () => {
  const status = describeEnvStatus({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service });
  assert.deepEqual(status, { supabasePublic: "configured", supabaseServiceRole: "configured", publicSecretLeaks: [] });
  const text = JSON.stringify(status);
  assert.ok(!text.includes(service) && !text.includes(anon) && !text.includes(url));
});
