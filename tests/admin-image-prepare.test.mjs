import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import ts from "typescript";
import { read } from "./helpers.mjs";

const require = createRequire(import.meta.url);

function loadImagePrepare() {
  const output = ts.transpileModule(read("lib/admin/image-prepare.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", output)(require, loaded, loaded.exports);
  return loaded.exports;
}

const imagePrepare = loadImagePrepare();
const blobOf = (size, type) => new Blob([new Uint8Array(size)], { type });

function nodes(tree) {
  if (!tree || typeof tree !== "object") return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.props?.children)];
}

test("image sizing caps the longest edge, preserves aspect ratio, and never upscales", () => {
  assert.deepEqual(imagePrepare.fitImageWithinEdge(4000, 2000), { width: 2400, height: 1200 });
  assert.deepEqual(imagePrepare.fitImageWithinEdge(1200, 4000), { width: 720, height: 2400 });
  assert.deepEqual(imagePrepare.fitImageWithinEdge(800, 600), { width: 800, height: 600 });
  const fitted = imagePrepare.fitImageWithinEdge(4032, 3024);
  assert.ok(Math.abs(fitted.width / fitted.height - 4032 / 3024) < 0.001);
  assert.throws(() => imagePrepare.fitImageWithinEdge(0, 100));
});

test("encoder lowers quality before reducing dimensions and reaches the target", async () => {
  const calls = [];
  const result = await imagePrepare.encodeAdminImageWithinLimit(4000, 2000, async (request) => {
    calls.push(request);
    const size = request.width === 2400 ? 101 : 80;
    return blobOf(size, request.type);
  }, { targetBytes: 100, qualitySteps: [0.8, 0.6], dimensionReductions: 2, dimensionScale: 0.5 });
  assert.equal(result.width, 1200);
  assert.equal(result.height, 600);
  assert.equal(result.blob.type, "image/webp");
  assert.deepEqual(calls.map(({ width, quality }) => [width, quality]), [[2400, 0.8], [2400, 0.6], [1200, 0.8]]);
});

test("encoder gives up with a localized error after bounded attempts", async () => {
  let attempts = 0;
  const input = new File(["source"], "source.jpg", { type: "image/jpeg" });
  const result = await imagePrepare.prepareAdminImage(input, { invalid: "invalid", failed: "bounded-error" }, {
    decode: async () => ({ width: 4000, height: 2000 }),
    encode: async ({ type }) => { attempts += 1; return blobOf(101, type); },
    targetBytes: 100,
    qualitySteps: [0.8, 0.6],
    dimensionReductions: 2,
    dimensionScale: 0.5,
  });
  assert.deepEqual(result, { ok: false, error: "bounded-error" });
  assert.equal(attempts, 6);
});

test("unsupported WebP encoding falls back to JPEG with a matching file extension", async () => {
  const requests = [];
  let closed = false;
  const input = new File(["source"], "phone.photo.PNG", { type: "image/png", lastModified: 123 });
  const result = await imagePrepare.prepareAdminImage(input, { invalid: "invalid", failed: "failed" }, {
    decode: async () => ({ width: 1200, height: 800, close: () => { closed = true; } }),
    encode: async (request) => {
      requests.push(request);
      return request.type === "image/webp" ? blobOf(80, "image/png") : blobOf(80, "image/jpeg");
    },
    targetBytes: 100,
    qualitySteps: [0.8],
    dimensionReductions: 0,
  });
  assert.equal(result.ok, true);
  assert.equal(result.file.type, "image/jpeg");
  assert.equal(result.file.name, "phone.photo.jpg");
  assert.deepEqual(requests.map(({ type }) => type), ["image/webp", "image/jpeg"]);
  assert.equal(closed, true);
});

test("invalid, empty, and over-limit originals fail before decoding or upload", async () => {
  let decodes = 0;
  let actions = 0;
  const invalidFiles = [
    new File(["text"], "bad.txt", { type: "text/plain" }),
    new File([], "empty.png", { type: "image/png" }),
    { name: "huge.avif", type: "image/avif", size: imagePrepare.ADMIN_IMAGE_MAX_ORIGINAL_BYTES + 1 },
  ];
  for (const file of invalidFiles) {
    const prepared = await imagePrepare.prepareAdminImage(file, { invalid: "invalid-file", failed: "failed" }, {
      decode: async () => { decodes += 1; return { width: 1, height: 1 }; },
      encode: async ({ type }) => blobOf(1, type),
    });
    if (prepared.ok) actions += 1;
    assert.deepEqual(prepared, { ok: false, error: "invalid-file" });
  }
  assert.equal(decodes, 0);
  assert.equal(actions, 0);
});

