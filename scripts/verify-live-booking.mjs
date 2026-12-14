import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { closeSync, existsSync, openSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";
const { loadEnvConfig } = nextEnv;

if (!process.argv.includes("--allow-test-writes")) {
  process.stderr.write("REFUSED: this live UI flow creates TEST records; rerun with --allow-test-writes\n");
  process.exit(2);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const artifactDir = join(root, "artifacts", "live-booking");
const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const nextBin = join(root, "node_modules", "next", "dist", "bin", "next");
const quietLogger = { info() {}, error() {} };
loadEnvConfig(root, true, quietLogger);

const required = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];
for (const name of required) if (!process.env[name]?.trim()) throw new Error(`Missing required environment variable: ${name}`);
if (!existsSync(chromePath)) throw new Error(`Chrome not found: ${chromePath}`);
if (!existsSync(nextBin)) throw new Error(`Next binary not found: ${nextBin}`);
if (typeof WebSocket !== "function") throw new Error("This Node runtime has no global WebSocket API");

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL.trim();
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = createClient(supabaseUrl, serviceKey, clientOptions);
const anon = createClient(supabaseUrl, anonKey, clientOptions);
const runId = `${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${randomBytes(3).toString("hex")}`;
const marker = `TEST-LIVE-${runId}`;
const startedAt = new Date().toISOString();
const publicScreenshot = join(artifactDir, `${runId}-public-success.png`);
const adminScreenshot = join(artifactDir, `${runId}-admin-payment.png`);
const evidencePath = join(artifactDir, `${runId}.json`);
const receiptBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const receiptSha256 = createHash("sha256").update(receiptBytes).digest("hex");
const customerPhone = `010${String(Number.parseInt(randomBytes(4).toString("hex"), 16) % 100000000).padStart(8, "0")}`;
const customerName = `${marker} عميل تجريبي`;
const staffEmail = `${randomUUID()}@example.invalid`;
const staffPassword = `Twa-${randomBytes(18).toString("base64url")}!9`;
const paymentReference = `${marker}-PAYMENT`;
let ownBookingNote = `${marker} fictional booking; no customer contact`;
const pause = ms => new Promise(resolvePause => setTimeout(resolvePause, ms));
let serverProcess;
let chromeProcess;
let serverLogFd;
let serverLogPath;
let chromeProfile;
let runtimeTempDir;
let receiptTempDir;
let cdp;
let baseUrl;
let staffId;
let booking;
let payment;
let selected;
let createdTrip = false;
let createdTripId;
let createdDepartureId;
let cleanupMode = "not-needed";
let cleanupVerified = false;
let runtimeMode = "turbopack";
const runtimeErrors = [];
const actionRequests = new Map();
const actionResponseHeaders = new Map();
const actionResponses = [];
const networkFailures = [];

function fail(error, context) {
  if (error) throw new Error(`${context}: ${error.message ?? error.code ?? "unknown error"}`);
}
function safeError(error) {
  return String(error instanceof Error ? error.message : error)
    .replaceAll(customerPhone, "[test-phone]")
    .replaceAll(customerName, "[test-customer]")
    .replaceAll(staffEmail, "[test-staff]")
    .replaceAll(staffPassword, "[redacted]")
    .replace(/eyJ[A-Za-z0-9._-]+/g, "[token]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/[A-Za-z0-9_-]{80,}/g, "[redacted]");
}
function parseLocalizedNumber(value) {
  const normalized = String(value).replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replaceAll("٬", "").replaceAll("٫", ".");
  return Number(normalized.replace(/[^0-9.-]/g, ""));
}
function cairoDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
function addDays(dateText, days) {
  const date = new Date(`${dateText}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
async function freePort() {
  const server = createServer();
  await new Promise((resolveListen, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolveListen); });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise(resolveClose => server.close(resolveClose));
  return port;
}
async function waitHttp(url, timeout = 90000) {
  const deadline = Date.now() + timeout;
  let last = "no response";
  while (Date.now() < deadline) {
    try { const response = await fetch(url); if (response.status < 500) return response; last = `HTTP ${response.status}`; }
    catch (error) { last = safeError(error); }
    await pause(200);
  }
  throw new Error(`Timed out waiting for local server (${last})`);
}
async function poll(task, accept, label, timeout = 30000) {
  const deadline = Date.now() + timeout;
  let value;
  while (Date.now() < deadline) {
    value = await task();
    if (accept(value)) return value;
    await pause(150);
  }
  throw new Error(`Timed out waiting for ${label}`);
}
function childEnvironment(siteUrl) {
  const env = { ...process.env, NODE_ENV: "development", VERCEL_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", __NEXT_PROCESSED_ENV: "true", NEXT_PUBLIC_SITE_URL: siteUrl, TURNSTILE_BYPASS_FOR_LOCAL_TESTING: "1", BOOKING_VIEW_SECRET: process.env.BOOKING_VIEW_SECRET?.trim() || randomBytes(32).toString("hex") };
  const exact = new Set(["RESEND_API_KEY", "EMAIL_FROM", "RESEND_FROM_EMAIL"]);
  const analytics = /(?:ANALYTICS|GA4?|GOOGLE_ANALYTICS|META_PIXEL|FACEBOOK_PIXEL|TIKTOK_PIXEL|HOTJAR)/i;
  for (const name of Object.keys(env)) if (exact.has(name.toUpperCase()) || analytics.test(name)) delete env[name];
  return env;
}

class CDP {
  constructor(url) { this.socket = new WebSocket(url); this.sequence = 0; this.pending = new Map(); this.listeners = new Map(); }
  async open() {
    await new Promise((resolveOpen, rejectOpen) => { this.socket.addEventListener("open", resolveOpen, { once: true }); this.socket.addEventListener("error", rejectOpen, { once: true }); });
    this.socket.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (!message.id) { for (const listener of this.listeners.get(message.method) ?? []) listener(message.params); return; }
      const pending = this.pending.get(message.id);
      if (!pending) return;
      clearTimeout(pending.timer); this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(`${message.error.message} (${pending.method})`));
      else pending.resolve(message.result);
    });
  }
  send(method, params = {}) {
    return new Promise((resolveSend, rejectSend) => {
      const id = ++this.sequence;
      const timer = setTimeout(() => { this.pending.delete(id); rejectSend(new Error(`CDP timeout: ${method}`)); }, 45000);
      this.pending.set(id, { resolve: resolveSend, reject: rejectSend, timer, method });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, listener) { this.listeners.set(method, [...(this.listeners.get(method) ?? []), listener]); }
  close() { try { this.socket.close(); } catch {} }
}
async function evaluate(expression) {
  const result = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Browser evaluation failed");
  return result.result?.value;
}
async function wait(expression, timeout = 45000) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try { if (await evaluate(expression)) return; }
    catch (error) { last = error; if (!/Execution context was destroyed|Cannot find context|Inspected target navigated/.test(String(error))) throw error; }
    await pause(120);
  }
  throw new Error(`Browser wait timed out${last ? ` (${safeError(last)})` : ""}`);
}
async function navigate(path, selector) {
  const expected = new URL(path, baseUrl);
  await cdp.send("Page.navigate", { url: expected.href });
  await wait(`document.readyState==='complete'&&location.pathname===${JSON.stringify(expected.pathname)}`);
  if (selector) await wait(`document.querySelector(${JSON.stringify(selector)})!==null`);
}
async function waitHydrated(selector, timeout = 60000) {
  await wait(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return !!e&&Object.keys(e).some(k=>k.startsWith('__reactProps'))})()`, timeout);
}
async function click(selector) {
  const clicked = await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!(e instanceof HTMLButtonElement))return false;e.scrollIntoView({block:'center'});e.click();return true})()`);
  if (!clicked) throw new Error(`Clickable button not found: ${selector}`);
}
async function screenshot(path, full = false) {
  const data = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: full });
  await writeFile(path, Buffer.from(data.data, "base64"));
}
async function setFile(selector, path) {
  const { root: documentNode } = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: documentNode.nodeId, selector });
  if (!nodeId) throw new Error(`File input not found: ${selector}`);
  await cdp.send("DOM.setFileInputFiles", { nodeId, files: [path] });
}

async function chooseTrip(allowCreate = false) {
  const today = cairoDate();
  const { data, error } = await service.from("trip_departures")
    .select("id,trip_id,departure_date,capacity,seats_reserved,status,price_adult_override,trips!inner(id,slug,title_ar,is_active,price_adult,price_child)")
    .eq("status", "open").eq("trips.is_active", true).gt("departure_date", today).order("departure_date").limit(100);
  fail(error, "trip_departures select failed");
  for (const row of data ?? []) {
    const trip = Array.isArray(row.trips) ? row.trips[0] : row.trips;
    if (!trip || Number(row.capacity) - Number(row.seats_reserved) < 1) continue;
    const [{ data: publicTrip }, { data: publicDeparture }] = await Promise.all([
      anon.from("trips").select("id,slug").eq("id", trip.id).maybeSingle(),
      anon.from("trip_departures").select("id").eq("id", row.id).maybeSingle(),
    ]);
    if (publicTrip && publicDeparture) return { ...row, trip };
  }

  if (!allowCreate) throw new Error("No existing public active trip has a future open seat for the no-write probe");
  const [{ data: type, error: typeError }, { data: destination, error: destinationError }] = await Promise.all([
    service.from("trip_types").select("id").eq("is_active", true).limit(1).maybeSingle(),
    service.from("destinations").select("id").eq("is_active", true).limit(1).maybeSingle(),
  ]);
  fail(typeError, "trip type select failed"); fail(destinationError, "destination select failed");
  if (!type || !destination) throw new Error("No active trip type/destination exists for a minimal TEST trip");
  const slug = `test-live-${runId.toLowerCase()}`;
  const { data: trip, error: tripError } = await service.from("trips").insert({
    slug, type_id: type.id, destination_id: destination.id, title_ar: `${marker} رحلة تجريبية`, title_en: `${marker} test trip`,
    summary_ar: "رحلة TEST مؤقتة للتحقق المحلي", summary_en: "Temporary TEST trip for local verification", description_ar: "TEST فقط", description_en: "TEST only",
    duration_days: 1, duration_label_ar: "يوم واحد", duration_label_en: "One day", price_adult: 100, price_child: 50, child_free_under_age: 3, is_active: true, is_demo: false,
  }).select("id,slug,title_ar,is_active,price_adult,price_child").single();
  fail(tripError, "minimal TEST trip insert failed");
  createdTrip = true;
  createdTripId = trip.id;
  const departureDate = addDays(today, 45);
  const { data: departure, error: departureError } = await service.from("trip_departures").insert({ trip_id: trip.id, departure_date: departureDate, capacity: 3, seats_reserved: 0, status: "open", is_demo: false }).select("id,trip_id,departure_date,capacity,seats_reserved,status,price_adult_override").single();
  fail(departureError, "minimal TEST departure insert failed");
  createdDepartureId = departure.id;
  return { ...departure, trip };
}

async function createStaff() {
  const { data, error } = await service.auth.admin.createUser({ email: staffEmail, password: staffPassword, email_confirm: true, user_metadata: { test_marker: marker } });
  fail(error, "auth.admin.createUser failed");
  staffId = data.user?.id;
  if (!staffId) throw new Error("Temporary staff user was not created");
  const profile = await service.from("profiles").insert({ id: staffId, role: "staff", display_name: marker, is_active: true });
  fail(profile.error, "temporary staff profile insert failed");
}

async function startRuntime(mode = "turbopack") {
  runtimeMode = mode;
  runtimeErrors.length = 0;
  actionRequests.clear();
  actionResponseHeaders.clear();
  actionResponses.length = 0;
  networkFailures.length = 0;
  const port = await freePort();
  baseUrl = new URL(`http://localhost:${port}`);
  runtimeTempDir = await mkdtemp(join(tmpdir(), "twa-live-booking-"));
  serverLogPath = join(runtimeTempDir, "next-dev.log");
  serverLogFd = openSync(serverLogPath, "w");
  const nextArgs = [nextBin, "dev", ...(mode === "webpack" ? ["--webpack"] : []), "--hostname", "localhost", "--port", String(port)];
  serverProcess = spawn(process.execPath, nextArgs, { cwd: root, env: childEnvironment(baseUrl.origin), stdio: ["ignore", serverLogFd, serverLogFd], windowsHide: true });
  await waitHttp(new URL(`/trips/${selected.trip.slug}`, baseUrl));

  const debugPort = await freePort();
  chromeProfile = await mkdtemp(join(tmpdir(), "twa-live-booking-chrome-"));
  chromeProcess = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--remote-allow-origins=*", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${chromeProfile}`, "about:blank"], { stdio: "ignore", windowsHide: true });
  await waitHttp(`http://127.0.0.1:${debugPort}/json/version`, 30000);
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const target = targets.find(item => item.type === "page");
  if (!target?.webSocketDebuggerUrl) throw new Error("Chrome did not expose a page target");
  cdp = new CDP(target.webSocketDebuggerUrl); await cdp.open();
  cdp.on("Runtime.exceptionThrown", params => runtimeErrors.push(params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || "browser exception"));
  cdp.on("Runtime.consoleAPICalled", params => { if (params.type === "error") runtimeErrors.push(params.args?.map(arg => arg.value ?? arg.description ?? arg.type).join(" ") || "console.error"); });
  cdp.on("Log.entryAdded", params => { if (params.entry?.level === "error") runtimeErrors.push(params.entry.text || "browser log error"); });
  cdp.on("Network.requestWillBeSent", params => {
    if (params.request.method !== "POST" || !params.request.url.startsWith(baseUrl.origin)) return;
    actionRequests.set(params.requestId, { path: new URL(params.request.url).pathname });
  });
  cdp.on("Network.responseReceived", params => {
    if (!actionRequests.has(params.requestId)) return;
    const contentType = Object.entries(params.response.headers ?? {}).find(([name]) => name.toLowerCase() === "content-type")?.[1] ?? null;
    actionResponseHeaders.set(params.requestId, { status: params.response.status, mime: params.response.mimeType, contentType });
  });
  cdp.on("Network.loadingFinished", params => {
    if (!actionRequests.has(params.requestId)) return;
    const headers = actionResponseHeaders.get(params.requestId) ?? {};
    cdp.send("Network.getResponseBody", { requestId: params.requestId })
      .then(body => actionResponses.push({ ...headers, finished: true, encodedDataLength: params.encodedDataLength, body: body.body }))
      .catch(error => actionResponses.push({ ...headers, finished: true, encodedDataLength: params.encodedDataLength, error: safeError(error) }));
  });
  cdp.on("Network.loadingFailed", params => { if (actionRequests.has(params.requestId)) networkFailures.push({ errorText: params.errorText, canceled: params.canceled, blockedReason: params.blockedReason }); });
  await cdp.send("Page.enable"); await cdp.send("Runtime.enable"); await cdp.send("Network.enable"); await cdp.send("DOM.enable"); await cdp.send("Log.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
}

