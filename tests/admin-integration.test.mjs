import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import ts from "typescript";
import { read } from "./helpers.mjs";

const require = createRequire(import.meta.url);
function uploaderHarness(uploadAdminImage, onUploaded, imagePrepare = {}) {
  const state = [];
  let cursor = 0;
  const jsx = (type, props) => ({ type, props });
  const output = ts.transpileModule(read("components/admin/ui/image-uploader.tsx"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const loaded = { exports: {} };
  const overrides = {
    react: { useState(initial) { const index = cursor++; if (!(index in state)) state[index] = initial; return [state[index], (value) => { state[index] = typeof value === "function" ? value(state[index]) : value; }]; } },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "@/lib/admin/image-prepare": {
      isValidAdminImageSource: imagePrepare.isValidAdminImageSource ?? ((candidate) => ["image/jpeg", "image/png", "image/webp", "image/avif"].includes(candidate.type) && candidate.size > 0 && candidate.size <= 25 * 1024 * 1024),
      prepareAdminImage: imagePrepare.prepareAdminImage ?? (async (candidate) => ({ ok: true, file: candidate })),
    },
    "@/lib/admin/media-actions": { uploadAdminImage },
  };
  new Function("require", "module", "exports", output)((name) => overrides[name] ?? require(name), loaded, loaded.exports);
  const labels = { choose: "choose", upload: "upload", alt: "alt", cover: "cover", up: "up", down: "down", remove: "remove", invalid: "invalid", preparing: "preparing", prepareFailed: "prepare-failed", uploadFailed: "upload-failed", uploaded: "uploaded" };
  const render = () => { cursor = 0; return loaded.exports.ImageUploader({ prefix: "trips/example", labels, onUploaded }); };
  const nodes = (tree) => { if (!tree || typeof tree !== "object") return []; if (Array.isArray(tree)) return tree.flatMap(nodes); return [tree, ...nodes(tree.props?.children)]; };
  const find = (predicate) => nodes(render()).find(predicate);
  const button = (text) => find((node) => node.type === "button" && node.props.children === text);
  const input = (lang) => find((node) => node.type === "input" && node.props.lang === lang);
  const add = (files) => find((node) => node.type === "input" && node.props.type === "file").props.onChange({ target: { files, value: "selected" } });
  return { add, button, input, render, find };
}
const file = (name) => new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });

test("shared uploader exposes bilingual metadata, cover and current zero-based order without duplicate uploads", async () => {
  const calls = [], results = [];
  const harness = uploaderHarness(async (data) => { calls.push(data); return { ok: true, path: `trips/example/${data.get("file").name}`, url: `https://example.test/${data.get("file").name}` }; }, async (result) => { results.push(result); });
  harness.add([file("first.png"), file("second.png")]);
  harness.input("ar").props.onChange({ target: { value: "صورة" } });
  harness.input("en").props.onChange({ target: { value: "Photo" } });
  await harness.button("upload").props.onClick();
  assert.deepEqual(results[0], { path: "trips/example/first.png", url: "https://example.test/first.png", alt_ar: "صورة", alt_en: "Photo", cover: true, order: 0 });
  assert.equal(results[1].order, 1);
  assert.equal(results[1].cover, false);
  assert.equal(calls[0].get("prefix"), "trips/example");
  harness.button("down").props.onClick();
  await harness.button("upload").props.onClick();
  assert.equal(calls.length, 2, "metadata edits must not upload already stored files again");
  assert.equal(results[2].path, "trips/example/second.png");
  assert.equal(results[2].order, 0);
  assert.equal(results[3].alt_en, "Photo");
});

test("shared uploader remains optional-callback compatible and emits nothing on denied DEMO writes", async () => {
  const legacy = uploaderHarness(async () => ({ ok: true, path: "trips/image.png", url: "https://example.test/image.png" }));
  legacy.add([file("image.png")]);
  await legacy.button("upload").props.onClick();
  assert.equal(legacy.find((node) => node.props?.role === "status").props.children, "uploaded");
  let callbacks = 0;
  const denied = uploaderHarness(async () => ({ ok: false, error: "demo_read_only" }), () => { callbacks++; });
  denied.add([file("image.png")]);
  await denied.button("upload").props.onClick();
  assert.equal(callbacks, 0);
  assert.equal(denied.find((node) => node.props?.role === "status").props.children, "demo_read_only");
  assert.equal(denied.render().props["aria-busy"], false);
});

test("shared uploader rejects invalid, empty, and oversized originals before calling storage", async () => {
  let uploads = 0;
  for (const invalid of [
    new File(["text"], "bad.txt", { type: "text/plain" }),
    new File([], "empty.png", { type: "image/png" }),
    { name: "large.jpg", type: "image/jpeg", size: 25 * 1024 * 1024 + 1 },
  ]) {
    const harness = uploaderHarness(async () => { uploads += 1; return { ok: true, path: "unused", url: "unused" }; });
    harness.add([invalid]);
    assert.equal(harness.button("upload").props.disabled, true);
    assert.equal(harness.find((node) => node.props?.role === "status").props.children, "invalid");
  }
  assert.equal(uploads, 0);
});

test("shared uploader sends only the prepared file to its action", async () => {
  const original = file("original.png");
  const prepared = new File(["prepared"], "original.webp", { type: "image/webp" });
  let received;
  const harness = uploaderHarness(async (data) => {
    received = data.get("file");
    return { ok: true, path: "trips/example/original.webp", url: "https://example.test/original.webp" };
  }, undefined, { prepareAdminImage: async (candidate) => {
    assert.equal(candidate, original);
    return { ok: true, file: prepared };
  } });
  harness.add([original]);
  await harness.button("upload").props.onClick();
  assert.equal(received, prepared);
});

