import test from "node:test";
import assert from "node:assert/strict";
import { listFiles, read, readJson } from "./helpers.mjs";
import ts from "typescript";

const ar = readJson("messages/ar.json");
const en = readJson("messages/en.json");
const adminModuleNames = ["shell", "common", "dashboard", "bookings", "manifest", "trips", "departures", "catalog", "offers", "reviews", "inquiries", "content", "reports", "settings", "users", "demo"];
const adminModules = Object.fromEntries(adminModuleNames.map((name) => [name, readJson(`messages/admin/${name}.json`)]));
const adminMessages = { ...ar, Admin: { ...ar.Admin, ...adminModules } };

function flatten(object, prefix = "") {
  return Object.entries(object).flatMap(([key, value]) =>
    value !== null && typeof value === "object" ? flatten(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]],
  );
}

// "Admin" strings exist only in Arabic on purpose: the admin dashboard is Arabic-only (spec section 7).
const arabicOnlyNamespaces = ["Admin"];
const sharedAr = Object.fromEntries(flatten(ar).filter(([key]) => !arabicOnlyNamespaces.includes(key.split(".")[0])));
const sharedEn = Object.fromEntries(flatten(en));

test("ar.json and en.json have exactly the same keys (except Arabic-only namespaces)", () => {
  assert.deepEqual(Object.keys(sharedEn).sort(), Object.keys(sharedAr).sort());
});

test("Arabic site and admin copy uses Western digits", () => {
  for (const [key, value] of [...flatten(ar), ...Object.entries(adminModules).flatMap(([name, messages]) => flatten(messages, `Admin.${name}.`))]) {
    if (typeof value === "string") assert.doesNotMatch(value, /[٠-٩]/, key);
  }
});

test("no message is empty", () => {
  for (const [key, value] of [...flatten(ar), ...flatten(en)]) {
    assert.equal(typeof value, "string", key);
    assert.notEqual(value.trim(), "", key);
  }
});

test("ICU placeholders match between languages", () => {
  const names = (text) => [...text.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();
  for (const key of Object.keys(sharedEn)) {
    assert.deepEqual(names(sharedEn[key]), names(sharedAr[key]), key);
  }
});

test("the English site contains no Arabic letters and the Arabic copy is really Arabic", () => {
  for (const [key, value] of Object.entries(sharedEn)) assert.doesNotMatch(value, /[\u0600-\u06FF]/, `en ${key}`);
  assert.ok(Object.values(sharedAr).filter((v) => /[\u0600-\u06FF]/.test(v)).length >= Object.keys(sharedAr).length * 0.9);
});

test("the Arabic-only admin namespace exists and is not duplicated in English", () => {
  assert.ok(ar.Admin && ar.Admin.title && ar.Admin.body);
  for (const name of adminModuleNames) assert.ok(adminModules[name] && Object.keys(adminModules[name]).length, `missing admin module ${name}`);
  assert.equal(en.Admin, undefined);
});

// --- "no hard-coded user-facing text" -------------------------------------------------------------

const sourceFiles = listFiles(["app", "components", "lib", "i18n"], [".ts", ".tsx"]);

test("source files were found (the scan is not vacuous)", () => {
  assert.ok(sourceFiles.length >= 10, `only ${sourceFiles.length} files scanned`);
  assert.ok(sourceFiles.includes("app/[locale]/(site)/page.tsx"));
});

test("no Arabic letters in source code outside the language-name constants", () => {
  const allowed = new Set(["i18n/config.ts"]);
  for (const file of sourceFiles) {
    if (allowed.has(file)) continue;
    // Skip comments: Arabic example text is allowed in documentation comments only.
    const code = read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(code, /[\u0600-\u06FF]/, `${file} contains Arabic text outside messages/`);
  }
});

test("no literal text between JSX tags in components and pages", () => {
  const jsxFiles = sourceFiles.filter((file) => file.endsWith(".tsx"));
  assert.ok(jsxFiles.length >= 6);
  for (const file of jsxFiles) {
    // Parse real JSX text, not arrow functions/comparisons in implementation expressions.
    const tree = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = node => {
      if (ts.isJsxText(node)) assert.doesNotMatch(node.text, /[A-Za-z\u0600-\u06FF]/, `${file} has literal JSX text: ${node.text}`);
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }
});

test("every translation key used in source exists in the messages", () => {
  const known = new Set(flatten(adminMessages).map(([key]) => key));
  for (const file of sourceFiles.filter((f) => f.endsWith(".tsx"))) {
    const code = read(file);
    const namespaces = [...code.matchAll(/(?:useTranslations|getTranslations|getAdminTranslations)\(\s*(?:\{[^}]*namespace:\s*)?"([\w.]+)"/g)].map((m) => m[1]);
    for (const ns of namespaces) assert.ok([...known].some((key) => key.startsWith(`${ns}.`)), `${file}: namespace ${ns} missing`);
    for (const m of code.matchAll(/\bt\("([\w.]+)"\)/g)) {
      const found = namespaces.some((ns) => known.has(`${ns}.${m[1]}`));
      assert.ok(found, `${file}: t("${m[1]}") not found in any of ${namespaces.join(", ")}`);
    }
  }
});