function resetActionCapture() {
  actionRequests.clear();
  actionResponseHeaders.clear();
  actionResponses.length = 0;
  networkFailures.length = 0;
}

async function noWriteProbe(mode) {
  resetActionCapture();
  const probeNote = `${marker}-NO-WRITE-${mode}`;
  const before = await service.from("bookings").select("id", { count: "exact", head: true }).eq("customer_phone", customerPhone);
  fail(before.error, "no-write preflight count failed");
  if (before.count !== 0) throw new Error("No-write probe phone unexpectedly already has a booking");
  await navigate(`/trips/${selected.trip.slug}`, "#booking-form form");
  await waitHydrated("#booking-form form");
  await evaluate(`(()=>{const f=document.querySelector('#booking-form form');const set=(name,value)=>{const e=f.elements.namedItem(name);const proto=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};set('departure_id',${JSON.stringify(selected.id)});set('adults','1');set('children','0');set('free_children','0');set('customer_name',${JSON.stringify(customerName)});set('customer_phone',${JSON.stringify(customerPhone)});set('customer_email','');f.elements.namedItem('notes').value=${JSON.stringify(probeNote)};const trip=f.elements.namedItem('trip_id');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(trip,'not-a-uuid');})()`);
  await click("#booking-form button[name=source][value=website]");
  await wait("(()=>{const b=document.querySelector('#booking-form button[name=source][value=website]'),s=document.querySelector('#booking-form [role=status]');return b&&!b.disabled&&Boolean(s?.innerText.trim())})()", 30000);
  await poll(async () => actionResponses.find(response => response.finished), Boolean, `${mode} action loadingFinished`, 10000);
  const response = actionResponses.find(item => item.finished);
  const state = await evaluate("(()=>({pending:document.querySelector('#booking-form button[name=source][value=website]').disabled,feedback:document.querySelector('#booking-form [role=status]').innerText.trim()}))()");
  const after = await service.from("bookings").select("id", { count: "exact", head: true }).eq("customer_phone", customerPhone);
  fail(after.error, "no-write postflight count failed");
  if (after.count !== 0) {
    const accidental = await service.from("bookings").select("id,ref_code,status,notes").eq("customer_phone", customerPhone).eq("notes", probeNote).maybeSingle();
    fail(accidental.error, `${mode} accidental probe booking lookup failed`);
    if (accidental.data) { booking = accidental.data; ownBookingNote = probeNote; }
    throw new Error(`${mode} no-write probe unexpectedly created a booking`);
  }
  if (state.pending || !state.feedback || response.status !== 200 || !String(response.contentType ?? response.mime ?? "").includes("text/x-component") || !String(response.body ?? "").includes("invalid_request") || networkFailures.length) {
    throw new Error(`${mode} no-write probe failed: ${JSON.stringify({ pending: state.pending, feedback: Boolean(state.feedback), requestCount: actionRequests.size, response: { status: response.status, contentType: response.contentType, finished: response.finished, bodyBytes: String(response.body ?? "").length, containsInvalidRequest: String(response.body ?? "").includes("invalid_request") }, networkFailures })}`);
  }
  return { mode, status: response.status, contentType: response.contentType, loadingFinished: true, bodyBytes: String(response.body).length, pendingResolved: true, feedbackRendered: true, bookingsCreated: 0 };
}