function bookingControlsHarness(actionOverrides = {}) {
  const state = [];
  const tasks = [];
  let cursor = 0;
  let refreshes = 0;
  const jsx = (type, props, key) => ({ type, key, props });
  const output = ts.transpileModule(read("components/admin/bookings/BookingControls.tsx"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const loaded = { exports: {} };
  const success = async () => ({ ok: true, data: null });
  const actions = {
    getBookingReceipt: async () => ({ ok: true, data: "https://example.invalid/old-signed" }),
    recordBookingPayment: success,
    saveBookingNotes: success,
    setBookingStatus: success,
    updateBookingPayment: success,
    ...actionOverrides,
  };
  const copy = JSON.parse(read("messages/admin/bookings.json"));
  const overrides = {
    react: {
      useState(initial) { const index = cursor++; if (!(index in state)) state[index] = typeof initial === "function" ? initial() : initial; return [state[index], (value) => { state[index] = typeof value === "function" ? value(state[index]) : value; }]; },
      useTransition() { return [false, (task) => { const promise = Promise.resolve().then(task); tasks.push(promise); }]; },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "next/navigation": { useRouter: () => ({ refresh: () => { refreshes++; } }) },
    "@/components/admin/ui": Object.fromEntries(["ConfirmButton", "FormFeedback", "Money", "Select", "Text", "Textarea"].map((name) => [name, name])),
    "@/app/admin/(panel)/bookings/actions": actions,
    "@/lib/admin/bookings/core": { money: String, date: String, paymentTransitions: { pending: ["confirmed"], confirmed: ["refunded"], failed: ["pending"], refunded: [] }, transitions: { pending: [], awaiting_payment: [], confirmed: [], completed: [], cancelled: [] } },
    "@/messages/admin/bookings.json": copy,
  };
  new Function("require", "module", "exports", output)((name) => overrides[name] ?? require(name), loaded, loaded.exports);
  const booking = { id: "booking", status: "completed", admin_notes: null };
  const payments = [
    { id: "without", amount: 10, method: "cash", status: "refunded", provider_ref: null, note: null, receipt_path: null, created_at: "2026-01-01" },
    { id: "with", amount: 20, method: "cash", status: "refunded", provider_ref: null, note: null, receipt_path: "booking/old.pdf", created_at: "2026-01-01" },
  ];
  const render = () => { cursor = 0; return loaded.exports.BookingControls({ booking, payments }); };
  const nodes = (tree) => { if (!tree || typeof tree !== "object") return []; if (Array.isArray(tree)) return tree.flatMap(nodes); return [tree, ...nodes(tree.props?.children)]; };
  const article = (paymentId) => nodes(render()).find((node) => node.type === "article" && node.key === paymentId);
  const within = (tree, predicate) => nodes(tree).find(predicate);
  return { article, within, render, nodes, tasks, copy, exports: loaded.exports, get refreshes() { return refreshes; } };
}

test("booking payment cards render localized attach and replace receipt controls", () => {
  const harness = bookingControlsHarness();
  const without = harness.article("without");
  const withReceipt = harness.article("with");
  assert.ok(harness.within(without, (node) => node.type === "button" && node.props.children === harness.copy.attachReceipt));
  assert.equal(harness.within(without, (node) => node.type === "button" && node.props.children === harness.copy.viewReceipt), undefined);
  assert.ok(harness.within(withReceipt, (node) => node.type === "button" && node.props.children === harness.copy.replaceReceipt));
  assert.ok(harness.within(withReceipt, (node) => node.type === "button" && node.props.children === harness.copy.viewReceipt));
  for (const article of [without, withReceipt]) assert.ok(harness.within(article, (node) => node.type === "Text" && node.props.name === "file"));
});

test("successful replacement clears a stale signed link, refreshes, and non-JSON failures localize", async () => {
  const harness = bookingControlsHarness();
  const oldSetTimeout = globalThis.setTimeout;
  const oldFormData = globalThis.FormData;
  const oldFetch = globalThis.fetch;
  let reset = false;
  try {
    globalThis.setTimeout = () => 0;
    const view = harness.within(harness.article("with"), (node) => node.type === "button" && node.props.children === harness.copy.viewReceipt);
    view.props.onClick();
    await Promise.all(harness.tasks);
    assert.ok(harness.within(harness.article("with"), (node) => node.type === "a" && node.props.href === "https://example.invalid/old-signed"));
    globalThis.FormData = class TestFormData extends oldFormData { constructor(target) { super(); if (target?.file) this.set("file", target.file); } };
    globalThis.fetch = async (_url, options) => { assert.equal(options.body.get("paymentId"), "with"); return Response.json({ ok: true, data: null }); };
    const form = harness.within(harness.article("with"), (node) => node.type === "form" && node.props["data-receipt-payment"] === "with");
    form.props.onSubmit({ preventDefault() {}, currentTarget: { file: new File(["%PDF-1.7"], "receipt.pdf", { type: "application/pdf" }), reset() { reset = true; } } });
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(harness.within(harness.article("with"), (node) => node.type === "a"), undefined);
    assert.equal(reset, true);
    assert.equal(harness.refreshes, 1);
    const feedback = harness.within(harness.article("with"), (node) => node.type === "FormFeedback");
    assert.equal(feedback.props.message, harness.copy.receiptReplaced);
    const nonJson = await harness.exports.parseReceiptResponse(new Response("gateway", { status: 502 }));
    assert.deepEqual(nonJson, { ok: false, error: harness.copy.receiptFailed });
  } finally {
    globalThis.setTimeout = oldSetTimeout;
    globalThis.FormData = oldFormData;
    globalThis.fetch = oldFetch;
  }
});
