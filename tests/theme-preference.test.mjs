import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";
import { read } from "./helpers.mjs";

function loadThemeModule(file, requireModule = () => { throw new Error("Unexpected import"); }, globals = {}) {
  const loaded = { exports: {} };
  const source = ts.transpileModule(read(file), {
    fileName: file,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, {
    module: loaded,
    exports: loaded.exports,
    require: requireModule,
    ...globals,
  }, { filename: file });
  return loaded.exports;
}

const preference = loadThemeModule("lib/theme/preference.ts");
const { THEME_STORAGE_KEY: key, THEME_BOOTSTRAP_SCRIPT: bootstrap } = preference;
const nodeRequire = createRequire(import.meta.url);


function browser({ stored, dark = false, storage, storageGetterThrows = false, matchMediaThrows = false, legacyMedia = false } = {}) {
  const values = storage?.values ?? new Map(stored === undefined ? [] : [[key, stored]]);
  const reads = [];
  const writes = [];
  const storageObject = storage ?? {
    values,
    getItem(name) {
      reads.push(name);
      if (name !== key) throw new Error(`Unexpected storage read: ${name}`);
      return values.has(name) ? values.get(name) : null;
    },
    setItem(name, value) {
      writes.push([name, value]);
      if (name !== key) throw new Error(`Unexpected storage write: ${name}`);
      values.set(name, value);
    },
  };
  const mediaListeners = new Set();
  const windowListeners = new Map();
  const attributes = new Map();
  const media = {
    matches: dark,
    ...(legacyMedia ? {
      addListener(listener) { mediaListeners.add(listener); },
      removeListener(listener) { mediaListeners.delete(listener); },
    } : {
      addEventListener(type, listener) {
        assert.equal(type, "change");
        mediaListeners.add(listener);
      },
      removeEventListener(type, listener) {
        assert.equal(type, "change");
        mediaListeners.delete(listener);
      },
    }),
  };
  let mediaQueries = 0;
  const window = {
    get localStorage() {
      if (storageGetterThrows) throw new Error("Storage unavailable");
      return storageObject;
    },
    matchMedia(query) {
      assert.equal(query, "(prefers-color-scheme: dark)");
      mediaQueries++;
      if (matchMediaThrows) throw new Error("Media query unavailable");
      return media;
    },
    addEventListener(type, listener) {
      const listeners = windowListeners.get(type) ?? new Set();
      listeners.add(listener);
      windowListeners.set(type, listeners);
    },
    removeEventListener(type, listener) {
      windowListeners.get(type)?.delete(listener);
    },
  };
  const document = {
    documentElement: {
      setAttribute(name, value) {
        assert.equal(name, "data-theme");
        attributes.set(name, value);
      },
      getAttribute(name) { return attributes.get(name) ?? null; },
    },
  };
  return {
    window, document, storage: storageObject, values, reads, writes, media,
    get theme() { return document.documentElement.getAttribute("data-theme"); },
    get mediaQueries() { return mediaQueries; },
    get mediaListeners() { return mediaListeners.size; },
    get storageListeners() { return windowListeners.get("storage")?.size ?? 0; },
    changeOS(nextDark) {
      media.matches = nextDark;
      for (const listener of [...mediaListeners]) listener({ matches: nextDark });
    },
    storageEvent(event) {
      for (const listener of [...(windowListeners.get("storage") ?? [])]) listener(event);
    },
  };
}

function runBootstrap(env) {
  vm.runInNewContext(bootstrap, { window: env.window, document: env.document }, { filename: "theme-bootstrap.js" });
  return env.theme;
}

function loadStore(env) {
  return loadThemeModule("lib/theme/store.ts", (name) => {
    assert.equal(name, "./preference");
    return preference;
  }, { window: env.window, document: env.document });
}

test("theme selector SSR is an icon-only button with localized preferred-state labeling", () => {
  const React = nodeRequire("react");
  const { renderToStaticMarkup } = nodeRequire("react-dom/server");
  const selectorSource = read("components/theme/ThemeSelector.tsx");
  const { ThemeSelector } = loadThemeModule("components/theme/ThemeSelector.tsx", (name) => {
    if (name === "react" || name === "react/jsx-runtime") return nodeRequire(name);
    if (name === "@/lib/theme/store") return {
      getServerThemePreference: () => "system",
      getThemePreference: () => "system",
      setThemePreference: () => {},
      subscribeTheme: () => () => {},
    };
    throw new Error(`Unexpected import: ${name}`);
  });
  const html = renderToStaticMarkup(React.createElement(ThemeSelector, {
    label: "المظهر",
    system: "النظام",
    light: "فاتح",
    dark: "داكن",
  }));
  assert.match(html, /^<button type="button" class="theme-selector" aria-label="المظهر: النظام">/);
  assert.match(html, /data-theme-icon="system"/);
  assert.doesNotMatch(html, /<(?:select|option)\b|\btitle=/);
  assert.doesNotMatch(html, />\s*(?:المظهر|النظام|فاتح|داكن)\s*</);
  assert.match(selectorSource, /system:\s*"light"[\s\S]*light:\s*"dark"[\s\S]*dark:\s*"system"/);
  assert.match(selectorSource, /onClick=\{\(\) => setThemePreference\(nextPreference\[preference\]\)\}/);
});

test("preference API accepts only three exact values and resolves system against the OS", () => {
  assert.equal(key, "twa-theme");
  assert.equal(preference.DEFAULT_THEME_PREFERENCE, "system");
  for (const value of ["system", "light", "dark"]) {
    assert.equal(preference.normalizeThemePreference(value), value);
  }
  for (const value of [null, undefined, "", "DARK", "dark ", "<script>alert(1)</script>", 1, true, { toString: () => "dark" }]) {
    assert.equal(preference.normalizeThemePreference(value), "system");
  }
  assert.equal(preference.resolveTheme("system"), "light");
  assert.equal(preference.resolveTheme("system", true), "dark");
  for (const dark of [false, true]) {
    assert.equal(preference.resolveTheme("light", dark), "light");
    assert.equal(preference.resolveTheme("dark", dark), "dark");
  }
});

test("standalone head bootstrap executes without bundled helpers and defaults to OS preference", () => {
  assert.doesNotMatch(bootstrap, /__name/);
  for (const dark of [false, true]) {
    const env = browser({ dark });
    assert.equal(runBootstrap(env), dark ? "dark" : "light");
    assert.deepEqual(env.reads, [key]);
    assert.equal(env.mediaQueries, 1);
    assert.deepEqual(env.writes, []);
  }
});

test("bootstrap honors explicit light and dark independently of the OS", () => {
  for (const stored of ["light", "dark"]) {
    const env = browser({ stored, dark: stored === "light" });
    assert.equal(runBootstrap(env), stored);
    assert.equal(env.mediaQueries, 0);
    assert.deepEqual(env.reads, [key]);
  }
});

test("invalid stored values cannot inject an HTML theme; bootstrap reads no auth or unrelated keys", () => {
  for (const stored of ["DARK", "dark\" onload=alert(1)", "<script>alert(1)</script>", "", "__proto__"]) {
    const env = browser({ stored, dark: true });
    env.values.set("auth-token", "private");
    assert.equal(runBootstrap(env), "dark");
    assert.deepEqual(env.reads, [key]);
    assert.deepEqual(env.writes, []);
  }
});

test("bootstrap survives blocked storage and missing matchMedia without changing other document state", () => {
  const env = browser({ storageGetterThrows: true, matchMediaThrows: true });
  env.document.documentElement.otherAttribute = "untouched";
  assert.equal(runBootstrap(env), "light");
  assert.equal(env.document.documentElement.otherAttribute, "untouched");
  assert.deepEqual(env.reads, []);
});

test("bootstrap and store agree on initial resolved theme for valid, invalid and absent preferences", () => {
  for (const stored of [undefined, "system", "light", "dark", "INVALID"]) {
    for (const dark of [false, true]) {
      const env = browser({ stored, dark });
      const firstPaint = runBootstrap(env);
      const store = loadStore(env);
      const unsubscribe = store.subscribeTheme(() => {});
      assert.equal(env.theme, firstPaint, `${stored} / OS dark=${dark}`);
      assert.equal(store.getThemePreference(), preference.normalizeThemePreference(stored));
      unsubscribe();
    }
  }
});

test("store shares subscriptions and removes storage/media listeners after the final unsubscribe", () => {
  const env = browser({ dark: true });
  const store = loadStore(env);
  let notifications = 0;
  const stopFirst = store.subscribeTheme(() => { notifications++; });
  const stopSecond = store.subscribeTheme(() => { notifications++; });
  assert.equal(env.storageListeners, 1);
  assert.equal(env.mediaListeners, 1);
  assert.equal(store.getThemePreference(), "system");
  assert.equal(store.getServerThemePreference(), "system");
  assert.equal(env.theme, "dark");
  store.setThemePreference("light");
  assert.equal(notifications, 2);
  stopFirst();
  assert.equal(env.storageListeners, 1);
  assert.equal(env.mediaListeners, 1);
  store.setThemePreference("dark");
  assert.equal(notifications, 3);
  stopSecond();
  assert.equal(env.storageListeners, 0);
  assert.equal(env.mediaListeners, 0);
  store.subscribeTheme(() => {})();
  assert.equal(env.storageListeners, 0);
  assert.equal(env.mediaListeners, 0);
});

test("manual selection persists on navigation and reload, overriding later OS changes", () => {
  const env = browser({ dark: false });
  const store = loadStore(env);
  const stop = store.subscribeTheme(() => {});
  store.setThemePreference("dark");
  assert.equal(store.getThemePreference(), "dark");
  assert.equal(env.theme, "dark");
  assert.deepEqual(env.writes, [[key, "dark"]]);
  env.changeOS(true);
  env.changeOS(false);
  assert.equal(env.theme, "dark");
  stop();
  const nextDocument = browser({ stored: env.values.get(key), dark: false });
  assert.equal(runBootstrap(nextDocument), "dark");
  const nextStore = loadStore(nextDocument);
  const unsubscribe = nextStore.subscribeTheme(() => {});
  assert.equal(nextStore.getThemePreference(), "dark");
  assert.equal(nextDocument.theme, "dark");
  unsubscribe();
});

test("OS events update only system theme; manual choices remain stable until system is selected", () => {
  const env = browser({ dark: false });
  const store = loadStore(env);
  const stop = store.subscribeTheme(() => {});
  env.changeOS(true);
  assert.equal(env.theme, "dark");
  store.setThemePreference("light");
  env.changeOS(false);
  env.changeOS(true);
  assert.equal(env.theme, "light");
  assert.equal(store.getThemePreference(), "light");
  store.setThemePreference("system");
  assert.equal(env.theme, "dark");
  env.changeOS(false);
  assert.equal(env.theme, "light");
  assert.equal(env.values.get(key), "system");
  stop();
});

test("cross-tab updates and clear switch preference; unrelated keys and other storage areas do not", () => {
  const env = browser({ stored: "light", dark: true });
  const store = loadStore(env);
  let notifications = 0;
  const stop = store.subscribeTheme(() => { notifications++; });
  const emit = (keyValue, newValue, storageArea = env.storage) =>
    env.storageEvent({ key: keyValue, newValue, storageArea });
  emit("auth-token", "private");
  emit(key, "dark", {});
  assert.equal(notifications, 0);
  assert.equal(env.theme, "light");
  emit(key, "dark");
  assert.equal(store.getThemePreference(), "dark");
  assert.equal(env.theme, "dark");
  emit(key, "invalid");
  assert.equal(store.getThemePreference(), "system");
  assert.equal(env.theme, "dark");
  emit(key, "light");
  assert.equal(store.getThemePreference(), "light");
  emit(null, null);
  assert.equal(store.getThemePreference(), "system");
  assert.equal(env.theme, "dark");
  env.changeOS(false);
  assert.equal(env.theme, "light");
  assert.equal(notifications, 4);
  assert.deepEqual(env.writes, []);
  stop();
});

test("legacy media listener registration and removal still tracks OS theme", () => {
  const env = browser({ legacyMedia: true, dark: false });
  const store = loadStore(env);
  const stop = store.subscribeTheme(() => {});
  assert.equal(env.mediaListeners, 1);
  env.changeOS(true);
  assert.equal(env.theme, "dark");
  stop();
  assert.equal(env.mediaListeners, 0);
});

test("blocked storage and matchMedia do not prevent manual selection or event cleanup", () => {
  const env = browser({ storageGetterThrows: true, matchMediaThrows: true });
  const store = loadStore(env);
  let notifications = 0;
  const stop = store.subscribeTheme(() => { notifications++; });
  assert.equal(env.theme, "light");
  store.setThemePreference("dark");
  assert.equal(env.theme, "dark");
  assert.equal(store.getThemePreference(), "dark");
  env.storageEvent({ key, newValue: "light", storageArea: {} });
  assert.equal(env.theme, "light");
  assert.equal(notifications, 2);
  stop();
  assert.equal(env.storageListeners, 0);
});

test("failed storage writes retain the in-memory manual preference and safe fallback", () => {
  const env = browser({ storage: {
    getItem(name) { assert.equal(name, key); return null; },
    setItem() { throw new Error("Quota exceeded"); },
  }, dark: true });
  const store = loadStore(env);
  const stop = store.subscribeTheme(() => {});
  store.setThemePreference("light");
  assert.equal(store.getThemePreference(), "light");
  assert.equal(env.theme, "light");
  store.setThemePreference("dark\" onclick=alert(1)");
  assert.equal(store.getThemePreference(), "system");
  assert.equal(env.theme, "dark");
  stop();
});