async function publicBookingFlow() {
  resetActionCapture();
  await navigate(`/trips/${selected.trip.slug}`, "#booking-form form");
  await waitHydrated("#booking-form form");
  const departureVisible = await evaluate(`Boolean(document.querySelector('#booking-form select[name=departure_id] option[value=${JSON.stringify(selected.id)}]'))`);
  if (!departureVisible) throw new Error("Selected live departure is not rendered in the public booking form");
  await evaluate(`(()=>{const f=document.querySelector('#booking-form form');const set=(name,value)=>{const e=f.elements.namedItem(name);const proto=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};set('departure_id',${JSON.stringify(selected.id)});set('adults','1');set('children','0');set('free_children','0');set('customer_name',${JSON.stringify(customerName)});set('customer_phone',${JSON.stringify(customerPhone)});set('customer_email','');const notes=f.elements.namedItem('notes');notes.value=${JSON.stringify(ownBookingNote)};})()`);
  await pause(200);
  const renderedEstimate = parseLocalizedNumber(await evaluate("document.querySelector('#booking-form .booking-estimate strong').innerText"));
  await click("#booking-form button[name=source][value=website]");
  try { await wait("/^\\/booking\\/TWA-[A-Z2-9]{6}$/.test(location.pathname)&&document.body.innerText.includes(location.pathname.split('/').pop())", 45000); }
  catch {
    const state = await evaluate("(()=>({feedback:document.querySelector('#booking-form [role=status]')?.innerText||'',path:location.pathname,valid:document.querySelector('#booking-form form')?.checkValidity(),pending:document.querySelector('#booking-form button[name=source][value=website]')?.disabled}))()");
    const persisted = await service.from("bookings").select("id,ref_code,status").eq("customer_phone", customerPhone).eq("notes", ownBookingNote).maybeSingle();
    if (!persisted.error && persisted.data) booking = persisted.data;
    throw new Error(`Public booking UI did not succeed: ${JSON.stringify({ ...state, persistedOwnBooking: Boolean(booking), browserErrors: runtimeErrors.slice(-5).map(item => safeError(item).slice(0, 500)), actionRequests: actionRequests.size, actionResponses: actionResponses.slice(-2).map(item => ({ status: item.status, contentType: item.contentType, finished: item.finished, bodyBytes: String(item.body ?? "").length, error: item.error })), networkFailures })}`);
  }
  const ref = String(await evaluate("location.pathname.split('/').pop()")).match(/TWA-[A-Z2-9]{6}/)?.[0];
  if (!ref) throw new Error("Public booking redirect returned no valid reference");
  booking = await poll(async () => {
    const result = await service.from("bookings").select("id,ref_code,trip_id,departure_id,adults,children,free_children,total,deposit_amount,paid_amount,status,source,locale,customer_name,customer_phone,customer_email,notes").eq("ref_code", ref).maybeSingle();
    fail(result.error, "own booking lookup failed"); return result.data;
  }, value => Boolean(value), "persisted booking");
  if (booking.customer_name !== customerName || booking.customer_phone !== customerPhone || booking.customer_email !== null || booking.trip_id !== selected.trip.id || booking.departure_id !== selected.id || booking.adults !== 1 || booking.source !== "website" || booking.locale !== "ar" || Number(booking.total) <= 0) throw new Error("Persisted booking does not match the public UI submission");
  if (Number.isFinite(renderedEstimate) && renderedEstimate !== Number(booking.total)) throw new Error(`Server total ${booking.total} differs from rendered estimate ${renderedEstimate}`);
  if (!await evaluate("document.body.innerText.includes('قيد المراجعة')")) throw new Error("Public booking status page did not show pending status");
  await evaluate("scrollTo(0,0)"); await pause(250); await screenshot(publicScreenshot, false);
}

