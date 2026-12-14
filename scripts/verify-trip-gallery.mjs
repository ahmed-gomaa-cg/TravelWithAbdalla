import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseUrl = new URL(process.env.TRIP_GALLERY_BASE_URL || "http://localhost:3000");
const locales = [
  { locale: "ar", dir: "rtl", listing: "/trips", nextKey: "ArrowLeft", previousKey: "ArrowRight" },
  { locale: "en", dir: "ltr", listing: "/en/trips", nextKey: "ArrowRight", previousKey: "ArrowLeft" },
];
const widths = [360, 768, 1440];
let assertions = 0;

function check(condition, message) {
  assertions += 1;
  if (!condition) throw new Error(message);
}

function decodeHtml(value) {
  return value.replaceAll("&amp;", "&").replaceAll("&quot;", "\"").replaceAll("&#x27;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
}

async function fetchHtml(path) {
  const response = await fetch(new URL(path, baseUrl), { headers: { "user-agent": "trip-gallery-verifier" }, redirect: "follow" });
  check(response.ok, `${path} returned HTTP ${response.status}`);
  return response.text();
}

async function discoverTrip(route) {
  const html = await fetchHtml(route.listing);
  const candidates = [...html.matchAll(/<a\b[^>]*\bhref=(?:"([^"]*)"|'([^']*)')[^>]*>/gi)]
    .map(match => decodeHtml(match[1] ?? match[2] ?? ""))
    .map(href => {
      try { return new URL(href, baseUrl); } catch { return null; }
    })
    .filter(url => url && url.origin === baseUrl.origin)
    .map(url => url.pathname)
    .filter(path => route.locale === "en" ? /^\/en\/trips\/[^/]+\/?$/.test(path) : /^\/trips\/[^/]+\/?$/.test(path));
  for (const path of [...new Set(candidates)]) {
    const detail = await fetchHtml(path);
    const thumbnailCount = (detail.match(/data-gallery-thumbnail=/g) ?? []).length;
    if (thumbnailCount >= 2) return { path, thumbnailCount };
  }
  throw new Error(`No ${route.locale} trip with at least 2 gallery images found from ${route.listing}`);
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

function chromeExecutable() {
  return [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe") : "",
  ].filter(Boolean).find(existsSync);
}

async function verifyBrowser(discovered) {
  const chromePath = chromeExecutable();
  check(Boolean(chromePath), "Chrome executable not found; gallery browser checks cannot run");
  check(typeof WebSocket === "function", "Node WebSocket API unavailable; gallery browser checks cannot run");

  const debugPort = await freePort();
  const profile = await mkdtemp(join(tmpdir(), "twa-trip-gallery-"));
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
    const key = async value => {
      const code = value;
      const virtualKey = value === "ArrowLeft" ? 37 : value === "ArrowRight" ? 39 : 27;
      await rpc("Input.dispatchKeyEvent", { type: "keyDown", key: value, code, windowsVirtualKeyCode: virtualKey });
      await rpc("Input.dispatchKeyEvent", { type: "keyUp", key: value, code, windowsVirtualKeyCode: virtualKey });
    };
    const navigate = async (path, marker) => {
      const script = await rpc("Page.addScriptToEvaluateOnNewDocument", { source: `window.__tripGalleryVerifier=${JSON.stringify(marker)}` });
      try {
        await rpc("Page.navigate", { url: new URL(path, baseUrl).href });
        await wait(`document.readyState === 'complete' && window.__tripGalleryVerifier === ${JSON.stringify(marker)}`);
        await wait("document.querySelector('[data-gallery-main]') && Object.keys(document.querySelector('[data-gallery-main]')).some(key => key.startsWith('__reactProps'))");
      } finally {
        await rpc("Page.removeScriptToEvaluateOnNewDocument", { identifier: script.identifier });
      }
    };

    await rpc("Page.enable");
    await rpc("Runtime.enable");
    await rpc("Network.enable");

    let viewports = 0;
    let navigationChecks = 0;
    let thumbnailChecks = 0;
    let dialogChecks = 0;
    let focusChecks = 0;
    for (const route of locales) {
      const trip = discovered.get(route.locale);
      for (const width of widths) {
        await rpc("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
        await rpc("Network.clearBrowserCookies");
        await navigate(trip.path, `${route.locale}-${width}-${viewports}`);
        const initial = await evaluate(`(() => {
          const stage=document.querySelector('.gallery-stage');
          const previous=document.querySelector('[data-gallery-surface="inline"][data-gallery-step="previous"]');
          const next=document.querySelector('[data-gallery-surface="inline"][data-gallery-step="next"]');
          const counter=document.querySelector('[data-gallery-counter="inline"]');
          const thumbnails=[...document.querySelectorAll('[data-gallery-thumbnail]')];
          const target=next&&getComputedStyle(next);
          return {lang:document.documentElement.lang,dir:document.documentElement.dir,index:Number(stage?.getAttribute('data-gallery-index')),counter:counter?.textContent?.trim(),count:thumbnails.length,current:thumbnails.filter(item=>item.getAttribute('aria-current')==='true').length,arrows:Boolean(previous&&next),targetWidth:target?parseFloat(target.inlineSize):0,targetHeight:target?parseFloat(target.blockSize):0,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
        })()`);
        check(initial.lang === route.locale && initial.dir === route.dir, `${trip.path} ${width}px locale or direction mismatch`);
        check(initial.arrows && initial.count >= 2 && Boolean(initial.counter), `${trip.path} ${width}px is missing gallery navigation`);
        check(initial.current === 1 && initial.index === 0, `${trip.path} ${width}px initial gallery state is invalid`);
        check(initial.targetWidth >= 44 && initial.targetHeight >= 44, `${trip.path} ${width}px gallery target is below 44px`);
        check(initial.overflow <= 1, `${trip.path} overflows horizontally by ${initial.overflow}px at ${width}px`);

        await evaluate("document.querySelector('[data-gallery-surface=\"inline\"][data-gallery-step=\"next\"]')?.click()");
        await wait("document.querySelector('.gallery-stage')?.getAttribute('data-gallery-index') === '1'");
        const afterNext = await evaluate("document.querySelector('[data-gallery-counter=\"inline\"]')?.textContent?.trim()");
        check(afterNext !== initial.counter, `${trip.path} ${width}px next did not update the counter`);
        await evaluate("document.querySelector('[data-gallery-surface=\"inline\"][data-gallery-step=\"previous\"]')?.click()");
        await wait("document.querySelector('.gallery-stage')?.getAttribute('data-gallery-index') === '0'");
        navigationChecks += 2;

        const lastIndex = initial.count - 1;
        await evaluate(`document.querySelector('[data-gallery-thumbnail="${lastIndex}"]')?.click()`);
        await wait(`document.querySelector('.gallery-stage')?.getAttribute('data-gallery-index') === ${JSON.stringify(String(lastIndex))}`);
        const activeThumbnail = await evaluate("document.querySelector('[data-gallery-thumbnail][aria-current=\"true\"]')?.getAttribute('data-gallery-thumbnail')");
        check(activeThumbnail === String(lastIndex), `${trip.path} ${width}px thumbnail jump did not update aria-current`);
        thumbnailChecks += 1;

        await evaluate("document.querySelector('[data-gallery-main]')?.click()");
        await wait(`document.querySelector('[data-gallery-dialog]')?.open === true && document.querySelector('[data-gallery-dialog]')?.getAttribute('data-gallery-index') === ${JSON.stringify(String(lastIndex))}`);
        const dialogState = await evaluate(`(() => {const dialog=document.querySelector('[data-gallery-dialog]');const previous=dialog?.querySelector('[data-gallery-step="previous"]');const next=dialog?.querySelector('[data-gallery-step="next"]');const counter=dialog?.querySelector('[data-gallery-counter="dialog"]');return {controls:Boolean(previous&&next&&counter),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};})()`);
        check(dialogState.controls, `${trip.path} ${width}px dialog controls are missing`);
        check(dialogState.overflow <= 1, `${trip.path} dialog overflows horizontally by ${dialogState.overflow}px at ${width}px`);

        await key(route.nextKey);
        await wait("document.querySelector('[data-gallery-dialog]')?.getAttribute('data-gallery-index') === '0'");
        await key(route.previousKey);
        await wait(`document.querySelector('[data-gallery-dialog]')?.getAttribute('data-gallery-index') === ${JSON.stringify(String(lastIndex))}`);
        navigationChecks += 2;
        dialogChecks += 1;

        await key("Escape");
        await wait("document.querySelector('[data-gallery-dialog]')?.open === false && document.activeElement === document.querySelector('[data-gallery-main]')");
        const focus = await evaluate(`(() => {const main=document.querySelector('[data-gallery-main]');const style=getComputedStyle(main);return {visible:main.matches(':focus-visible'),width:parseFloat(style.outlineWidth)||0,kind:style.outlineStyle};})()`);
        check(focus.visible && focus.width >= 3 && focus.kind !== "none", `${trip.path} ${width}px focus was not visibly restored`);
        focusChecks += 1;
        viewports += 1;
      }
    }
    check(browserErrors.length === 0, `Browser exceptions observed (${browserErrors.length})`);
    process.stdout.write(`BROWSER PASS viewports=${viewports} navigation=${navigationChecks} thumbnails=${thumbnailChecks} dialogs=${dialogChecks} focus=${focusChecks} overflow=0 exceptions=0\n`);
  } finally {
    try { socket?.close(); } catch {}
    if (chrome.exitCode === null) chrome.kill();
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}

try {
  const discovered = new Map();
  for (const route of locales) discovered.set(route.locale, await discoverTrip(route));
  process.stdout.write(`DISCOVERY PASS locales=${discovered.size} trips=${discovered.size}\n`);
  await verifyBrowser(discovered);
  process.stdout.write(`PASS assertions=${assertions}\n`);
} catch (error) {
  process.stderr.write(`FAIL ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
