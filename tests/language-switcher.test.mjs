import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import React from "react";
import { renderToString } from "react-dom/server";
import { root } from "./helpers.mjs";

const stateKey = "__twaLanguageSwitcherTestState";
const reactUrl = pathToFileURL(path.join(root, "node_modules/react/index.js")).href;
const moduleSource = (source) => `data:text/javascript,${encodeURIComponent(source)}`;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next-intl") {
      return {
        url: moduleSource(`
          export function useLocale() { return globalThis.${stateKey}.locale; }
          export function useTranslations() { return (key) => key === "languageSwitchLabel" ? "Switch language" : key; }
        `),
        shortCircuit: true,
      };
    }
    if (specifier === "next/navigation") {
      return {
        url: moduleSource(`
          export function useSearchParams() {
            const state = globalThis.${stateKey};
            if (state.suspendSearch) throw new Promise(() => {});
            return new URLSearchParams(state.search);
          }
        `),
        shortCircuit: true,
      };
    }
    if (specifier === "@/i18n/navigation") {
      return {
        url: moduleSource(`
          import React from ${JSON.stringify(reactUrl)};
          export function usePathname() { return globalThis.${stateKey}.pathname; }
          export function Link(props) { return React.createElement("a", props); }
        `),
        shortCircuit: true,
      };
    }

    let target;
    if (specifier.startsWith("@/")) target = path.join(root, specifier.slice(2));
    else if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      target = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
    }
    if (target && !path.extname(target)) {
      for (const extension of [".ts", ".tsx"]) {
        if (fs.existsSync(target + extension)) {
          return { url: pathToFileURL(target + extension).href, shortCircuit: true };
        }
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith("file:") && /\.(?:tsx|ts)$/.test(url) && !url.includes("node_modules")) {
      const fileName = fileURLToPath(url);
      return {
        format: "module",
        shortCircuit: true,
        source: ts.transpileModule(fs.readFileSync(fileName, "utf8"), {
          fileName,
          compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2022,
            jsx: ts.JsxEmit.ReactJSX,
          },
        }).outputText,
      };
    }
    return next(url, context);
  },
});

const { LanguageSwitcher } = await import("../components/site/LanguageSwitcher.tsx");

function renderSwitcher({ locale = "ar", pathname = "/trips", search = "", suspendSearch = false, query } = {}) {
  globalThis[stateKey] = { locale, pathname, search, suspendSearch };
  return renderToString(React.createElement(LanguageSwitcher, { query }));
}

function anchorHref(html) {
  const match = html.match(/<a\s+href="([^"]+)"/);
  assert.ok(match, `language anchor missing from: ${html}`);
  return match[1].replaceAll("&amp;", "&");
}

test("no-JavaScript SSR fallback preserves repeated filters in both locale directions", () => {
  const query = { type: "packages", x: ["1", "2"] };
  const arabic = renderSwitcher({ locale: "ar", suspendSearch: true, query });
  const english = renderSwitcher({ locale: "en", suspendSearch: true, query });

  assert.equal(anchorHref(arabic), "/en/trips?type=packages&x=1&x=2");
  assert.equal(anchorHref(english), "/ar/trips?type=packages&x=1&x=2");
  assert.match(arabic, /<a href="\/en\/trips\?type=packages&amp;x=1&amp;x=2"/);
  assert.match(english, /<a href="\/ar\/trips\?type=packages&amp;x=1&amp;x=2"/);
});

test("SSR fallback preserves nested paths, blank values, Unicode and UTM values", () => {
  const city = "\u0627\u0644\u0641\u064a\u0648\u0645";
  const campaign = "\u0645\u0631\u062d\u0628\u0627";
  const query = Object.assign(Object.create(null), {
    blank: "",
    city,
    emoji: "🏖️",
    utm_source: "facebook ads",
    utm_campaign: ["summer&sea", campaign],
  });
  const html = renderSwitcher({
    locale: "ar",
    pathname: "/trips/fayoum-wadi-el-rayan-day-use",
    suspendSearch: true,
    query,
  });
  const href = anchorHref(html);
  const url = new URL(href, "https://travel.invalid");

  assert.equal(url.pathname, "/en/trips/fayoum-wadi-el-rayan-day-use");
  assert.equal(url.searchParams.get("blank"), "");
  assert.equal(url.searchParams.get("city"), city);
  assert.equal(url.searchParams.get("emoji"), "🏖️");
  assert.equal(url.searchParams.get("utm_source"), "facebook ads");
  assert.deepEqual(url.searchParams.getAll("utm_campaign"), ["summer&sea", campaign]);
});

test("unsafe-looking query keys and values stay inert without prototype pollution", () => {
  const query = Object.create(null);
  query.__proto__ = ["safe", ""];
  query.constructor = "<script>alert(1)</script>";
  query["next&value"] = "https://evil.example/\" onmouseover=\"alert(1)";

  const html = renderSwitcher({ locale: "ar", pathname: "/trips", suspendSearch: true, query });
  const href = anchorHref(html);
  const url = new URL(href, "https://travel.invalid");

  assert.equal(url.origin, "https://travel.invalid");
  assert.deepEqual(url.searchParams.getAll("__proto__"), ["safe", ""]);
  assert.equal(url.searchParams.get("constructor"), "<script>alert(1)</script>");
  assert.equal(url.searchParams.get("next&value"), "https://evil.example/\" onmouseover=\"alert(1)");
  assert.equal(Object.prototype.polluted, undefined);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
});

test("the fixed locale prefix keeps malicious-looking path text same-origin", () => {
  const html = renderSwitcher({ locale: "ar", pathname: "//evil.example/steal", suspendSearch: true });
  const href = anchorHref(html);
  const url = new URL(href, "https://travel.invalid");

  assert.equal(href, "/en//evil.example/steal");
  assert.equal(url.origin, "https://travel.invalid");
});

test("hydrated rendering uses current search params instead of the SSR snapshot", () => {
  const html = renderSwitcher({
    locale: "en",
    pathname: "/destinations/fayoum",
    search: "type=yachts&x=after&x=hydrate&empty=",
    query: { type: "packages", stale: "1" },
  });

  assert.equal(anchorHref(html), "/ar/destinations/fayoum?type=yachts&x=after&x=hydrate&empty=");
});

test("visible switcher content is only the target EN or AR abbreviation", () => {
  const arabic = renderSwitcher({ locale: "ar", pathname: "/offers", suspendSearch: true });
  const english = renderSwitcher({ locale: "en", pathname: "/offers", suspendSearch: true });

  assert.match(arabic, /<span class="language-label-short">EN<\/span>/);
  assert.match(english, /<span class="language-label-short">AR<\/span>/);
  assert.match(arabic, /aria-label="Switch language: English"/);
  assert.match(english, /aria-label="Switch language: العربية"/);
  assert.doesNotMatch(arabic + english, /<svg\b|language-label-full|>English<|>العربية</);
  assert.equal(anchorHref(arabic), "/en/offers");
  assert.equal(anchorHref(english), "/ar/offers");
});

test("callers without a server query retain the default anchor behavior", () => {
  const html = renderSwitcher({ locale: "ar", pathname: "/", suspendSearch: true });
  assert.equal(anchorHref(html), "/en");
  assert.match(html, /aria-label="Switch language: English"/);
  assert.match(html, /data-testid="language-switch"/);
});