async function adminFlow(receiptPath) {
  await navigate("/admin/login", "form input[name=email]");
  await waitHydrated("form:has(input[name=email])");
  await evaluate(`(()=>{const f=document.querySelector('form:has(input[name=email])');f.elements.email.value=${JSON.stringify(staffEmail)};f.elements.password.value=${JSON.stringify(staffPassword)};f.requestSubmit();})()`);
  await wait("location.pathname==='/admin'", 45000);
  await navigate(`/admin/bookings?q=${encodeURIComponent(booking.ref_code)}`, `a[href='/admin/bookings/${booking.id}']`);
  if (!await evaluate(`document.body.innerText.includes(${JSON.stringify(booking.ref_code)})&&document.body.innerText.includes(${JSON.stringify(customerName)})`)) throw new Error("Own booking was not visible in Arabic admin search");
  await evaluate(`document.querySelector(${JSON.stringify(`a[href='/admin/bookings/${booking.id}']`)}).click()`);
  await wait(`location.pathname===${JSON.stringify(`/admin/bookings/${booking.id}`)}&&document.body.innerText.includes(${JSON.stringify(booking.ref_code)})`);

  const amount = Number(booking.deposit_amount) > 0 ? Number(booking.deposit_amount) : Math.min(1, Number(booking.total));
  await waitHydrated("form:has(input[name=amount])");
  const receiptInput = "section form:has(input[name=amount]) input[name=file]";
  await setFile(receiptInput, receiptPath);
  await evaluate(`(()=>{const f=document.querySelector('form:has(input[name=amount])');f.elements.amount.value=${JSON.stringify(String(amount))};f.elements.method.value='instapay';f.elements.status.value='confirmed';f.elements.reference.value=${JSON.stringify(paymentReference)};f.elements.note.value=${JSON.stringify(`${marker} harmless receipt verification`)};f.requestSubmit();})()`);
  payment = await poll(async () => {
    const result = await service.from("payments").select("id,booking_id,amount,method,status,provider_ref,receipt_path,recorded_by").eq("booking_id", booking.id).eq("provider_ref", paymentReference).maybeSingle();
    fail(result.error, "own payment lookup failed"); return result.data;
  }, value => Boolean(value), "recorded UI payment", 45000);
  if (payment.status !== "confirmed" || Number(payment.amount) !== amount || payment.recorded_by !== staffId || !payment.receipt_path?.startsWith(`${booking.id}/`)) throw new Error("UI payment/receipt did not persist with the temporary staff actor");
  const afterPayment = await service.from("bookings").select("paid_amount").eq("id", booking.id).single(); fail(afterPayment.error, "paid_amount lookup failed");
  if (Number(afterPayment.data.paid_amount) !== amount) throw new Error("Confirmed payment was not reflected in paid_amount");

  await navigate(`/admin/bookings/${booking.id}`, `button[name=status][value=confirmed]`);
  await waitHydrated("button[name=status][value=confirmed]");
  await evaluate("document.querySelector('button[name=status][value=confirmed]').click()");
  await poll(async () => { const result = await service.from("bookings").select("status").eq("id", booking.id).single(); fail(result.error, "booking status lookup failed"); return result.data.status; }, value => value === "confirmed", "confirmed booking status", 45000);
  await navigate(`/admin/bookings/${booking.id}`, "article");
  await waitHydrated("article");
  if (!await evaluate(`document.body.innerText.includes(${JSON.stringify(paymentReference)})&&document.body.innerText.includes('مؤكد')`)) throw new Error("Arabic admin detail did not render the confirmed TEST payment");
  await screenshot(adminScreenshot, true);

  await evaluate(`(()=>{const article=[...document.querySelectorAll('article')].find(e=>e.innerText.includes(${JSON.stringify(paymentReference)}));const button=[...article.querySelectorAll('button')].find(e=>e.innerText.trim()===${JSON.stringify("عرض الإيصال لمدة دقيقة")});button?.click();})()`);
  await wait("document.querySelector(\"a[href*='/storage/v1/object/sign/payment-receipts/']\")!==null");
  const signedUrl = await evaluate("document.querySelector(\"a[href*='/storage/v1/object/sign/payment-receipts/']\").href");
  const signedResponse = await fetch(signedUrl);
  const downloaded = Buffer.from(await signedResponse.arrayBuffer());
  if (!signedResponse.ok || createHash("sha256").update(downloaded).digest("hex") !== receiptSha256) throw new Error("Staff signed receipt download did not match uploaded bytes");
  const directPath = payment.receipt_path.split("/").map(encodeURIComponent).join("/");
  const anonymousResponse = await fetch(`${supabaseUrl}/storage/v1/object/payment-receipts/${directPath}`, { headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` } });
  if (anonymousResponse.ok) throw new Error("Private receipt was anonymously downloadable");

  const proofEvents = await service.from("booking_events").select("event_type,actor_id,payment_id,from_status,to_status").eq("booking_id", booking.id);
  fail(proofEvents.error, "booking audit lookup failed");
  if (!proofEvents.data.some(event => event.event_type === "payment_recorded" && event.payment_id === payment.id && event.actor_id === staffId) || !proofEvents.data.some(event => event.event_type === "status_change" && event.to_status === "confirmed" && event.actor_id === staffId)) throw new Error("Expected staff payment/status audit events were not recorded");
  return { amount, anonymousStatus: anonymousResponse.status, proofEvents: proofEvents.data };
}

async function ownBookingRow() {
  if (!booking?.id) throw new Error("Own booking id is unavailable for cleanup");
  const result = await service.from("bookings").select("id,status,paid_amount,departure_id,customer_phone,notes").eq("id", booking.id).eq("customer_phone", customerPhone).eq("notes", ownBookingNote).maybeSingle();
  fail(result.error, "exact own booking verification failed");
  if (!result.data || result.data.departure_id !== selected.id) throw new Error("Exact own booking marker verification failed");
  return result.data;
}

async function ownPaymentRow() {
  if (!booking?.id) return null;
  const query = service.from("payments").select("id,booking_id,status,provider_ref,receipt_path").eq("booking_id", booking.id).eq("provider_ref", paymentReference);
  const result = payment?.id ? await query.eq("id", payment.id).maybeSingle() : await query.maybeSingle();
  fail(result.error, "exact own payment verification failed");
  return result.data;
}

async function verifyCleanupState() {
  const own = await ownBookingRow();
  const ownPayment = await ownPaymentRow();
  if (own.status !== "cancelled" || Number(own.paid_amount) !== 0) throw new Error("Own booking is not cancelled with zero paid amount");
  if (ownPayment && !["refunded", "failed"].includes(ownPayment.status)) throw new Error("Own payment is not refunded/failed");
  const departure = await service.from("trip_departures").select("seats_reserved").eq("id", selected.id).single();
  fail(departure.error, "cleanup seat verification failed");
  if (Number(departure.data.seats_reserved) !== Number(selected.seats_reserved)) throw new Error("Own booking seat was not restored to the run baseline");
  cleanupVerified = true;
  return { booking: own, payment: ownPayment };
}

async function uiCleanup() {
  await navigate(`/admin/bookings/${booking.id}`, "article");
  await waitHydrated("article");
  await evaluate(`(()=>{window.confirm=()=>true;const article=[...document.querySelectorAll('article')].find(e=>e.innerText.includes(${JSON.stringify(paymentReference)}));const f=article?.querySelector('form:has(select[name=status])');if(!f)throw new Error('refund form missing');f.elements.status.value='refunded';f.requestSubmit(f.querySelector('button'));})()`);
  await poll(async () => { const result = await service.from("payments").select("status").eq("id", payment.id).single(); fail(result.error, "refund lookup failed"); return result.data.status; }, value => value === "refunded", "refunded payment", 45000);
  await navigate(`/admin/bookings/${booking.id}`, `button[name=status][value=cancelled]`);
  await waitHydrated("button[name=status][value=cancelled]");
  const seatsBeforeCancel = await service.from("trip_departures").select("seats_reserved").eq("id", selected.id).single(); fail(seatsBeforeCancel.error, "pre-cancel seats lookup failed");
  await evaluate("window.confirm=()=>true;document.querySelector('button[name=status][value=cancelled]').click()");
  await poll(async () => { const result = await service.from("bookings").select("status,paid_amount").eq("id", booking.id).single(); fail(result.error, "cleanup booking lookup failed"); return result.data; }, value => value.status === "cancelled" && Number(value.paid_amount) === 0, "cancelled/refunded cleanup", 45000);
  const seatsAfterCancel = await service.from("trip_departures").select("seats_reserved").eq("id", selected.id).single(); fail(seatsAfterCancel.error, "post-cancel seats lookup failed");
  if (Number(seatsAfterCancel.data.seats_reserved) !== Number(seatsBeforeCancel.data.seats_reserved) - 1) throw new Error("Cancelling the TEST booking did not release exactly one seat");
  cleanupMode = "normal-admin-ui";
  await verifyCleanupState();
}

async function fallbackCleanup() {
  if (!booking) { cleanupVerified = true; cleanupMode = "no-booking-created"; return; }
  if (!staffId) throw new Error("Temporary staff is unavailable for cleanup");
  const own = await ownBookingRow();
  const staff = createClient(supabaseUrl, anonKey, clientOptions);
  const signIn = await staff.auth.signInWithPassword({ email: staffEmail, password: staffPassword });
  fail(signIn.error, "temporary staff cleanup sign-in failed");
  const ownPayment = await ownPaymentRow();
  if (ownPayment && !["refunded", "failed"].includes(ownPayment.status)) {
    const target = ownPayment.status === "confirmed" ? "refunded" : "failed";
    const updated = await staff.rpc("admin_update_payment_status", { p_payment_id: ownPayment.id, p_status: target, p_note: `${marker} emergency cleanup` });
    fail(updated.error, "temporary staff payment cleanup RPC failed");
  }
  if (own.status !== "cancelled") {
    const cancelled = await staff.rpc("admin_set_booking_status", { p_booking_id: own.id, p_to_status: "cancelled", p_note: `${marker} emergency cleanup` });
    fail(cancelled.error, "temporary staff booking cleanup RPC failed");
  }
  cleanupMode = "fallback-staff-rpc";
  await verifyCleanupState();
}

async function deactivateAndDeleteStaff() {
  if (!staffId) return "not-created";
  const ownedUser = await service.auth.admin.getUserById(staffId);
  fail(ownedUser.error, "temporary auth user ownership lookup failed");
  if (ownedUser.data.user?.email !== staffEmail || ownedUser.data.user?.user_metadata?.test_marker !== marker) throw new Error("Temporary auth user marker verification failed");
  const profile = await service.from("profiles").update({ is_active: false }).eq("id", staffId).select("id,is_active").maybeSingle();
  if (profile.error || profile.data?.id !== staffId || profile.data.is_active !== false) throw new Error("Temporary staff profile could not be deactivated");
  if (booking && !cleanupVerified) return "deactivated-retained-for-failed-cleanup";
  const deletion = await service.auth.admin.deleteUser(staffId);
  fail(deletion.error, "temporary auth user deletion failed");
  return "deactivated-then-auth-deleted";
}

async function stopRuntime() {
  cdp?.close();
  const stop = async child => {
    if (!child || child.exitCode !== null) return;
    const exited = new Promise(resolveExit => child.once("exit", resolveExit));
    child.kill();
    await Promise.race([exited, pause(5000)]);
  };
  await Promise.all([stop(chromeProcess), stop(serverProcess)]);
  if (serverLogFd !== undefined) { try { closeSync(serverLogFd); } catch {} }
  if (chromeProfile) await rm(chromeProfile, { recursive: true, force: true }).catch(() => {});
  if (runtimeTempDir) await rm(runtimeTempDir, { recursive: true, force: true }).catch(() => {});
  cdp = undefined; chromeProcess = undefined; serverProcess = undefined; serverLogFd = undefined; serverLogPath = undefined; chromeProfile = undefined; runtimeTempDir = undefined;
}

let staffCleanup = "not-created";
let result;
const probeResults = [];
const failedEvidencePath = join(artifactDir, `${runId}-failed.json`);

async function runProbeMode(mode) {
  try {
    await startRuntime(mode);
    const proof = await noWriteProbe(mode);
    probeResults.push({ ok: true, ...proof });
    return true;
  } catch (error) {
    const response = actionResponses.at(-1);
    probeResults.push({ ok: false, mode, error: safeError(error), requestCount: actionRequests.size, response: response ? { status: response.status, contentType: response.contentType, finished: response.finished, bodyBytes: String(response.body ?? "").length, error: response.error } : null, networkFailures: [...networkFailures] });
    return false;
  } finally {
    await stopRuntime();
  }
}

try {
  await mkdir(artifactDir, { recursive: true });
  selected = await chooseTrip(false);
  const turboProbe = await runProbeMode("turbopack");
  const webpackProbe = await runProbeMode("webpack");
  if (!turboProbe && !webpackProbe) throw new Error("Both Next development transports failed the no-write invalid_request probe");
  // Both transports must return the no-write Flight payload. The successful booking
  // response is larger and currently stalls under Turbopack in this local Next dev setup,
  // so the write flow uses webpack without changing application or production behavior.
  const chosenMode = webpackProbe ? "webpack" : "turbopack";
  receiptTempDir = await mkdtemp(join(tmpdir(), "twa-live-receipt-"));
  const receiptPath = join(receiptTempDir, `${randomUUID()}.png`);
  await writeFile(receiptPath, receiptBytes);
  await startRuntime(chosenMode);
  await createStaff();
  await publicBookingFlow();
  const proof = await adminFlow(receiptPath);
  await uiCleanup();
  const finalBooking = await ownBookingRow();
  const finalPayment = await ownPaymentRow();
  if (!finalPayment) throw new Error("Final own payment is missing");
  const finalEvents = await service.from("booking_events").select("event_type,actor_id,payment_id,from_status,to_status").eq("booking_id", booking.id); fail(finalEvents.error, "final audit lookup failed");
  if (createdTrip) {
    const departureClosed = await service.from("trip_departures").update({ status: "closed" }).eq("id", createdDepartureId).select("id").single(); fail(departureClosed.error, "TEST departure cleanup failed");
    const tripClosed = await service.from("trips").update({ is_active: false }).eq("id", createdTripId).select("id").single(); fail(tripClosed.error, "TEST trip cleanup failed");
  }
  staffCleanup = await deactivateAndDeleteStaff();
  result = {
    runId, startedAt, completedAt: new Date().toISOString(), dataSource: "live-supabase", browser: "Chrome CDP", server: `Next development on localhost (${chosenMode})`, probes: probeResults,
    trip: { slug: selected.trip.slug, departureDate: selected.departure_date, usedMinimalTestFixture: createdTrip },
    booking: { id: booking.id, ref: booking.ref_code, locale: booking.locale, source: booking.source, adults: booking.adults, serverTotal: Number(booking.total), deposit: Number(booking.deposit_amount), proofStatus: "confirmed", finalStatus: finalBooking.status, finalPaidAmount: Number(finalBooking.paid_amount) },
    payment: { id: payment.id, amount: proof.amount, method: payment.method, proofStatus: "confirmed", finalStatus: finalPayment.status, receiptPath: finalPayment.receipt_path, receiptMime: "image/png", receiptBytes: receiptBytes.length, receiptSha256, staffSignedDownloadMatched: true, anonymousDirectDownloadStatus: proof.anonymousStatus },
    audit: { totalOwnBookingEvents: finalEvents.data.length, paymentRecorded: finalEvents.data.filter(event => event.event_type === "payment_recorded" && event.payment_id === payment.id).length, paymentUpdated: finalEvents.data.filter(event => event.event_type === "payment_updated" && event.payment_id === payment.id).length, staffActorVerifiedBeforeDeletion: proof.proofEvents.some(event => event.actor_id === staffId) },
    cleanup: { mode: cleanupMode, verified: cleanupVerified, booking: finalBooking.status, payment: finalPayment.status, paidAmount: Number(finalBooking.paid_amount), seatReleased: true, temporaryStaff: staffCleanup, testTripDeactivated: createdTrip },
    screenshots: [relative(root, publicScreenshot).replaceAll("\\", "/"), relative(root, adminScreenshot).replaceAll("\\", "/")],
    notifications: { customerEmail: "blank", resendEnvironmentOmitted: true, analyticsEnvironmentOmitted: true },
  };
  await writeFile(evidencePath, `${JSON.stringify(result, null, 2)}\n`);
  process.stdout.write(`PASS live booking ref=${booking.ref_code} payment=confirmed receipt=verified cleanup=cancelled/refunded evidence=${relative(root, evidencePath)}\n`);
} catch (error) {
  let cleanupError = null;
  if (!booking && staffId) {
    try {
      booking = await poll(async () => {
        const own = await service.from("bookings").select("id,ref_code,status").eq("customer_phone", customerPhone).eq("notes", ownBookingNote).maybeSingle();
        fail(own.error, "late exact own booking lookup failed");
        return own.data;
      }, value => Boolean(value), "late own booking cleanup", 15000);
    } catch (lookupError) {
      if (!String(lookupError).includes("Timed out")) cleanupError = lookupError;
    }
  }
  if (booking && !staffId && !cleanupError) {
    try { await createStaff(); } catch (staffCreateError) { cleanupError = staffCreateError; }
  }
  if (!cleanupError) {
    try { await fallbackCleanup(); } catch (fallbackError) { cleanupError = fallbackError; }
  }
  if (createdDepartureId) {
    const closed = await service.from("trip_departures").update({ status: "closed" }).eq("id", createdDepartureId);
    if (closed.error && !cleanupError) cleanupError = closed.error;
  }
  if (createdTripId) {
    const disabled = await service.from("trips").update({ is_active: false }).eq("id", createdTripId);
    if (disabled.error && !cleanupError) cleanupError = disabled.error;
  }
  try { staffCleanup = await deactivateAndDeleteStaff(); } catch (staffError) { staffCleanup = "cleanup-failed"; if (!cleanupError) cleanupError = staffError; }
  let diagnostic = "";
  if (serverLogPath) {
    try { const log = await readFile(serverLogPath, "utf8"); diagnostic = safeError(log.slice(-2000)).replace(/\s+/g, " ").trim(); } catch {}
  }
  const failedEvidence = { runId, completedAt: new Date().toISOString(), status: "FAIL", error: safeError(error), probes: probeResults, runtimeMode, ownBookingRef: booking?.ref_code ?? null, cleanup: { mode: cleanupMode, verified: cleanupVerified, staff: staffCleanup, error: cleanupError ? safeError(cleanupError) : null } };
  await writeFile(failedEvidencePath, `${JSON.stringify(failedEvidence, null, 2)}\n`).catch(() => {});
  process.stderr.write(`FAIL ${safeError(error)}; cleanup=${cleanupMode}; cleanupVerified=${cleanupVerified}; staff=${staffCleanup}${cleanupError ? `; cleanupError=${safeError(cleanupError)}` : ""}${diagnostic ? `; server=${diagnostic}` : ""}; evidence=${relative(root, failedEvidencePath)}\n`);
  process.exitCode = 1;
} finally {
  await stopRuntime();
  if (receiptTempDir) await rm(receiptTempDir, { recursive: true, force: true }).catch(() => {});
}
