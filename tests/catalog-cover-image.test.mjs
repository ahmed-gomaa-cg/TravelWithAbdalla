import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import ts from "typescript";
import { root } from "./helpers.mjs";

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(join(root, path), "utf8");
function load(path, overrides = {}, runtime = process) {
  const js = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", "process", js)(
    (name) => Object.hasOwn(overrides, name) ? overrides[name] : require(name),
    loaded, loaded.exports, runtime,
  );
  return loaded.exports;
}

const helper = load("lib/admin/catalog/cover-image.ts");
const { isDestinationCoverUrl } = helper;
const origin = "https://project.supabase.co";
const prefix = "/storage/v1/object/public/public-media/destinations/";
const cover = `${origin}${prefix}123e4567-e89b-42d3-a456-426614174000.webp`;

test("accepts public destination covers only for the configured HTTPS origin", () => {
  assert.equal(isDestinationCoverUrl(cover, origin), true);
  assert.equal(isDestinationCoverUrl(`${origin}${prefix}photo_1-2.v3.webp`, `${origin}/`), true);
  assert.equal(isDestinationCoverUrl(cover, `${origin}/some/path`), true);
  assert.equal(isDestinationCoverUrl(cover.replace(origin, `${origin}:8443`), `${origin}:8443`), true);
});

test("rejects bucket-relative paths, other origins, HTTP, and userinfo", () => {
  for (const value of [
    "destinations/photo.webp",
    `${prefix}photo.webp`,
    cover.replace(origin, "https://other.supabase.co"),
    cover.replace(origin, "https://project.supabase.co.attacker.example"),
    cover.replace(origin, `${origin}:8443`),
    cover.replace("https:", "http:"),
    cover.replace("https://", "https://user@"),
    cover.replace("https://", "https://user:password@"),
    cover.replace("https://", "https://:password@"),
    "not a URL",
  ]) assert.equal(isDestinationCoverUrl(value, origin), false, value);
});

test("rejects other storage buckets, prefixes, empty names, and nested paths", () => {
  for (const path of [
    "/storage/v1/object/public/private-media/destinations/photo.webp",
    "/storage/v1/object/public/public-media/trips/photo.webp",
    "/storage/v1/object/sign/public-media/destinations/photo.webp",
    "/destinations/photo.webp",
    prefix,
    `${prefix}nested/photo.webp`,
    `${prefix}photo.webp/`,
    `${prefix}photo name.webp`,
  ]) assert.equal(isDestinationCoverUrl(`${origin}${path}`, origin), false, path);
});

test("rejects encoded slashes and backslashes and raw backslashes", () => {
  for (const path of [
    `${prefix}nested%2fphoto.webp`,
    `${prefix}nested%2Fphoto.webp`,
    `${prefix}nested%5cphoto.webp`,
    `${prefix}nested%5Cphoto.webp`,
    `${prefix}nested%252fphoto.webp`,
    `${prefix}nested\\photo.webp`,
    prefix.replace("/destinations/", "%2Fdestinations/") + "photo.webp",
    prefix.replace("/destinations/", "%5Cdestinations/") + "photo.webp",
  ]) assert.equal(isDestinationCoverUrl(`${origin}${path}`, origin), false, path);
});

test("rejects every non-null cover when configuration is missing, malformed, or not HTTPS", () => {
  for (const configured of [undefined, "", "not a URL", "http://project.supabase.co"]) {
    for (const value of [cover, "destinations/photo.webp", ""]) {
      assert.equal(isDestinationCoverUrl(value, configured), false, `${configured}: ${value}`);
    }
  }
});

test("destination schema allows null and reads the configured origin at validation time", async () => {
  const runtime = { env: { NEXT_PUBLIC_SUPABASE_URL: origin } };
  const saved = [];
  const actions = load("lib/admin/catalog/actions.ts", {
    "server-only": {},
    "./cover-image": helper,
    "../action": { adminAction: (options) => options },
    "../../supabase/admin-session": {
      createAdminSessionClient: async () => ({
        from: () => ({ insert: async (value) => { saved.push(value); return { error: null }; } }),
      }),
    },
  }, runtime);
  assert.deepEqual(Object.keys(actions), ["saveCatalogItem"]);
  const data = {
    slug: "destination", name_ar: "Destination", name_en: null,
    description_ar: null, description_en: null, best_time_ar: null, best_time_en: null,
    cover_image_url: cover, cover_image_alt_ar: null, cover_image_alt_en: null,
    is_coastal: false, seo_title_ar: null, seo_title_en: null,
    seo_description_ar: null, seo_description_en: null, sort_order: 0, is_active: true,
  };
  const save = (value) => actions.saveCatalogItem.handler({ kind: "destinations", id: null, data: value });
  assert.equal(await save(data), true);
  runtime.env.NEXT_PUBLIC_SUPABASE_URL = undefined;
  await assert.rejects(() => save(data), { name: "ZodError" });
  assert.equal(await save({ ...data, cover_image_url: null }), true);
  runtime.env.NEXT_PUBLIC_SUPABASE_URL = "https://other.supabase.co";
  await assert.rejects(() => save(data), { name: "ZodError" });
  assert.deepEqual(saved.map((value) => value.cover_image_url), [cover, null]);
});

test("cover input stores the uploaded public URL instead of the bucket-relative path", () => {
  const source = read("components/admin/catalog/CoverImageInput.tsx");
  assert.match(source, /onUrl\(result\.url\)/);
  assert.doesNotMatch(source, /onUrl\(result\.path\)/);
});
