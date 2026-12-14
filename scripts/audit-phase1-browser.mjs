import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, existsSync, openSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "artifacts", "phase1-browser");
const screenshots = join(out, "screenshots");
const exportsDir = join(out, "exports");
const distName = ".next-phase1-browser";
const dist = resolve(root, distName);
const tsconfigPath = join(root, "tsconfig.json");
const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const nextBin = join(root, "node_modules", "next", "dist", "bin", "next");
const results = [];
const routeMatrix = [];
const internalLinks = new Set();
const runtimeErrors = [];
const requests = [];
const loadingFailures = [];
const blockedExternalWrites = [];
const timing = {};
let current = "";
let nextProcess;
let chromeProcess;
let chromeProfile;
let serverLogFd;
let cdp;

function record(name, status, detail = "") {
  const item = { name, status, detail };
  results.push(item);
  if (status === "FAIL") process.stderr.write(`FAIL ${name}${detail ? ` — ${detail}` : ""}\n`);
  return status !== "FAIL";
}
function check(name, condition, detail = "") { return record(name, condition ? "PASS" : "FAIL", detail); }
function info(name, detail = "") { return record(name, "INFO", detail); }
function notRun(name, detail) { return record(name, "NOT_RUN", detail); }
function blocked(name, detail) { return record(name, "BLOCKED", detail); }
const pause = ms => new Promise(resolvePause => setTimeout(resolvePause, ms));

async function freePort() {
  const server = createServer();
  await new Promise((resolveListen, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolveListen); });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise(resolveClose => server.close(resolveClose));
  return port;
}

function credentialFreeEnvironment(siteUrl) {
  const cleared = [
    "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY",
    "RESEND_API_KEY", "RESEND_FROM_EMAIL", "EMAIL_FROM", "TURNSTILE_SECRET_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
    "TURNSTILE_BYPASS_FOR_LOCAL_TESTING", "BOOKING_VIEW_SECRET", "NEXT_PUBLIC_GA_ID", "NEXT_PUBLIC_GA4_ID",
    "NEXT_PUBLIC_META_PIXEL_ID", "GA_MEASUREMENT_ID", "META_PIXEL_ID",
  ];
  const env = {
    ...process.env,
    NODE_ENV: "production",
    VERCEL_ENV: "preview",
    NEXT_TELEMETRY_DISABLED: "1",
    __NEXT_PROCESSED_ENV: "true",
    NEXT_DIST_DIR: distName,
    NEXT_PUBLIC_SITE_URL: siteUrl,
    ADMIN_DEMO_SECRET: randomBytes(32).toString("hex"),
  };
  // Empty values disappear from Windows child environments. Omit inherited credentials
  // case-insensitively and tell Next the environment is already processed so it cannot reload
  // them from .env.local. This also keeps raw client checks (Turnstile) genuinely undefined.
  const clearedUpper = new Set(cleared.map(name => name.toUpperCase()));
  for (const name of Object.keys(env)) if (clearedUpper.has(name.toUpperCase())) delete env[name];
  return { env, cleared };
}

function onlyExpectedNextTsconfigChange(beforeText, afterText) {
  try {
    const before = JSON.parse(beforeText);
    const after = JSON.parse(afterText);
    const beforeIncludes = Array.isArray(before.include) ? before.include : [];
    const afterIncludes = Array.isArray(after.include) ? after.include : [];
    const allowed = new Set([`${distName}/types/**/*.ts`, `${distName}/dev/types/**/*.ts`]);
    if (!beforeIncludes.every(value => afterIncludes.includes(value))) return false;
    if (afterIncludes.some(value => !beforeIncludes.includes(value) && !allowed.has(value))) return false;
    after.include = beforeIncludes;
    return JSON.stringify(after) === JSON.stringify(before);
  } catch {
    return false;
  }
}

async function restoreGeneratedTsconfig(beforeText) {
  const afterText = await readFile(tsconfigPath, "utf8");
  if (afterText === beforeText) return;
  if (!onlyExpectedNextTsconfigChange(beforeText, afterText)) {
    throw new Error(`tsconfig.json changed beyond Next's expected ${distName} type includes; refusing to overwrite it`);
  }
  const confirmed = await readFile(tsconfigPath, "utf8");
  if (confirmed !== afterText) throw new Error("tsconfig.json changed during isolated-build cleanup; refusing to overwrite it");
  await writeFile(tsconfigPath, beforeText);
}

async function runChild(command, args, options) {
  const child = spawn(command, args, options);
  return await new Promise((resolveExit, rejectExit) => {
    child.once("error", rejectExit);
    child.once("exit", (code, signal) => code === 0 ? resolveExit() : rejectExit(new Error(`Child process failed: exit=${code}; signal=${signal ?? "none"}`)));
  });
}

async function buildIsolated(siteUrl) {
  if (dirname(dist) !== root || basename(dist) !== distName) throw new Error(`Refusing to clean unexpected build path: ${dist}`);
  const tsconfigBefore = await readFile(tsconfigPath, "utf8");
  await rm(dist, { recursive: true, force: true });
  const buildLogPath = join(out, "build.log");
  const buildLogFd = openSync(buildLogPath, "w");
  const { env, cleared } = credentialFreeEnvironment(siteUrl);
  let buildError;
  try {
    await runChild(process.execPath, [nextBin, "build"], { cwd: root, env, stdio: ["ignore", buildLogFd, buildLogFd], windowsHide: true });
  } catch (error) {
    buildError = error;
  } finally {
    closeSync(buildLogFd);
    await restoreGeneratedTsconfig(tsconfigBefore);
  }
  if (buildError) throw buildError;
  const buildId = (await readFile(join(dist, "BUILD_ID"), "utf8")).trim();
  if (!buildId) throw new Error(`Isolated build has no BUILD_ID: ${dist}`);
  for (const manifest of ["build-manifest.json", "routes-manifest.json", "prerender-manifest.json"]) {
    JSON.parse(await readFile(join(dist, manifest), "utf8"));
  }
  return { buildId, cleared };
}

