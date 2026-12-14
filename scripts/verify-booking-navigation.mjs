import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseUrl = new URL(process.env.BOOKING_NAV_BASE_URL || "http://localhost:3000");
const routes = [
  { path: "/", locale: "ar", dir: "rtl", booking: "/booking" },
  { path: "/en", locale: "en", dir: "ltr", booking: "/en/booking" },
  { path: "/trips", locale: "ar", dir: "rtl", booking: "/booking" },
  { path: "/en/trips", locale: "en", dir: "ltr", booking: "/en/booking" },
];
const placements = ["desktop", "mobile", "footer"];
let assertions = 0;

function check(condition, message) {
  assertions += 1;
  if (!condition) throw new Error(message);
}

function decodeHtml(value) {
  return value.replaceAll("&amp;", "&").replaceAll("&quot;", "\"").replaceAll("&#x27;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
}

function attribute(tag, name) {
  const match = tag.match(new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`, "i"));
  return match ? decodeHtml(match[1] ?? match[2] ?? "") : null;
}

function navigationSection(html, placement) {
  const marker = `data-booking-navigation="${placement}"`;
  const markerIndex = html.indexOf(marker);
  check(markerIndex >= 0, `Missing ${placement} navigation marker`);
  const openStart = html.lastIndexOf("<", markerIndex);
  const openEnd = html.indexOf(">", markerIndex);
  const openTag = html.slice(openStart, openEnd + 1);
  const tagName = openTag.match(/^<([a-z0-9-]+)/i)?.[1];
  check(Boolean(tagName), `Invalid ${placement} navigation element`);
  const closeIndex = html.indexOf(`</${tagName}>`, openEnd);
  check(closeIndex >= 0, `Unclosed ${placement} navigation element`);
  return html.slice(openEnd + 1, closeIndex);
}

function anchors(html) {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(match => ({
    href: attribute(`<a ${match[1]}>`, "href"),
    text: decodeHtml(match[2].replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim(),
  }));
}

function isTrackingPath(href, expected) {
  if (!href) return false;
  try {
    const url = new URL(href, baseUrl);
    return url.origin === baseUrl.origin && url.pathname.replace(/\/+$/, "") === expected.replace(/\/+$/, "");
  } catch {
    return false;
  }
}

async function fetchHtml(path) {
  const response = await fetch(new URL(path, baseUrl), { headers: { "user-agent": "booking-navigation-verifier" }, redirect: "follow" });
  check(response.ok, `${path} returned HTTP ${response.status}`);
  return response.text();
}

async function verifyHttp() {
  const lookupPages = new Map();
  let trackingLinks = 0;
  for (const route of routes) {
    const html = await fetchHtml(route.path);
    const htmlTag = html.match(/<html\b[^>]*>/i)?.[0] ?? "";
    check(attribute(htmlTag, "lang") === route.locale, `${route.path} has incorrect lang`);
    check(attribute(htmlTag, "dir") === route.dir, `${route.path} has incorrect dir`);
    for (const placement of placements) {
      const matches = anchors(navigationSection(html, placement)).filter(link => isTrackingPath(link.href, route.booking));
      check(matches.length === 1, `${route.path} ${placement} has ${matches.length} booking tracking links`);
      check(matches[0].href === route.booking, `${route.path} ${placement} destination is not ${route.booking}`);
      check(matches[0].text.length > 0, `${route.path} ${placement} tracking link has no accessible text`);
      trackingLinks += matches.length;
    }
    if (!lookupPages.has(route.booking)) lookupPages.set(route.booking, await fetchHtml(route.booking));
  }
  for (const [path, html] of lookupPages) {
    const form = html.match(/<form\b[\s\S]*?<\/form>/i)?.[0] ?? "";
    check(/<input\b[^>]*\bname="ref"/i.test(form), `${path} lookup form is missing ref input`);
    check(/<input\b[^>]*\bname="phone"/i.test(form), `${path} lookup form is missing phone input`);
  }
  process.stdout.write(`HTTP PASS pages=${routes.length} placements=${routes.length * placements.length} trackingLinks=${trackingLinks} lookupForms=${lookupPages.size}\n`);
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function waitFor(url, attempts = 80) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function verifyBrowser() {
  const chromeCandidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe") : "",
  ].filter(Boolean);
  const chromePath = chromeCandidates.find(existsSync);
  if (!chromePath) {
    process.stdout.write("BROWSER SKIP Chrome executable not found; menu, focus, and overflow checks were not run\n");
    return;
  }
  if (typeof WebSocket !== "function") {
    process.stdout.write("BROWSER SKIP Node WebSocket API unavailable; menu, focus, and overflow checks were not run\n");
    return;
  }

  const debugPort = await freePort();
  const profile = await mkdtemp(join(tmpdir(), "twa-booking-nav-"));
  const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore", windowsHide: true });
  let socket;
  let sequence = 0;
  const pending = new Map();
  const browserErrors = [];
  try {
    await waitFor(`http://127.0.0.1:${debugPort}/json/version`);
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const target = targets.find(item => item.type === "page");
    check(Boolean(target?.webSocketDebuggerUrl), "Chrome did not create a page target");
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
    socket.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (message.method === "Runtime.exceptionThrown") browserErrors.push(message.params.exceptionDetails?.text || "browser exception");
      if (!message.id) return;
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
    });
    const rpc = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const result = await rpc("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Browser evaluation failed");
      return result.result?.value;
    };
    const wait = async (expression, timeout = 10000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        if (await evaluate(expression)) return;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      throw new Error(`Browser wait timed out: ${expression}`);
    };
    await rpc("Page.enable");
    await rpc("Runtime.enable");
    await rpc("Network.enable");

    let viewportChecks = 0;
    let mobileMenus = 0;
    let focusChecks = 0;
    for (const route of routes) {
      for (const width of [360, 768, 1440]) {
        await rpc("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
        await rpc("Network.clearBrowserCookies");
        const marker = `${route.locale}-${width}-${viewportChecks}`;
        const script = await rpc("Page.addScriptToEvaluateOnNewDocument", { source: `window.__bookingVerifierMarker=${JSON.stringify(marker)}` });
        try {
          await rpc("Page.navigate", { url: new URL(route.path, baseUrl).href });
          await wait(`document.readyState === 'complete' && window.__bookingVerifierMarker === ${JSON.stringify(marker)}`);
        } finally {
          await rpc("Page.removeScriptToEvaluateOnNewDocument", { identifier: script.identifier });
        }
        const state = await evaluate(`(() => {
          const desktop = document.querySelector('[data-booking-navigation="desktop"]');
          const mobileWrap = document.querySelector('.mobile-menu-wrap');
          return {
            lang: document.documentElement.lang,
            dir: document.documentElement.dir,
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            desktopDisplay: desktop && getComputedStyle(desktop).display,
            mobileDisplay: mobileWrap && getComputedStyle(mobileWrap).display
          };
        })()`);
        check(state.lang === route.locale && state.dir === route.dir, `${route.path} ${width}px browser locale/direction mismatch`);
        check(state.overflow <= 1, `${route.path} overflows horizontally by ${state.overflow}px at ${width}px`);
        if (width === 1440) {
          check(state.desktopDisplay !== "none" && state.mobileDisplay === "none", `${route.path} desktop header visibility is wrong at 1440px`);
        } else {
          check(state.desktopDisplay === "none" && state.mobileDisplay !== "none", `${route.path} mobile header visibility is wrong at ${width}px`);
          await wait("Object.keys(document.querySelector('.menu-toggle') || {}).some(key => key.startsWith('__reactProps'))");
          await evaluate("document.querySelector('.menu-toggle')?.click()");
          await wait("document.querySelector('.menu-toggle')?.getAttribute('aria-expanded') === 'true' && document.getElementById('mobile-menu')?.hidden === false");
          const opened = await evaluate(`(() => {
            const button = document.querySelector('.menu-toggle');
            const menu = document.getElementById(button?.getAttribute('aria-controls') || '');
            const links = [...(menu?.querySelectorAll('a') || [])].filter(link => new URL(link.href).pathname.replace(/\\/+$/, '') === ${JSON.stringify(route.booking)});
            return { expanded: button?.getAttribute('aria-expanded'), hidden: menu?.hidden, label: menu?.getAttribute('aria-label'), links: links.length, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
          })()`);
          check(opened.expanded === "true" && opened.hidden === false && Boolean(opened.label), `${route.path} menu accessibility state failed at ${width}px`);
          check(opened.links === 1, `${route.path} mobile menu has ${opened.links} tracking links at ${width}px`);
          check(opened.overflow <= 1, `${route.path} open menu overflows by ${opened.overflow}px at ${width}px`);
          await rpc("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
          await rpc("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
          await wait("document.getElementById('mobile-menu')?.hidden === true && document.activeElement === document.querySelector('.menu-toggle')");
          const focus = await evaluate(`(() => { const button = document.querySelector('.menu-toggle'); const style = getComputedStyle(button); return { visible: button.matches(':focus-visible'), width: parseFloat(style.outlineWidth) || 0, style: style.outlineStyle }; })()`);
          check(focus.visible && focus.width >= 3 && focus.style !== "none", `${route.path} menu focus is not visibly restored at ${width}px`);
          mobileMenus += 1;
          focusChecks += 1;
        }
        viewportChecks += 1;
      }
    }
    check(browserErrors.length === 0, `Browser exceptions observed (${browserErrors.length})`);
    process.stdout.write(`BROWSER PASS viewports=${viewportChecks} mobileMenus=${mobileMenus} focus=${focusChecks} overflow=0\n`);
  } finally {
    try { socket?.close(); } catch {}
    if (chrome.exitCode === null) chrome.kill();
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}

try {
  await verifyHttp();
  await verifyBrowser();
  process.stdout.write(`PASS assertions=${assertions}\n`);
} catch (error) {
  process.stderr.write(`FAIL ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
