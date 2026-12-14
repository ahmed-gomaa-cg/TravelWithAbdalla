import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import ts from "typescript";
import { read } from "./helpers.mjs";

const require = createRequire(import.meta.url);

function transpile(relativePath, jsx = false) {
  return ts.transpileModule(read(relativePath), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: jsx ? ts.JsxEmit.ReactJSX : undefined,
      esModuleInterop: true,
    },
  }).outputText;
}

function loadNavigation() {
  const loaded = { exports: {} };
  new Function("require", "module", "exports", transpile("components/site/gallery-navigation.ts"))(require, loaded, loaded.exports);
  return loaded.exports;
}

const navigation = loadNavigation();

test("gallery index movement wraps consistently at both ends", () => {
  assert.equal(navigation.moveGalleryIndex(0, 3, -1), 2);
  assert.equal(navigation.moveGalleryIndex(2, 3, 1), 0);
  assert.equal(navigation.moveGalleryIndex(1, 3, -1), 0);
  assert.equal(navigation.moveGalleryIndex(1, 3, 1), 2);
  assert.equal(navigation.moveGalleryIndex(0, 0, 1), 0);
});

test("gallery arrow keys map next and previous by document direction", () => {
  assert.equal(navigation.galleryKeyStep("ArrowRight", "ltr"), 1);
  assert.equal(navigation.galleryKeyStep("ArrowLeft", "ltr"), -1);
  assert.equal(navigation.galleryKeyStep("ArrowLeft", "rtl"), 1);
  assert.equal(navigation.galleryKeyStep("ArrowRight", "rtl"), -1);
  assert.equal(navigation.galleryKeyStep("Escape", "rtl"), null);
});

test("gallery horizontal swipes map by direction and ignore vertical or short gestures", () => {
  assert.equal(navigation.gallerySwipeStep(-50, 5, "ltr"), 1);
  assert.equal(navigation.gallerySwipeStep(50, 5, "ltr"), -1);
  assert.equal(navigation.gallerySwipeStep(50, 5, "rtl"), 1);
  assert.equal(navigation.gallerySwipeStep(-50, 5, "rtl"), -1);
  assert.equal(navigation.gallerySwipeStep(20, 2, "ltr"), null);
  assert.equal(navigation.gallerySwipeStep(-60, 80, "ltr"), null);
});

function galleryHarness(images) {
  const state = [];
  const refs = [];
  let stateCursor = 0;
  let refCursor = 0;
  const Fragment = Symbol("Fragment");
  const jsx = (type, props, key) => ({ type, key, props: props ?? {} });
  const loaded = { exports: {} };
  const overrides = {
    react: {
      useState(initial) {
        const position = stateCursor++;
        if (!(position in state)) state[position] = typeof initial === "function" ? initial() : initial;
        return [state[position], value => { state[position] = typeof value === "function" ? value(state[position]) : value; }];
      },
      useRef(initial) {
        const position = refCursor++;
        if (!(position in refs)) refs[position] = { current: initial };
        return refs[position];
      },
      useEffect() {},
    },
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment },
    "next/image": "Image",
    "@/lib/public/forms": { inquiryPreviewSchema: { safeParse: () => ({ success: true }) } },
    "@/lib/i18n/format": { formatMoney: String, formatNumber: value => String(value) },
    "@/lib/analytics/events": { trackAnalytics: () => false },
    "./gallery-navigation": navigation,
  };
  new Function("require", "module", "exports", transpile("components/site/Interactive.tsx", true))(
    name => overrides[name] ?? require(name), loaded, loaded.exports,
  );
  const labels = {
    gallery: "Gallery",
    close: "Close",
    expand: "Enlarge",
    fallback: "Unavailable",
    previous: "Previous image",
    next: "Next image",
    imageCount: "Image",
    of: "of",
    thumbnail: "View image",
  };
  const render = () => {
    stateCursor = 0;
    refCursor = 0;
    return loaded.exports.Gallery({ images, labels, locale: "en" });
  };
  const nodes = tree => {
    if (!tree || typeof tree !== "object") return [];
    if (Array.isArray(tree)) return tree.flatMap(nodes);
    return [tree, ...nodes(tree.props?.children)];
  };
  const find = predicate => nodes(render()).find(predicate);
  const findAll = predicate => nodes(render()).filter(predicate);
  return { render, nodes, find, findAll };
}

const image = index => ({ src: `/image-${index}.jpg`, alt: `Image ${index}` });

test("gallery with one image renders as a simple photo without navigation furniture", () => {
  const harness = galleryHarness([image(1)]);
  assert.ok(harness.find(node => node.props?.["data-gallery-main"] === true));
  assert.equal(harness.findAll(node => node.props?.["data-gallery-step"]).length, 0);
  assert.equal(harness.findAll(node => node.props?.["data-gallery-counter"]).length, 0);
  assert.equal(harness.findAll(node => node.props?.["data-gallery-thumbnails"] === true).length, 0);
});

test("gallery with three images renders controls and next updates active state", () => {
  const harness = galleryHarness([image(1), image(2), image(3)]);
  assert.equal(harness.findAll(node => node.props?.["data-gallery-surface"] === "inline" && node.props?.["data-gallery-step"]).length, 2);
  assert.ok(harness.find(node => node.props?.["data-gallery-counter"] === "inline"));
  assert.ok(harness.find(node => node.props?.["data-gallery-thumbnails"] === true));
  assert.equal(harness.findAll(node => node.props?.["data-gallery-thumbnail"] !== undefined).length, 3);
  assert.equal(harness.find(node => node.props?.["data-gallery-thumbnail"] === 0).props["aria-current"], "true");

  harness.find(node => node.props?.["data-gallery-surface"] === "inline" && node.props?.["data-gallery-step"] === "next").props.onClick();

  assert.equal(harness.find(node => node.props?.className === "gallery-stage").props["data-gallery-index"], 1);
  assert.equal(harness.find(node => node.props?.["data-gallery-counter"] === "inline").props.children, "2 / 3");
  assert.equal(harness.find(node => node.props?.["data-gallery-thumbnail"] === 1).props["aria-current"], "true");
  assert.equal(harness.find(node => node.props?.["data-gallery-thumbnail"] === 0).props["aria-current"], undefined);
});
