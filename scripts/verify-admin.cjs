/* eslint-disable @typescript-eslint/no-require-imports */
const { spawn } = require("node:child_process");
const { createServer } = require("node:net");
const { mkdtemp, mkdir, writeFile, rm } = require("node:fs/promises");
const { existsSync, openSync, closeSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve, basename, relative } = require("node:path");
const { randomBytes } = require("node:crypto");

const root = resolve(__dirname, "..");
const args = process.argv.slice(2);
const option = (name) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
const distSetting = option("--dist") || process.env.NEXT_DIST_DIR || ".next";
const dist = resolve(root, distSetting);
const only = option("--only")?.split(",").filter(Boolean);
const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const screenshotDir = join(process.env.TEMP || tmpdir(), "travel-admin-review");
let nextProcess;
let chromeProcess;
let profile;
let nextLogFd;
let socket;
let sequence = 0;
const pending = new Map();
const consoleErrors = [];

async function freePort() {
  const server = createServer();
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const port = server.address().port;
  await new Promise((resolveClose) => server.close(resolveClose));
  return port;
}
async function waitFor(url, attempts = 80) {
  for (let i = 0; i < attempts; i++) {
    try { const response = await fetch(url); if (response.ok) return response; } catch {}
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}
async function rpc(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolveRpc, rejectRpc) => {
    pending.set(id, { resolve: resolveRpc, reject: rejectRpc });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function connectCdp(port) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((item) => item.type === "page");
  if (!target) throw new Error("Chrome did not create a page target");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolveSocket, rejectSocket) => { socket.addEventListener("open", resolveSocket, { once: true }); socket.addEventListener("error", rejectSocket, { once: true }); });
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") consoleErrors.push(message.params.args?.map((arg) => arg.value || arg.description).join(" "));
    if (message.method === "Runtime.exceptionThrown") consoleErrors.push(message.params.exceptionDetails?.text || "uncaught browser exception");
    if (!message.id) return;
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message));
    else waiter.resolve(message.result);
  });
  await rpc("Page.enable");
  await rpc("Runtime.enable");
  await rpc("Network.enable");
}
async function goto(path) {
  const previous = await evaluate("location.href");
  const marker = randomBytes(12).toString("hex");
  const { identifier } = await rpc("Page.addScriptToEvaluateOnNewDocument", { source: `window.__adminReviewNavigation=${JSON.stringify(marker)}` });
  try {
    await rpc("Page.navigate", { url: new URL(path, `http://localhost:${nextPort}`).href });
    await wait(`document.readyState==='complete'&&window.__adminReviewNavigation===${JSON.stringify(marker)}`);
  } catch {
    const current = await evaluate("location.href").catch(() => "unavailable");
    throw new Error(`Navigation to ${path} did not settle; previous=${previous}; current=${current}`);
  } finally {
    await rpc("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  }
}
async function evaluate(expression) {
  const result = await rpc("Runtime.evaluate", { expression: typeof expression === "string" ? expression : `(${expression.toString()})()`, awaitPromise: true, returnByValue: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Browser evaluation failed");
  return result.result?.value;
}
async function wait(predicate, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { if (await evaluate(typeof predicate === "string" ? predicate : `(${predicate.toString()})()`)) return; await new Promise((resolveWait) => setTimeout(resolveWait, 100)); }
  throw new Error("Browser wait timed out");
}
async function check(condition, message) { if (!condition) throw new Error(message); }
async function screenshot(name) {
  const result = await rpc("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  await writeFile(join(screenshotDir, `${name}.png`), Buffer.from(result.data, "base64"));
}
async function viewport(width, height = 900) { await rpc("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 }); }
async function clearCookies() { await rpc("Network.clearBrowserCookies"); }
async function loginDemo(role) {
  await clearCookies();
  await rpc("Page.navigate", { url: "about:blank" });
  await wait(() => location.href === "about:blank" && document.readyState === "complete");
  await goto("/admin/login");
  const label = role === "staff" ? "معاينة كموظف" : "معاينة كمالك";
  const findButton = `[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(label)})`;
  await wait(`(()=>{const b=${findButton};const form=b&&b.closest('form');return !!form&&Object.keys(form).some(k=>k.startsWith('__reactProps'))})()`);
  await evaluate(`(()=>{const b=${findButton};if(!b)throw Error('Missing demo login');b.click()})()`);
  await wait(() => location.pathname === "/admin");
}
const ctx = { goto, evaluate, wait, check, screenshot, viewport, loginDemo, clearCookies, consoleErrors, baseUrl: () => `http://localhost:${nextPort}` };
let nextPort;
async function cleanup() {
  try { socket?.close(); } catch {}
  for (const child of [chromeProcess, nextProcess]) if (child && child.exitCode === null) { try { child.kill(); } catch {} }
  if (profile) await rm(profile, { recursive: true, force: true }).catch(() => {});
  if (nextLogFd !== undefined) closeSync(nextLogFd);
}
(async () => {
  if (!existsSync(chromePath)) throw new Error(`Chrome not found: ${chromePath}`);
  if (!existsSync(join(dist, "BUILD_ID"))) throw new Error(`Build not found: ${dist}; build with NEXT_DIST_DIR before running this check`);
  const modulesDir = join(root, "tests", "browser", "admin");
  const files = require("node:fs").readdirSync(modulesDir).filter((file) => file.endsWith(".cjs")).sort();
  const modules = files.map((file) => ({ file, module: require(join(modulesDir, file)) })).filter(({ file, module }) => !only || only.includes(basename(file, ".cjs")) || only.includes(module.name));
  if (!modules.length) throw new Error("No browser test modules selected");
  await mkdir(screenshotDir, { recursive: true });
  nextLogFd = openSync(join(screenshotDir, "next-start.log"), "w");
  nextPort = await freePort();
  const debugPort = await freePort();
  const nextBin = join(root, "node_modules", "next", "dist", "bin", "next");
  nextProcess = spawn(process.execPath, [nextBin, "start", "--hostname", "localhost", "--port", String(nextPort)], { cwd: root, env: { ...process.env, NEXT_DIST_DIR: relative(root, dist), ADMIN_DEMO_SECRET: randomBytes(32).toString("hex"), NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: "", SUPABASE_SERVICE_ROLE_KEY: "", VERCEL_ENV: "preview", NODE_ENV: "production" }, stdio: ["ignore", nextLogFd, nextLogFd], windowsHide: true });
  await waitFor(`http://localhost:${nextPort}/admin/login`);
  const publicPreflight = await fetch(`http://localhost:${nextPort}/`);
  if (!publicPreflight.ok) throw new Error(`Public root returned ${publicPreflight.status}`);
  profile = await mkdtemp(join(tmpdir(), "twa-admin-chrome-"));
  chromeProcess = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore", windowsHide: true });
  await waitFor(`http://127.0.0.1:${debugPort}/json/version`);
  await connectCdp(debugPort);
  for (const { file, module } of modules) {
    if (!module || typeof module.name !== "string" || typeof module.run !== "function") throw new Error(`${file} must export {name, run(ctx)}`);
    process.stdout.write(`RUN ${module.name}\n`);
    await module.run(ctx);
    process.stdout.write(`PASS ${module.name}\n`);
  }
  process.stdout.write(`Screenshots: ${screenshotDir}\n`);
})().catch((error) => { process.stderr.write(`${error.stack || error}\n`); const logPath = join(screenshotDir, "next-start.log"); if (existsSync(logPath)) process.stderr.write(readFileSync(logPath, "utf8")); process.exitCode = 1; }).finally(cleanup);