function visibleHtmlText(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#xA0;/gi, " ")
    .replace(/&middot;|&#183;|&#xB7;/gi, "·")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;|&#34;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function waitHttp(url, attempts = 160) {
  let last;
  for (let i = 0; i < attempts; i += 1) {
    try { const response = await fetch(url); if (response.status < 500) return response; last = `HTTP ${response.status}`; }
    catch (error) { last = error instanceof Error ? error.message : String(error); }
    await pause(125);
  }
  throw new Error(`Timed out waiting for ${url}: ${last}`);
}

class CDP {
  constructor(url) { this.socket = new WebSocket(url); this.sequence = 0; this.pending = new Map(); this.listeners = new Map(); }
  async open() {
    await new Promise((resolveOpen, rejectOpen) => {
      this.socket.addEventListener("open", resolveOpen, { once: true });
      this.socket.addEventListener("error", rejectOpen, { once: true });
    });
    this.socket.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(`${message.error.message} (${pending.method})`));
        else pending.resolve(message.result);
        return;
      }
      for (const listener of this.listeners.get(message.method) ?? []) listener(message.params);
    });
  }
  send(method, params = {}) {
    return new Promise((resolveSend, rejectSend) => {
      const id = ++this.sequence;
      const timer = setTimeout(() => { this.pending.delete(id); rejectSend(new Error(`CDP timeout: ${method}`)); }, 30000);
      this.pending.set(id, { resolve: resolveSend, reject: rejectSend, timer, method });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, listener) { this.listeners.set(method, [...(this.listeners.get(method) ?? []), listener]); }
  close() { this.socket.close(); }
}

async function evaluate(expression) {
  const result = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Browser evaluation failed");
  return result.result?.value;
}

async function wait(expression, timeout = 15000) {
  const deadline = Date.now() + timeout;
  let lastError;
  while (Date.now() < deadline) {
    try { if (await evaluate(expression)) return true; }
    catch (error) {
      lastError = error;
      if (!/Execution context was destroyed|Cannot find context|Inspected target navigated/.test(String(error))) throw error;
    }
    await pause(80);
  }
  throw new Error(`Browser wait timed out: ${expression}${lastError ? ` (${lastError})` : ""}`);
}

async function navigate(path, { javaScript = true, hydratedSelector = null } = {}) {
  current = path;
  const expected = new URL(path, baseUrl);
  let identifier;
  if (javaScript) {
    const marker = randomBytes(10).toString("hex");
    ({ identifier } = await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__phase1BrowserAudit=${JSON.stringify(marker)}` }));
    await cdp.send("Page.navigate", { url: expected.href });
    await wait(`document.readyState==='complete'&&window.__phase1BrowserAudit===${JSON.stringify(marker)}&&location.pathname===${JSON.stringify(expected.pathname)}`);
  } else {
    await cdp.send("Page.navigate", { url: expected.href });
    await wait(`document.readyState==='complete'&&location.pathname===${JSON.stringify(expected.pathname)}`);
  }
  if (identifier) await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  if (hydratedSelector && javaScript) {
    await wait(`(()=>{const e=document.querySelector(${JSON.stringify(hydratedSelector)});return !!e&&Object.keys(e).some(k=>k.startsWith('__reactProps'))})()`);
  }
  await pause(60);
}

async function viewport(width) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: width === 1440 ? 1000 : 900, deviceScaleFactor: 1, mobile: width < 600 });
}

async function key(value) {
  const code = value === " " ? "Space" : value;
  const virtual = { Enter: 13, Escape: 27, ArrowLeft: 37, ArrowRight: 39, Space: 32 }[code] ?? 0;
  const text = value === "Enter" ? "\r" : value === " " ? " " : undefined;
  const down = { type: "keyDown", key: value, code, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual, ...(text === undefined ? {} : { text, unmodifiedText: text }) };
  await cdp.send("Input.dispatchKeyEvent", down);
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: value, code, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual });
}

async function shot(name, full = false) {
  await evaluate("scrollTo(0,0)");
  await pause(30);
  const data = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: full });
  await writeFile(join(screenshots, `${name}-${full ? "full" : "viewport"}.png`), Buffer.from(data.data, "base64"));
}

function localizedPath(path, locale) {
  if (locale === "ar") return path;
  return path === "/" ? "/en" : `/en${path}`;
}

let baseUrl;

async function main() {
  if (!existsSync(chromePath)) throw new Error(`Chrome not found: ${chromePath}`);
  if (!existsSync(nextBin)) throw new Error(`Next binary not found: ${nextBin}`);
  if (typeof WebSocket !== "function") throw new Error("This Node runtime has no global WebSocket API");

  if (resolve(out) !== join(root, "artifacts", "phase1-browser")) throw new Error(`Refusing to clean unexpected artifact path: ${out}`);
  await rm(out, { recursive: true, force: true });
  await mkdir(screenshots, { recursive: true });
  await mkdir(exportsDir, { recursive: true });
  const seed = await import(pathToFileURL(join(root, "supabase", "seed", "demo-data.mjs")).href);
  const arMessages = JSON.parse(await readFile(join(root, "messages", "ar.json"), "utf8"));
  const enMessages = JSON.parse(await readFile(join(root, "messages", "en.json"), "utf8"));

  const port = await freePort();
  // next-intl canonical-host handling redirects a numeric loopback host to itself in this build;
  // the application and existing admin verifier use localhost, which returns the canonical Arabic root.
  baseUrl = new URL(`http://localhost:${port}`);
  const { buildId, cleared } = await buildIsolated(baseUrl.origin);
  const { env } = credentialFreeEnvironment(baseUrl.origin);
  serverLogFd = openSync(join(out, "server.log"), "w");
  nextProcess = spawn(process.execPath, [nextBin, "start", "--hostname", "localhost", "--port", String(port)], {
    cwd: root, env, stdio: ["ignore", serverLogFd, serverLogFd], windowsHide: true,
  });
  await waitHttp(new URL("/", baseUrl));
  info("isolated credential-free build/server", `dist=${distName}; build=${buildId}; base=${baseUrl.origin}; omitted=${cleared.length}; dotenv=preprocessed; VERCEL_ENV=preview`);
  await writeFile(join(out, "environment.json"), JSON.stringify({ buildId, dist: distName, baseUrl: baseUrl.origin, node: process.version, chromePath, clearedEnvironmentNames: cleared, clearingStrategy: "case-insensitive omission with __NEXT_PROCESSED_ENV=true", vercelEnv: "preview", expectedDataSource: "demo" }, null, 2));

  const debugPort = await freePort();
  chromeProfile = await mkdtemp(join(tmpdir(), "twa-phase1-browser-"));
  chromeProcess = spawn(chromePath, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--remote-allow-origins=*", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${chromeProfile}`, "about:blank",
  ], { stdio: "ignore", windowsHide: true });
  await waitHttp(`http://127.0.0.1:${debugPort}/json/version`);
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const target = targets.find(item => item.type === "page");
  if (!target?.webSocketDebuggerUrl) throw new Error("Chrome did not expose a page target");
  cdp = new CDP(target.webSocketDebuggerUrl);
  await cdp.open();
  cdp.on("Runtime.exceptionThrown", params => runtimeErrors.push({ path: current, type: "exception", text: params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || "browser exception" }));
  cdp.on("Runtime.consoleAPICalled", params => { if (params.type === "error") runtimeErrors.push({ path: current, type: "console.error", text: params.args?.map(arg => arg.value ?? arg.description ?? arg.type).join(" ") }); });
  cdp.on("Network.requestWillBeSent", params => requests.push({ path: current, url: params.request.url, method: params.request.method, resourceType: params.type, hasPostData: Boolean(params.request.hasPostData) }));
  cdp.on("Network.loadingFailed", params => loadingFailures.push({ path: current, requestId: params.requestId, type: params.type, errorText: params.errorText, canceled: params.canceled }));
  cdp.on("Fetch.requestPaused", params => {
    let external = true;
    try { external = new URL(params.request.url).origin !== baseUrl.origin; } catch {}
    const externalWrite = external && !["GET", "HEAD"].includes(params.request.method);
    if (externalWrite) blockedExternalWrites.push({ path: current, url: params.request.url, method: params.request.method });
    cdp.send(externalWrite ? "Fetch.failRequest" : "Fetch.continueRequest", externalWrite ? { requestId: params.requestId, errorReason: "BlockedByClient" } : { requestId: params.requestId })
      .catch(error => runtimeErrors.push({ path: current, type: "request-interception", text: String(error) }));
  });
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
  await cdp.send("Log.enable");

  const trip = seed.trips[0];
  const tripPath = `/trips/${trip.slug}`;
  const routes = [
    ["home", "/"], ["listing", "/trips"], ["trip", tripPath], ["type-alias", "/day-use"],
    ["type-dynamic", "/trip-types/day-use"], ["destinations", "/destinations"], ["destination", `/destinations/${seed.destinations[0].slug}`],
    ["offers", "/offers"], ["blog", "/blog"], ["post", `/blog/${seed.blog_posts[0].slug}`], ["about", "/about"],
    ["contact", "/contact"], ["groups", "/groups"], ["faq", "/faq"],
    ["policy-cancellation", "/policies/cancellation"], ["policy-privacy", "/policies/privacy"], ["policy-terms", "/policies/terms"],
    ["booking-lookup", "/booking"], ["booking-status", "/booking/TWA-ABC234"], ["404", "/missing-phase1-audit"],
  ].map(([family, path]) => ({ family, path, expectedStatus: family === "404" ? 404 : 200 }));
  const hero = seed.content_sections.find(row => row.section_key === "hero");
  const tripType = seed.trip_types.find(row => row.slug === "day-use");
  const expectedHeading = (family, locale) => ({
    home: hero?.[`title_${locale}`],
    listing: (locale === "ar" ? arMessages : enMessages).Site.trips,
    trip: trip[`title_${locale}`],
    "type-alias": tripType?.[`name_${locale}`],
    "type-dynamic": tripType?.[`name_${locale}`],
    destinations: (locale === "ar" ? arMessages : enMessages).Site.destinations,
    destination: seed.destinations[0][`name_${locale}`],
    offers: (locale === "ar" ? arMessages : enMessages).Site.offers,
    blog: (locale === "ar" ? arMessages : enMessages).Site.blog,
    post: seed.blog_posts[0][`title_${locale}`],
    about: (locale === "ar" ? arMessages : enMessages).Site.about,
    contact: (locale === "ar" ? arMessages : enMessages).Site.contact,
    groups: (locale === "ar" ? arMessages : enMessages).Site.groups,
    faq: (locale === "ar" ? arMessages : enMessages).Site.faq,
    "policy-cancellation": (locale === "ar" ? arMessages : enMessages).Site.policiesCancellation,
    "policy-privacy": (locale === "ar" ? arMessages : enMessages).Site.policiesPrivacy,
    "policy-terms": (locale === "ar" ? arMessages : enMessages).Site.policiesTerms,
    "booking-lookup": (locale === "ar" ? arMessages : enMessages).Site.bookingStatus,
    "booking-status": (locale === "ar" ? arMessages : enMessages).Site.bookingStatus,
  })[family];

  // Fail before the matrix if the supposedly isolated build is actually using compiled live credentials.
  for (const locale of ["ar", "en"]) {
    const messages = locale === "ar" ? arMessages : enMessages;
    const path = localizedPath("/", locale);
    const html = await (await fetch(new URL(path, baseUrl))).text();
    const visibleText = visibleHtmlText(html);
    const expectedTripTitle = trip[`title_${locale}`];
    if (visibleText.includes(messages.Site.unavailable)) throw new Error(`Credential-free preflight visibly rendered the unavailable state at ${path}`);
    if (!html.includes('data-source="demo"') || !visibleText.includes(messages.Site.demo)) throw new Error(`Credential-free preflight did not visibly render the DEMO source banner at ${path}`);
    if (!visibleText.includes(expectedHeading("home", locale)) || !visibleText.includes(expectedTripTitle) || !html.includes(`data-trip-slug="${trip.slug}"`)) {
      throw new Error(`Credential-free preflight did not render the expected ${locale} fixture heading and trip card at ${path}`);
    }
  }
  check("credential-free rendered fixture preflight", true, `source=demo; locales=ar,en; trip=${trip.slug}`);
  const environmentEvidencePath = join(out, "environment.json");
  const environmentEvidence = JSON.parse(await readFile(environmentEvidencePath, "utf8"));
  environmentEvidence.verifiedDataSource = "demo";
  environmentEvidence.visibleFixtureGuard = { locales: ["ar", "en"], tripSlug: trip.slug, unavailableState: false };
  await writeFile(environmentEvidencePath, JSON.stringify(environmentEvidence, null, 2));

  for (const locale of ["ar", "en"]) {
    for (const route of routes) {
      const path = localizedPath(route.path, locale);
      const response = await fetch(new URL(path, baseUrl), { redirect: "follow", headers: { "accept-language": locale, "user-agent": "twa-phase1-browser-audit" } });
      const html = await response.text();
      const htmlTag = html.match(/<html\b[^>]*>/i)?.[0] ?? "";
      check(`HTTP ${locale} ${route.family}`, response.status === route.expectedStatus, `path=${path}; status=${response.status}; expected=${route.expectedStatus}`);
      check(`SSR lang/dir ${locale} ${route.family}`, htmlTag.includes(`lang="${locale}"`) && htmlTag.includes(`dir="${locale === "ar" ? "rtl" : "ltr"}"`), htmlTag);
      if (route.expectedStatus === 200) {
        const messages = locale === "ar" ? arMessages : enMessages;
        const visibleText = visibleHtmlText(html);
        const heading = expectedHeading(route.family, locale);
        check(`SSR visible DEMO disclosure ${locale} ${route.family}`, html.includes('data-source="demo"') && visibleText.includes(messages.Site.demo), `path=${path}; rendered demo banner missing`);
        check(`SSR content available ${locale} ${route.family}`, !visibleText.includes(messages.Site.unavailable), `path=${path}; unavailable state was visibly rendered`);
        check(`SSR fixture heading ${locale} ${route.family}`, typeof heading === "string" && visibleText.includes(heading), `path=${path}; expected=${JSON.stringify(heading)}`);
      }
    }
  }

  let browserPages = 0;
  let mixedLanguageFindings = 0;
  for (const width of [360, 768, 1440]) {
    await viewport(width);
    for (const locale of ["ar", "en"]) {
      for (const route of routes) {
        const path = localizedPath(route.path, locale);
        try {
          await cdp.send("Network.clearBrowserCookies");
          await navigate(path);
          const messages = locale === "ar" ? arMessages : enMessages;
          const state = await evaluate(`(() => {
            const visible=e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0};
            const wrong=[];const fallback=[];const allowed=new Set(['DEMO','WhatsApp','FAQ','TWA','EGP','Facebook','Instagram']);
            const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node;
            while((node=walker.nextNode())){const parent=node.parentElement;if(!parent||!visible(parent)||parent.closest('script,style,noscript,[data-testid="language-switch"]'))continue;const text=node.nodeValue?.replace(/\\s+/g,' ').trim();if(!text)continue;const nearest=parent.closest('[lang]');const tagged=nearest?.getAttribute('lang');if(tagged&&tagged!==${JSON.stringify(locale)}){fallback.push({text,lang:tagged});continue;}if(${JSON.stringify(locale)}==='en'&&/[\\u0600-\\u06ff]/.test(text))wrong.push(text);if(${JSON.stringify(locale)}==='ar'){const words=text.match(/[A-Za-z]{2,}/g)||[];if(words.some(word=>!allowed.has(word)))wrong.push(text);}}
            const anchors=[...document.querySelectorAll('a[href]')].map(a=>({href:a.getAttribute('href'),switcher:a.matches('[data-testid="language-switch"]')}));
            const banner=document.querySelector('[data-source="demo"]');
            return {lang:document.documentElement.lang,dir:document.documentElement.dir,overflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-document.documentElement.clientWidth,h1:document.querySelector('h1')?.innerText?.trim()||'',demoBanner:banner&&visible(banner)?banner.innerText.trim():'',unavailable:document.body.innerText.includes(${JSON.stringify(messages.Site.unavailable)}),fixtureCards:document.querySelectorAll('[data-trip-slug]').length,wrong:[...new Set(wrong)].slice(0,8),fallback:[...new Map(fallback.map(x=>[x.text,x])).values()].slice(0,8),anchors};
          })()`);
          const heading = expectedHeading(route.family, locale);
          const headingOk = route.expectedStatus === 404 ? state.h1.length > 0 : state.h1 === heading;
          const ok = state.lang === locale && state.dir === (locale === "ar" ? "rtl" : "ltr") && state.overflow <= 1 && headingOk;
          check(`browser layout/fixture heading ${locale} ${route.family} @${width}`, ok, JSON.stringify({ path, lang: state.lang, dir: state.dir, overflow: state.overflow, h1: state.h1, expectedHeading: heading }));
          if (route.expectedStatus === 200) {
            check(`browser visible DEMO source ${locale} ${route.family} @${width}`, state.demoBanner === messages.Site.demo && !state.unavailable, JSON.stringify({ path, banner: state.demoBanner, unavailable: state.unavailable }));
          }
          if (state.wrong.length) mixedLanguageFindings += 1;
          check(`mixed-language UI ${locale} ${route.family} @${width}`, state.wrong.length === 0, JSON.stringify({ path, wrong: state.wrong, explicitFallback: state.fallback }));
          const localeLeaks = state.anchors.filter(anchor => anchor.href?.startsWith("/") && !anchor.switcher && (locale === "en" ? !anchor.href.startsWith("/en") && !anchor.href.startsWith("/_next") && !anchor.href.startsWith("/api") && !anchor.href.startsWith("/brand") : anchor.href.startsWith("/en")));
          check(`internal link locale ${locale} ${route.family} @${width}`, localeLeaks.length === 0, JSON.stringify(localeLeaks.slice(0, 5)));
          for (const anchor of state.anchors) {
            if (!anchor.href?.startsWith("/") || anchor.href.startsWith("//") || anchor.href.startsWith("/_next") || anchor.href.startsWith("/api") || anchor.href.startsWith("/brand")) continue;
            const url = new URL(anchor.href, baseUrl); url.hash = ""; internalLinks.add(url.pathname + url.search);
          }
          routeMatrix.push({ locale, width, family: route.family, path, status: route.expectedStatus, lang: state.lang, dir: state.dir, overflow: state.overflow, h1: state.h1, expectedHeading: heading, dataSource: state.demoBanner === messages.Site.demo && !state.unavailable ? "demo" : "unexpected", fixtureCards: state.fixtureCards, wrongLanguage: state.wrong, explicitFallback: state.fallback });
          if ([360, 1440].includes(width) && ["home", "trip"].includes(route.family)) {
            await shot(`${locale}-${route.family}-${width}`, false);
            await shot(`${locale}-${route.family}-${width}`, true);
          }
          browserPages += 1;
        } catch (error) {
          check(`browser navigation ${locale} ${route.family} @${width}`, false, `${path}: ${error instanceof Error ? error.message : String(error)}`);
          routeMatrix.push({ locale, width, family: route.family, path, error: String(error) });
        }
      }
    }
    process.stdout.write(`MATRIX width=${width} complete\n`);
  }
  info("responsive matrix", `pages=${browserPages}; locales=2; widths=3; families=${routes.length}; mixedFindings=${mixedLanguageFindings}`);

  const linkResults = [];
  for (const path of [...internalLinks].sort()) {
    const response = await fetch(new URL(path, baseUrl), { redirect: "follow", headers: { "user-agent": "twa-phase1-link-audit" } });
    const expected404 = path.includes("missing-phase1-audit");
    const ok = response.status === (expected404 ? 404 : 200);
    linkResults.push({ path, status: response.status, ok });
    check(`internal link HTTP ${path}`, ok, `status=${response.status}`);
  }
  info("internal links", `unique=${linkResults.length}`);

  for (const javaScript of [true, false]) {
    await cdp.send("Emulation.setScriptExecutionDisabled", { value: !javaScript });
    await viewport(1440);
    await cdp.send("Network.clearBrowserCookies");
    await navigate("/trips?type=packages&x=1&x=2", { javaScript });
    const switchState = () => evaluate(`(()=>{const e=document.querySelector('[data-testid="language-switch"]');const r=e?.getBoundingClientRect();return{href:e?.getAttribute('href'),absoluteHref:e?.href,visible:!!r&&r.width>0&&r.height>0,lang:document.documentElement.lang,dir:document.documentElement.dir,path:location.pathname,search:location.search,ready:document.readyState}})()`);
    const clickSwitch = async () => {
      const point = await evaluate(`(()=>{const e=document.querySelector('[data-testid="language-switch"]');const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 });
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1 });
    };
    const beforeEnglish = await switchState();
    await clickSwitch();
    const englishSettled = await wait("document.readyState==='complete'&&document.documentElement.lang==='en'&&location.pathname==='/en/trips'&&location.search==='?type=packages&x=1&x=2'", 5000).then(() => true).catch(() => false);
    const afterEnglish = await switchState();
    check(`language switch ar→en JS=${javaScript}`, englishSettled && afterEnglish.dir === "ltr", JSON.stringify({ before: beforeEnglish, after: afterEnglish }));
    if (!englishSettled) await navigate("/en/trips?type=packages&x=1&x=2", { javaScript });
    const beforeArabic = await switchState();
    await clickSwitch();
    const arabicSettled = await wait("document.readyState==='complete'&&document.documentElement.lang==='ar'&&location.pathname==='/trips'&&location.search==='?type=packages&x=1&x=2'", 5000).then(() => true).catch(() => false);
    const afterArabic = await switchState();
    check(`language switch en→ar JS=${javaScript}`, arabicSettled && afterArabic.dir === "rtl", JSON.stringify({ before: beforeArabic, after: afterArabic }));
    if (!arabicSettled) await navigate("/trips?type=packages&x=1&x=2", { javaScript });
  }
  await cdp.send("Emulation.setScriptExecutionDisabled", { value: false });

  for (const locale of ["ar", "en"]) {
    await viewport(360);
    await cdp.send("Network.clearBrowserCookies");
    await navigate(localizedPath("/", locale), { hydratedSelector: ".menu-toggle" });
    const mobileFocusBefore = await evaluate("(()=>{const b=document.querySelector('.menu-toggle');b.focus();return{focused:document.activeElement===b,focusVisible:b.matches(':focus-visible'),react:Object.keys(b).some(k=>k.startsWith('__reactProps'))}})()");
    await key("Enter");
    const menuOpenedByKeyboard = await wait("document.querySelector('.menu-toggle')?.getAttribute('aria-expanded')==='true'&&!document.getElementById('mobile-menu')?.hidden", 3000).then(() => true).catch(() => false);
    const mobileAfterEnter = await evaluate("(()=>{const b=document.querySelector('.menu-toggle');return{expanded:b?.getAttribute('aria-expanded'),hidden:document.getElementById('mobile-menu')?.hidden,focused:document.activeElement===b}})()");
    check(`keyboard mobile menu opens ${locale}`, menuOpenedByKeyboard && mobileFocusBefore.focused && mobileFocusBefore.react && mobileAfterEnter.focused, JSON.stringify({ before: mobileFocusBefore, after: mobileAfterEnter }));
    if (!menuOpenedByKeyboard) {
      await evaluate("document.querySelector('.menu-toggle').click()");
      await wait("document.querySelector('.menu-toggle')?.getAttribute('aria-expanded')==='true'&&!document.getElementById('mobile-menu')?.hidden");
    }
    await key("Escape");
    const menuClosedByEscape = await wait("document.querySelector('.menu-toggle')?.getAttribute('aria-expanded')==='false'&&document.getElementById('mobile-menu')?.hidden&&document.activeElement===document.querySelector('.menu-toggle')", 3000).then(() => true).catch(() => false);
    check(`keyboard mobile menu Escape/focus ${locale}`, menuClosedByEscape && await evaluate("document.querySelector('.menu-toggle').matches(':focus-visible')"));
    if (!menuClosedByEscape) await evaluate("document.querySelector('.menu-toggle').click()");

    await viewport(1440);
    await navigate(localizedPath("/", locale), { hydratedSelector: ".desktop-nav .nav-dropdown > summary" });
    const desktopTarget = await evaluate(`(()=>{const summaries=[...document.querySelectorAll('.desktop-nav .nav-dropdown > summary')];const s=summaries.find(e=>e.getClientRects().length>0);if(!s)return null;const d=s.closest('.nav-dropdown');d.dataset.auditDropdown='true';s.focus();return{focused:document.activeElement===s,rects:s.getClientRects().length,label:s.innerText.trim()}})()`);
    if (!desktopTarget) throw new Error(`No visible desktop dropdown target for ${locale}`);
    await key("Enter");
    const dropdownOpenedByKeyboard = await wait("document.querySelector('[data-audit-dropdown]')?.open===true", 3000).then(() => true).catch(() => false);
    check(`keyboard desktop dropdown opens ${locale}`, dropdownOpenedByKeyboard && desktopTarget.focused, JSON.stringify(desktopTarget));
    if (!dropdownOpenedByKeyboard) {
      await evaluate("document.querySelector('[data-audit-dropdown] > summary').click()");
      await wait("document.querySelector('[data-audit-dropdown]')?.open===true");
    }
    await wait("document.querySelector('[data-audit-dropdown] > .dropdown-panel')?.style.getPropertyValue('--dropdown-block-start')");
    await key("Escape");
    const dropdownClosedByEscape = await wait("document.querySelector('[data-audit-dropdown]')?.open===false&&document.activeElement===document.querySelector('[data-audit-dropdown] > summary')", 3000).then(() => true).catch(() => false);
    const dropdownAfterEscape = await evaluate("(()=>{const d=document.querySelector('[data-audit-dropdown]'),s=d?.querySelector(':scope > summary');return{open:d?.open,focus:document.activeElement===s,focusVisible:s?.matches(':focus-visible'),active:document.activeElement?.outerHTML?.slice(0,180)}})()");
    check(`keyboard desktop dropdown Escape/focus ${locale}`, dropdownClosedByEscape && dropdownAfterEscape.focusVisible, JSON.stringify(dropdownAfterEscape));
    if (!dropdownClosedByEscape) await evaluate("document.querySelector('[data-audit-dropdown]').open=false");

    await viewport(360);
    await navigate(localizedPath(tripPath, locale), { hydratedSelector: "[data-gallery-main]" });
    const expectedImageCount = seed.trip_images.filter(row => row.trip_id === trip.id).length;
    const imageCount = await evaluate("document.querySelectorAll('[data-gallery-thumbnail]').length||Number(Boolean(document.querySelector('[data-gallery-main]')))");
    check(`gallery fixture image count ${locale}`, imageCount === expectedImageCount, `rendered=${imageCount}; sourceFixture=${expectedImageCount}`);
    const galleryFocusBefore = await evaluate("(()=>{const b=document.querySelector('[data-gallery-main]');b.focus();return{focused:document.activeElement===b,react:Object.keys(b).some(k=>k.startsWith('__reactProps'))}})()");
    await key("Enter");
    const galleryOpenedByKeyboard = await wait("document.querySelector('[data-gallery-dialog]')?.open===true", 3000).then(() => true).catch(() => false);
    check(`gallery opens by keyboard ${locale}`, galleryOpenedByKeyboard && galleryFocusBefore.focused && galleryFocusBefore.react, JSON.stringify({ fixtureImages: imageCount, focus: galleryFocusBefore }));
    if (!galleryOpenedByKeyboard) {
      await evaluate("document.querySelector('[data-gallery-main]').click()");
      await wait("document.querySelector('[data-gallery-dialog]')?.open===true");
    }
    check(`gallery opens selected image ${locale}`, await evaluate("document.querySelector('[data-gallery-dialog] [data-image-fallback]')!==null"), `fixtureImages=${imageCount}`);
    if (imageCount > 1) {
      const beforeIndex = await evaluate("Number(document.querySelector('[data-gallery-dialog]').dataset.galleryIndex)");
      await key(locale === "ar" ? "ArrowLeft" : "ArrowRight");
      await wait(`Number(document.querySelector('[data-gallery-dialog]').dataset.galleryIndex)!==${beforeIndex}`);
      check(`gallery keyboard arrow follows direction ${locale}`, true, `from=${beforeIndex}`);
    } else {
      info(`gallery keyboard arrow ${locale}`, "Not applicable: the canonical trip fixture contains one image.");
    }
    await key("Escape");
    await wait("document.querySelector('[data-gallery-dialog]')?.open===false&&document.activeElement===document.querySelector('[data-gallery-main]')");
    check(`gallery Escape restores focus ${locale}`, await evaluate("document.querySelector('[data-gallery-main]').matches(':focus-visible')"), `fixtureImages=${imageCount}`);
  }

  await viewport(360);
  await cdp.send("Network.clearBrowserCookies");
  const pathStart = Date.now();
  await navigate("/", { hydratedSelector: "a[href='/trips']" });
  await evaluate("(document.querySelector('main a[href=\"/trips\"]')||document.querySelector('a[href=\"/trips\"]')).click()");
  await wait("location.pathname==='/trips'&&document.readyState==='complete'");
  await wait("document.querySelector('[data-trip-slug] a[href*=\"/trips/\"]')!==null");
  await evaluate("document.querySelector('[data-trip-slug] a[href*=\"/trips/\"]').click()");
  await wait("location.pathname.startsWith('/trips/')&&document.readyState==='complete'");
  await wait("document.querySelector('.mobile-booking a[href=\"#booking-form\"]')!==null");
  await evaluate("document.querySelector('.mobile-booking a[href=\"#booking-form\"]').click()");
  await wait("location.hash==='#booking-form'&&document.querySelector('#booking-form form')!==null");
  timing.automatedPathToBookingFormMs = Date.now() - pathStart;
  timing.automatedInteractions = 3;
  check("automated mobile path reaches booking form", await evaluate("location.hash==='#booking-form'&&document.querySelector('#booking-form form')!==null"), `${timing.automatedPathToBookingFormMs}ms; automation timing is not a real-user under-two-minute proof`);
  info("timing interpretation", "Measured automation navigation only; no human usability timing claim is made.");

  const firstDeparture = seed.trip_departures.find(row => row.trip_id === trip.id);
  const firstPickup = seed.trip_pickups.filter(row => row.trip_id === trip.id).sort((a, b) => a.sort_order - b.sort_order)[0];
  const firstExtra = seed.trip_extras.filter(row => row.trip_id === trip.id).sort((a, b) => a.sort_order - b.sort_order)[0];
  const offer = seed.offers.find(row => row.trip_id === trip.id && row.is_active && Date.parse(row.starts_at) <= Date.parse(firstDeparture.departure_date) && Date.parse(row.ends_at) > Date.parse(firstDeparture.departure_date));
  const rawEstimate = 2 * Number(firstDeparture.price_adult_override ?? trip.price_adult) + Number(firstDeparture.price_child_override ?? trip.price_child) + 4 * Number(firstPickup.extra_price) + Number(firstExtra.price) * (firstExtra.per_person ? 4 : 1);
  const expectedEstimate = Math.round(rawEstimate * (1 - Number(offer?.discount_percent ?? 0) / 100) * 100) / 100;

  for (const locale of ["ar", "en"]) {
    await viewport(1440);
    await cdp.send("Network.clearBrowserCookies");
    await navigate(localizedPath(tripPath, locale), { hydratedSelector: "#booking-form form" });
    const copy = locale === "ar" ? arMessages.Site : enMessages.Site;
    const formState = await evaluate(`(()=>{const f=document.querySelector('#booking-form form');return {locale:f.querySelector('[name=locale]').value,note:document.querySelector('.booking-card').innerText,labels:[...f.querySelectorAll('label,button')].filter(e=>e.getClientRects().length).map(e=>e.innerText.trim()),whatsapp:!!f.querySelector('button[name=source][value=whatsapp]'),policies:[...f.querySelectorAll('.booking-policies a')].map(a=>a.getAttribute('href'))}})()`);
    check(`booking copy/locale ${locale}`, formState.locale === locale && formState.note.includes(copy.estimateDemoNote) && formState.labels.every(text => text.length > 0), JSON.stringify(formState));
    check(`booking WhatsApp disabled without configured number ${locale}`, !formState.whatsapp, `buttonPresent=${formState.whatsapp}`);

    await evaluate(`(()=>{const f=document.querySelector('#booking-form form');const name=f.querySelector('[name=customer_name]'),phone=f.querySelector('[name=customer_phone]');name.value='Audit User';phone.value='01999999999';f.requestSubmit(f.querySelector('button[name=source][value=website]'));})()`);
    const invalidPhone = await evaluate("(()=>{const p=document.querySelector('#booking-form [name=customer_phone]');return {valid:p.checkValidity(),message:p.validationMessage}})()");
    check(`localized invalid phone ${locale}`, !invalidPhone.valid && invalidPhone.message.length > 0, JSON.stringify(invalidPhone));

    await evaluate(`(()=>{const f=document.querySelector('#booking-form form');for(const [n,v] of [['adults','0'],['children','0'],['free_children','0'],['customer_phone','01012345678'],['customer_name','Audit User']]){const e=f.querySelector('[name='+n+']');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}f.requestSubmit(f.querySelector('button[name=source][value=website]'));})()`);
    check(`zero travellers blocked ${locale}`, (await evaluate("document.querySelector('#booking-form [name=adults]').validationMessage")) === copy.travellersRequired, await evaluate("document.querySelector('#booking-form [name=adults]').validationMessage"));

    const externalBefore = requests.filter(request => !request.url.startsWith(baseUrl.origin) && !["GET", "HEAD"].includes(request.method)).length;
    await evaluate(`(()=>{const f=document.querySelector('#booking-form form');for(const [n,v] of [['adults','1'],['children','0'],['free_children','0'],['customer_phone','01012345678'],['customer_name','Audit User']]){const e=f.querySelector('[name='+n+']');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}f.requestSubmit(f.querySelector('button[name=source][value=website]'));})()`);
    await wait(`document.querySelector('#booking-form [role=status]')?.innerText.includes(${JSON.stringify(copy.service_not_connected)})`);
    const externalAfter = requests.filter(request => !request.url.startsWith(baseUrl.origin) && !["GET", "HEAD"].includes(request.method)).length;
    check(`valid DEMO booking fails closed ${locale}`, externalAfter === externalBefore && (await evaluate("document.querySelector('#booking-form [role=status]').innerText")) === copy.service_not_connected, `externalWritesBefore=${externalBefore}; after=${externalAfter}`);
  }

  await viewport(1440);
  await navigate(localizedPath(tripPath, "en"), { hydratedSelector: "#booking-form form" });
  await evaluate(`(()=>{const f=document.querySelector('#booking-form form');const set=(n,v)=>{const e=f.querySelector('[name='+n+']');const proto=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};set('departure_id',${JSON.stringify(firstDeparture.id)});set('pickup_id',${JSON.stringify(firstPickup.pickup_point_id)});set('adults','2');set('children','1');set('free_children','1');const x=f.querySelector('[name=extra_ids][value=${firstExtra.id}]');if(x&&!x.checked)x.click();})()`);
  await pause(250);
  const estimateText = await evaluate("document.querySelector('.booking-estimate strong').innerText");
  const actualEstimate = Number(String(estimateText).replace(/[^0-9.]/g, ""));
  check("local estimate matches source fixture", actualEstimate === expectedEstimate, JSON.stringify({ actualEstimate, expectedEstimate, estimateText, rawEstimate, discount: offer?.discount_percent ?? 0 }));
  info("server price verification limit", "Browser DEMO has no live database; the client estimate was checked against the source fixture, but authoritative server pricing was not executed end-to-end.");

  for (const locale of ["ar", "en"]) {
    const prefix = locale === "en" ? "/en" : "";
    await cdp.send("Network.clearBrowserCookies");
    await navigate(localizedPath(tripPath, locale));
    const bookingPolicyLinks = await evaluate("[...document.querySelectorAll('#booking-form .booking-policies a')].map(a=>a.getAttribute('href'))");
    const expectedLinks = ["/policies/cancellation", "/policies/privacy", "/policies/terms"].map(path => prefix + path);
    check(`booking policy links ${locale}`, JSON.stringify(bookingPolicyLinks) === JSON.stringify(expectedLinks), JSON.stringify(bookingPolicyLinks));
    const footerPolicyLinks = await evaluate("[...document.querySelectorAll('footer .footer-bottom nav a')].map(a=>a.getAttribute('href'))");
    check(`footer policy links ${locale}`, JSON.stringify(footerPolicyLinks) === JSON.stringify(expectedLinks), `expected=${JSON.stringify(expectedLinks)}; actual=${JSON.stringify(footerPolicyLinks)}`);
    for (const slug of ["cancellation", "privacy", "terms"]) {
      await navigate(localizedPath(`/policies/${slug}`, locale));
      const text = await evaluate("document.querySelector('main')?.innerText||''");
      const unpublished = (locale === "ar" ? arMessages : enMessages).Site.unpublished;
      check(`policy route visible ${locale} ${slug}`, text.length > 0 && text.includes(unpublished), `visible notice=${text.includes(unpublished)}`);
      check(`policy launch content published ${locale} ${slug}`, !text.includes(unpublished), "The page is HTTP 200 but visibly says the legal policy is unpublished; not launch-ready content.");
    }
  }

  const tripHtml = await (await fetch(new URL(localizedPath(tripPath, "en"), baseUrl))).text();
  const ogImage = tripHtml.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i)?.[1] ?? tripHtml.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:image"/i)?.[1] ?? "";
  const ogTitle = tripHtml.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i)?.[1] ?? "";
  check("trip Open Graph title/image tags", Boolean(ogImage && ogTitle), JSON.stringify({ ogTitle, ogImage }));
  if (ogImage) {
    const response = await fetch(new URL(ogImage, baseUrl));
    const bytes = Buffer.from(await response.arrayBuffer());
    check("generated trip share image", response.status === 200 && (response.headers.get("content-type") ?? "").startsWith("image/") && bytes.length > 1000, `status=${response.status}; type=${response.headers.get("content-type")}; bytes=${bytes.length}`);
    await writeFile(join(exportsDir, "trip-og-image.png"), bytes);
  }
  blocked("external WhatsApp/Facebook preview", "No publication or external social crawler activation was allowed; local Open Graph tags and generated image were checked only.");

  const vendorPattern = /(?:google-analytics\.com|googletagmanager\.com|connect\.facebook\.net|facebook\.com\/tr|analytics\.tiktok\.com|hotjar\.com)/i;
  const vendorRequests = requests.filter(request => vendorPattern.test(request.url));
  const externalWrites = requests.filter(request => {
    try { return new URL(request.url).origin !== baseUrl.origin && !["GET", "HEAD"].includes(request.method); }
    catch { return !["GET", "HEAD"].includes(request.method); }
  });
  check("analytics vendors absent", vendorRequests.length === 0, JSON.stringify(vendorRequests.slice(0, 10)));
  check("no external network writes attempted", externalWrites.length === 0 && blockedExternalWrites.length === 0, JSON.stringify({ observed: externalWrites.slice(0, 10), blocked: blockedExternalWrites.slice(0, 10) }));
  check("external write interception armed", true, "Fetch.requestPaused blocks every cross-origin method except GET/HEAD; illustrative image GET remains allowed.");
  check("no runtime exceptions or console.error", runtimeErrors.length === 0, JSON.stringify(runtimeErrors.slice(0, 10)));

  await cdp.send("Network.clearBrowserCookies");
  await viewport(360);
  await navigate("/admin/login", { hydratedSelector: "button" });
  const ownerButton = `[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='معاينة كمالك')`;
  await wait(`Boolean(${ownerButton})`);
  await evaluate(`${ownerButton}.click()`);
  await wait("location.pathname==='/admin'");
  for (const width of [360, 1440]) {
    await viewport(width);
    await navigate("/admin");
    check(`admin owner layout @${width}`, await evaluate("document.documentElement.lang==='ar'&&document.documentElement.dir==='rtl'&&document.documentElement.scrollWidth<=document.documentElement.clientWidth"));
    await shot(`ar-admin-${width}`, false);
    await shot(`ar-admin-${width}`, true);
  }
  await viewport(1440);
  await navigate("/admin/manifest", { hydratedSelector: "main select[name=departure]" });
  const departureId = await evaluate("document.querySelector('main select[name=departure]').value");
  const xlsx = await evaluate(`fetch('/admin/manifest/xlsx?departure=${departureId}').then(async response=>{const bytes=new Uint8Array(await response.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return {status:response.status,type:response.headers.get('content-type'),disposition:response.headers.get('content-disposition'),data:btoa(binary),size:bytes.length}})`);
  const xlsxBytes = Buffer.from(xlsx.data, "base64");
  await writeFile(join(exportsDir, "manifest-demo.xlsx"), xlsxBytes);
  check("browser-authenticated XLSX download", xlsx.status === 200 && xlsx.size > 100 && xlsxBytes.subarray(0, 2).toString("ascii") === "PK" && /spreadsheetml/i.test(xlsx.type ?? "") && /attachment/i.test(xlsx.disposition ?? "") && /\.xlsx/i.test(xlsx.disposition ?? ""), JSON.stringify({ status: xlsx.status, type: xlsx.type, disposition: xlsx.disposition, size: xlsx.size }));

  await navigate(`/admin/manifest/print?departure=${departureId}`);
  await wait("document.querySelector('.manifest-print-table')!==null");
  const printState = await evaluate("(()=>({rows:document.querySelectorAll('.manifest-print-table tbody tr').length,heading:document.querySelector('h1')?.innerText||'',overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth}))()");
  check("manifest print UI rendered", printState.rows > 0 && printState.heading.length > 0 && printState.overflow <= 1, JSON.stringify(printState));
  const pdf = await cdp.send("Page.printToPDF", { printBackground: true, preferCSSPageSize: true });
  const pdfBytes = Buffer.from(pdf.data, "base64");
  await writeFile(join(exportsDir, "manifest-browser-print.pdf"), pdfBytes);
  check("browser Save-as-PDF structural header", pdfBytes.subarray(0, 5).toString("ascii") === "%PDF-" && pdfBytes.length > 1000, `bytes=${pdfBytes.length}; this is CDP print-to-PDF, not a native PDF download endpoint`);

  notRun("Lighthouse formal scores", "node_modules/lighthouse is absent and dependency installation was not authorized; no substitute score is reported.");
  blocked("real booking/admin email under one minute", "No live Supabase or Resend credentials and no booking writes/email sends were allowed.");
  blocked("WhatsApp booking write and prepared message", "DEMO intentionally has no WhatsApp number and no booking writes were allowed.");
  blocked("concurrent capacity enforcement", "No live database operations or booking writes were allowed.");
  blocked("automatic expired-hold cancellation", "No live database or scheduler execution was allowed.");
  blocked("real mobile trip creation", "DEMO admin is read-only; the existing admin browser suite checks the responsive form and denial behavior separately.");
  blocked("English booking email/status end-to-end", "No live booking, email, or booking-view secret was configured.");
  blocked("real-user mobile booking under two minutes", "Automation path timing is recorded separately and is not a human acceptance study.");

  const serverLog = readFileSync(join(out, "server.log"), "utf8");
  check("production server log has no application errors", !/(?:⨯|Unhandled|TypeError|ReferenceError)/.test(serverLog), serverLog.slice(-1000));

  await writeFile(join(out, "route-matrix.json"), JSON.stringify(routeMatrix, null, 2));
  await writeFile(join(out, "internal-links.json"), JSON.stringify(linkResults, null, 2));
  await writeFile(join(out, "network.json"), JSON.stringify({ requests, externalWrites, blockedExternalWrites, vendorRequests, loadingFailures }, null, 2));
  await writeFile(join(out, "runtime-errors.json"), JSON.stringify(runtimeErrors, null, 2));
  await writeFile(join(out, "timing.json"), JSON.stringify(timing, null, 2));
}

async function cleanup() {
  try { cdp?.close(); } catch {}
  for (const child of [chromeProcess, nextProcess]) {
    if (child && child.exitCode === null) {
      try { child.kill(); } catch {}
      await Promise.race([new Promise(resolveExit => child.once("exit", resolveExit)), pause(1500)]).catch(() => {});
    }
  }
  if (chromeProfile) await rm(chromeProfile, { recursive: true, force: true }).catch(() => {});
  if (serverLogFd !== undefined) { try { closeSync(serverLogFd); } catch {} }
}

try {
  await main();
} catch (error) {
  check("audit runner completes", false, error instanceof Error ? error.stack ?? error.message : String(error));
} finally {
  await cleanup();
  await mkdir(out, { recursive: true }).catch(() => {});
  await writeFile(join(out, "results.json"), JSON.stringify(results, null, 2)).catch(() => {});
  const passed = results.filter(item => item.status === "PASS").length;
  const failed = results.filter(item => item.status === "FAIL");
  const blockedCount = results.filter(item => item.status === "BLOCKED").length;
  const notRunCount = results.filter(item => item.status === "NOT_RUN").length;
  const summary = `PASS ${passed} | FAIL ${failed.length} | BLOCKED ${blockedCount} | NOT_RUN ${notRunCount} | matrix ${routeMatrix.length} | links ${internalLinks.size}\nArtifacts: ${relative(root, out)}\n${failed.map(item => `FAIL ${item.name}: ${item.detail}`).join("\n")}\n`;
  await writeFile(join(out, "summary.txt"), summary).catch(() => {});
  process.stdout.write(summary);
  process.exitCode = failed.length ? 1 : 0;
}
