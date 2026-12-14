import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import ts from "typescript";
import { read } from "./helpers.mjs";

const require = createRequire(import.meta.url);
const loaded = { exports: {} };
const output = ts.transpileModule(read("components/site/header-navigation.ts"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function("require", "module", "exports", output)(require, loaded, loaded.exports);
const { decideHeaderNavigationLayout, isNavigationPathActive, isOffersNavigationTarget } = loaded.exports;

function tierMeasurements() {
  const itemWidths = [100, 100, 100];
  return [
    { tier: 0, logoWidth: 180, itemWidths, navigationGap: 12, actionsWidth: 200, wrapGap: 16, moreWidth: 70 },
    { tier: 1, logoWidth: 180, itemWidths, navigationGap: 6, actionsWidth: 200, wrapGap: 10, moreWidth: 70 },
    { tier: 2, logoWidth: 180, itemWidths, navigationGap: 6, actionsWidth: 150, wrapGap: 10, moreWidth: 70 },
    { tier: 3, logoWidth: 150, itemWidths, navigationGap: 6, actionsWidth: 150, wrapGap: 10, moreWidth: 70 },
  ];
}

test("header fit progressively compacts before moving items into More", () => {
  const tiers = tierMeasurements();
  assert.deepEqual(decideHeaderNavigationLayout({ containerWidth: 740, tiers }), {
    tier: 0, moreCount: 0, movedIndices: [], requiredWidth: 736,
  });
  assert.equal(decideHeaderNavigationLayout({ containerWidth: 720, tiers }).tier, 1);
  assert.equal(decideHeaderNavigationLayout({ containerWidth: 680, tiers }).tier, 2);
  assert.equal(decideHeaderNavigationLayout({ containerWidth: 640, tiers }).tier, 3);
  const overflow = decideHeaderNavigationLayout({ containerWidth: 600, tiers, protectedIndex: 2 });
  assert.equal(overflow.tier, 3);
  assert.equal(overflow.moreCount, 2);
  assert.deepEqual(overflow.movedIndices, [0, 1]);
});

test("header fit uses hysteresis when relaxing tiers or reducing More", () => {
  const tiers = tierMeasurements();
  assert.equal(decideHeaderNavigationLayout({ containerWidth: 720, tiers, currentLayout: { tier: 0, moreCount: 0 } }).tier, 1);
  assert.equal(decideHeaderNavigationLayout({ containerWidth: 750, tiers, currentLayout: { tier: 1, moreCount: 0 } }).tier, 1);
  assert.equal(decideHeaderNavigationLayout({ containerWidth: 760, tiers, currentLayout: { tier: 1, moreCount: 0 } }).tier, 0);
  assert.equal(decideHeaderNavigationLayout({ containerWidth: 640, tiers, currentLayout: { tier: 3, moreCount: 2 } }).moreCount, 2);
  assert.equal(decideHeaderNavigationLayout({ containerWidth: 660, tiers, currentLayout: { tier: 3, moreCount: 2 } }).moreCount, 0);
});

test("offers emphasis derives only from the normalized internal offers target", () => {
  for (const href of ["/offers", "/ar/offers", "/en/offers", "/offers?source=header", "/en/offers#current"]) {
    assert.equal(isOffersNavigationTarget(href), true, href);
  }
  for (const href of ["/", "/trips", "/offers/summer", "https://example.com/offers", "//example.com/offers"]) {
    assert.equal(isOffersNavigationTarget(href), false, href);
  }
});

test("header path matching treats Arabic and English routes equivalently", () => {
  assert.equal(isNavigationPathActive("/trips", "/trips"), true);
  assert.equal(isNavigationPathActive("/en/trips", "/en/trips"), true);
  assert.equal(isNavigationPathActive("/en/trips", "/trips"), true);
  assert.equal(isNavigationPathActive("/trips", "/en/trips"), true);
});

test("header section links stay active on nested trip pages", () => {
  assert.equal(isNavigationPathActive("/trips/siwa-escape", "/trips"), true);
  assert.equal(isNavigationPathActive("/en/trips/siwa-escape", "/en/trips"), true);
  assert.equal(isNavigationPathActive("/destinations/siwa", "/destinations"), true);
  assert.equal(isNavigationPathActive("/en/destinations/siwa?view=grid", "/en/destinations"), true);
});

test("header path matching keeps root exact and rejects unrelated or external links", () => {
  assert.equal(isNavigationPathActive("/", "/"), true);
  assert.equal(isNavigationPathActive("/en", "/en/"), true);
  assert.equal(isNavigationPathActive("/trips", "/"), false);
  assert.equal(isNavigationPathActive("/trip-types/day-use", "/trips"), false);
  assert.equal(isNavigationPathActive("/trips", "/booking"), false);
  assert.equal(isNavigationPathActive("/trips", "https://example.com/trips"), false);
});
