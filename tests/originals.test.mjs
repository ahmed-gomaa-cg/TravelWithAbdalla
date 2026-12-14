// The approved design previews and the original brand PNGs must stay byte-identical, and the
// brand files copied into /public/brand must be exact copies of their originals.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readJson, root } from "./helpers.mjs";

const sha256 = (path) => createHash("sha256").update(readFileSync(join(root, path))).digest("hex");
const expected = readJson("tests/fixtures/original-hashes.json");

test("fixture covers both HTML previews and every original PNG", () => {
  const paths = Object.keys(expected);
  assert.ok(paths.includes("design-option-a.html"));
  assert.ok(paths.includes("design-option-b.html"));
  assert.equal(paths.filter((p) => p.startsWith("assets/") && p.endsWith(".png")).length, 7);
});

for (const [path, hash] of Object.entries(expected)) {
  test(`unchanged since before step 1: ${path}`, () => {
    assert.equal(sha256(path), hash);
  });
}

for (const [original, copy] of [
  ["assets/ICON.png", "public/brand/icon.png"],
  ["assets/Travel with Abdallah Wordmark.png", "public/brand/wordmark.png"],
  ["assets/Travel with Abdallah Sailboat Logo.png", "public/brand/logo-white.png"],
]) {
  test(`${copy} is an exact copy of ${original}`, () => {
    assert.equal(sha256(copy), expected[original]);
  });
}
