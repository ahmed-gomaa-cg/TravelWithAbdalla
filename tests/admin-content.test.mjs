import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./helpers.mjs";

const read = (path) => readFileSync(join(root, path), "utf8");
const routes = ["blog", "faqs", "pages", "navigation", "announcement", "media"];

test("content routes are concrete owner-only screens", () => {
  for (const route of routes) {
    const code = read(`app/admin/(panel)/content/${route}/page.tsx`);
    assert.match(code, /requireOwner/);
    assert.doesNotMatch(code, /[\u0600-\u06ff]/);
  }
});

test("content actions use owner adminAction and public revalidation", () => {
  const code = read("lib/admin/content/actions.ts");
  for (const name of ["saveBlogPost", "saveFaqCategory", "saveFaq", "saveContentPage", "saveContentSection", "saveContentItem", "saveNavigation", "saveAnnouncement", "saveMedia", "deleteMedia"]) assert.match(code, new RegExp(`export const ${name} = adminAction`));
  assert.match(code, /role: "owner"/);
  assert.match(code, /safeUrl/);
  assert.match(code, /adminAction/);
  assert.match(code, /site_settings/);
  assert.match(code, /content_sections/);
  assert.match(code, /content_pages/);
  assert.match(code, /blog_posts/);
});

test("content UI uses bilingual fields, image uploader and bounded section kinds", () => {
  const code = read("components/admin/content/ContentForms.tsx");
  assert.match(code, /BilingualField/);
  assert.match(code, /ImageUploader/);
  assert.match(code, /hero/);
  assert.match(code, /photo_list/);
  assert.doesNotMatch(code, /[\u0600-\u06ff]/);
});

test("content messages provide module labels without English admin dictionary", () => {
  const messages = JSON.parse(read("messages/admin/content.json"));
  for (const key of ["title", "blog", "faqs", "pages", "navigation", "announcement", "media", "save", "missing", "policyWarning"]) assert.ok(messages[key], key);
  assert.doesNotMatch(read("lib/admin/content/messages.ts"), /[\u0600-\u06ff]/);
});

test("content SQL reserves owner reference indexes and URL checks", () => {
  const migration = read("supabase/migrations/20261024000600_admin_content.sql");
  const sqlTest = read("supabase/tests/10_admin_content.sql");
  assert.match(migration, /blog_posts_status_date_idx/);
  assert.match(migration, /site_settings_media_idx/);
  assert.match(sqlTest, /protocol-relative/);
  assert.match(sqlTest, /script URLs/);
});