test("all five admin image call sites prepare files before invoking upload actions", () => {
  for (const [path, action] of [
    ["components/admin/trips/TripImageEditor.tsx", "uploadTripImage"],
    ["components/admin/ui/image-uploader.tsx", "uploadAdminImage"],
    ["components/admin/catalog/CoverImageInput.tsx", "uploadAdminImage"],
    ["components/admin/reviews/review-manager.tsx", "uploadAdminImage"],
    ["components/admin/content/ContentForms.tsx", "uploadContentImage"],
  ]) {
    const code = read(path);
    assert.match(code, /@\/lib\/admin\/image-prepare/, path);
    const prepareCall = code.indexOf("await prepareAdminImage");
    const actionCall = code.indexOf(`await ${action}`);
    assert.ok(prepareCall >= 0 && actionCall > prepareCall, `${path} must prepare before ${action}`);
  }
});

function tripImageHarness(uploadTripImage) {
  const state = [];
  let cursor = 0;
  const jsx = (type, props) => ({ type, props });
  const output = ts.transpileModule(read("components/admin/trips/TripImageEditor.tsx"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} };
  const preparedFile = new File(["prepared"], "photo.webp", { type: "image/webp" });
  const overrides = {
    react: { useState(initial) { const index = cursor++; if (!(index in state)) state[index] = typeof initial === "function" ? initial() : initial; return [state[index], (next) => { state[index] = typeof next === "function" ? next(state[index]) : next; }]; } },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "@/components/admin/ui": Object.fromEntries(["BilingualField", "ConfirmButton", "FormFeedback", "Toggle"].map((name) => [name, name])),
    "@/lib/admin/image-prepare": { isValidAdminImageSource: () => true, prepareAdminImage: async () => ({ ok: true, file: preparedFile }) },
    "@/lib/admin/trips/actions": { deleteTripImage: async () => ({ ok: true }), saveImages: async () => ({ ok: true }), uploadTripImage },
  };
  new Function("require", "module", "exports", output)((name) => overrides[name] ?? require(name), loaded, loaded.exports);
  const copy = {
    uploadChoose: "choose", pendingImages: "pending", imageAlt: "alt", arabic: "ar", english: "en", missing: "missing",
    illustrative: "illustrative", cover: "cover", moveUp: "up", moveDown: "down", remove: "remove", upload: "upload",
    noImages: "none", uploadAltRequired: "alt-required", uploadPreparing: "preparing", uploadInvalid: "invalid",
    uploadPrepareFailed: "prepare-failed", uploadDone: "done", error: "action-failed",
  };
  const render = () => { cursor = 0; return loaded.exports.TripImageEditor({ tripId: "trip-id", initialImages: [], copy }); };
  const find = (predicate) => nodes(render()).find(predicate);
  return { render, find, copy, preparedFile };
}

test("TripImageEditor reports a thrown action and always resets busy", async () => {
  let received;
  const harness = tripImageHarness(async (formData) => {
    received = formData.get("file");
    throw new Error("sentinel");
  });
  const original = new File(["original"], "photo.jpg", { type: "image/jpeg" });
  harness.find((node) => node.type === "input" && node.props.type === "file").props.onChange({ target: { files: [original] } });
  harness.find((node) => node.type === "BilingualField").props.onArabicChange("alt text");
  await harness.find((node) => node.type === "button" && node.props.children === harness.copy.upload).props.onClick();
  const feedback = harness.find((node) => node.type === "FormFeedback");
  const uploadButton = harness.find((node) => node.type === "button" && node.props.children === harness.copy.upload);
  assert.equal(received, harness.preparedFile);
  assert.equal(feedback.props.message, harness.copy.error);
  assert.equal(feedback.props.error, true);
  assert.equal(uploadButton.props.disabled, false);
});
