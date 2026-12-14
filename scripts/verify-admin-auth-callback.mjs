import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

const CALLBACK_PATH = "/admin/auth/callback";
const baseUrl = new URL("http://127.0.0.1:8788");
const pause = (milliseconds) => new Promise((resolvePause) => setTimeout(resolvePause, milliseconds));
let assertions = 0;

function check(condition, message) {
  assertions += 1;
  if (!condition) throw new Error(message);
}

function stageArgument() {
  const index = process.argv.indexOf("--stage");
  const value = index >= 0 ? process.argv[index + 1] : "";
  if (!value || value.startsWith("--")) throw new Error("Usage: node scripts/verify-admin-auth-callback.mjs --stage <absolute-secret-free-stage-path>");
  return resolve(value);
}

function chromeExecutable() {
  return [
    process.env.CHROME_PATH,
    process.env.ProgramFiles && join(process.env.ProgramFiles, "Google", "Chrome", "Application", "chrome.exe"),
    process.env["ProgramFiles(x86)"] && join(process.env["ProgramFiles(x86)"], "Google", "Chrome", "Application", "chrome.exe"),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe"),
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean).find(existsSync);
}

async function freePort() {
  const server = createServer();
  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise((resolveClose) => server.close(resolveClose));
  return port;
}

async function requirePort8788Free() {
  const server = createServer();
  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(8788, "127.0.0.1", resolveListen);
  }).catch((error) => {
    throw new Error(`Port 8788 is not free: ${error instanceof Error ? error.message : String(error)}`);
  });
  await new Promise((resolveClose) => server.close(resolveClose));
}

async function waitFor(url, timeout = 30_000) {
  const deadline = Date.now() + timeout;
  let lastError = "no response";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { redirect: "manual" });
      if (response.status < 500) return response;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await pause(125);
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError}`);
}

function childIsRunning(child) {
  return Boolean(child?.pid && child.exitCode === null && child.signalCode === null);
}

async function waitForChildExit(child, label, timeout = 10_000) {
  if (!childIsRunning(child)) return;
  await new Promise((resolveExit, rejectExit) => {
    const timer = setTimeout(() => {
      cleanup();
      rejectExit(new Error(`${label} did not exit after termination`));
    }, timeout);
    const cleanup = () => {
      clearTimeout(timer);
      child.off("exit", onExit);
      child.off("error", onError);
    };
    const onExit = () => { cleanup(); resolveExit(); };
    const onError = (error) => { cleanup(); rejectExit(error); };
    child.once("exit", onExit);
    child.once("error", onError);
    if (!childIsRunning(child)) onExit();
  });
}

async function terminateTree(child, label) {
  if (!childIsRunning(child)) return;
  if (process.platform === "win32") {
    const result = spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    if (result.error) throw result.error;
  } else if (!child.kill("SIGTERM")) {
    throw new Error(`Could not terminate ${label}`);
  }
  await waitForChildExit(child, label);
}

class CDPShutdownError extends Error {
  constructor(message = "CDP is shutting down") {
    super(message);
    this.name = "CDPShutdownError";
  }
}

class CDP {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.sequence = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.closing = false;
    this.closed = false;
  }

  rejectPending(error) {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  async open() {
    await new Promise((resolveOpen, rejectOpen) => {
      this.socket.addEventListener("open", resolveOpen, { once: true });
      this.socket.addEventListener("error", rejectOpen, { once: true });
    });
    this.socket.addEventListener("message", (event) => {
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
    this.socket.addEventListener("close", () => {
      this.closed = true;
      this.rejectPending(this.closing ? new CDPShutdownError() : new Error("CDP connection closed unexpectedly"));
    });
  }

  send(method, params = {}) {
    if (this.closing || this.closed) return Promise.reject(new CDPShutdownError());
    return new Promise((resolveSend, rejectSend) => {
      const id = ++this.sequence;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rejectSend(new Error(`CDP timeout: ${method}`));
      }, 20_000);
      this.pending.set(id, { resolve: resolveSend, reject: rejectSend, timer, method });
      try {
        this.socket.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        rejectSend(error);
      }
    });
  }

  on(method, listener) {
    this.listeners.set(method, [...(this.listeners.get(method) ?? []), listener]);
  }

  isExpectedShutdownError(error) {
    return this.closing && (error instanceof CDPShutdownError || /Target closed|Session closed|WebSocket.*(?:closed|closing)|CDP connection closed/i.test(String(error)));
  }

  async close() {
    if (this.closed) return;
    this.closing = true;
    this.rejectPending(new CDPShutdownError());
    if (this.socket.readyState === WebSocket.CLOSED) {
      this.closed = true;
      return;
    }
    await new Promise((resolveClose, rejectClose) => {
      const timer = setTimeout(() => {
        cleanup();
        rejectClose(new Error("CDP socket did not close"));
      }, 5_000);
      const cleanup = () => {
        clearTimeout(timer);
        this.socket.removeEventListener("close", onClose);
        this.socket.removeEventListener("error", onError);
      };
      const onClose = () => { cleanup(); this.closed = true; resolveClose(); };
      const onError = (error) => { cleanup(); rejectClose(error); };
      this.socket.addEventListener("close", onClose, { once: true });
      this.socket.addEventListener("error", onError, { once: true });
      if (this.socket.readyState === WebSocket.OPEN) this.socket.close();
    });
  }
}

function targetHtml(path) {
  return `<!doctype html><html data-callback-verifier-target=${JSON.stringify(path)}><body>mock target</body></html>`;
}

async function main() {
  const stage = stageArgument();
  check(isAbsolute(stage), "The stage path must be absolute");
  const workerPath = join(stage, ".cloudflare-build", ".open-next", "worker.js");
  const wranglerPath = join(stage, "node_modules", "wrangler", "bin", "wrangler.js");
  check(existsSync(workerPath), `Cloudflare worker build is missing: ${workerPath}`);
  check(existsSync(wranglerPath), `Stage-local Wrangler is missing: ${wranglerPath}`);
  const chromePath = chromeExecutable();
  check(Boolean(chromePath), "Chrome is unavailable; set CHROME_PATH to run the callback verification");
  check(typeof WebSocket === "function", "This Node runtime has no global WebSocket API");
  await requirePort8788Free();

  let worker;
  let chrome;
  let cdp;
  let profile;
  let verificationError;
  const outputLines = [];
  try {
    worker = spawn(process.execPath, [wranglerPath, "dev", "--local", "--ip", "127.0.0.1", "--port", "8788"], {
      cwd: stage,
      env: { ...process.env, BROWSER: "none", NO_UPDATE_NOTIFIER: "1", WRANGLER_SEND_METRICS: "false" },
      stdio: "ignore",
      windowsHide: true,
    });
    let workerSpawnError;
    worker.once("error", (error) => { workerSpawnError = error; });
    await waitFor(new URL(CALLBACK_PATH, baseUrl)).catch((error) => { throw workerSpawnError ?? error; });

    const httpResponse = await fetch(new URL(CALLBACK_PATH, baseUrl), { redirect: "manual" });
    const html = await httpResponse.text();
    const csp = httpResponse.headers.get("content-security-policy") ?? "";
    check(httpResponse.status === 200, `Callback GET returned HTTP ${httpResponse.status}`);
    check((httpResponse.headers.get("content-type") ?? "").startsWith("text/html"), "Callback GET is not HTML");
    check(httpResponse.headers.get("cache-control") === "no-store", "Callback GET is not no-store");
    check(httpResponse.headers.get("referrer-policy") === "no-referrer", "Callback GET lost no-referrer");
    check(httpResponse.headers.get("x-frame-options") === "DENY", "Callback GET lost X-Frame-Options: DENY");
    check(/default-src 'none'/.test(csp) && /connect-src 'self'/.test(csp) && /form-action 'none'/.test(csp), `Callback CSP is incomplete: ${csp}`);
    const scriptMatch = html.match(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/);
    const styleMatch = html.match(/<style nonce="([^"]+)">[\s\S]*?<\/style>/);
    check(Boolean(scriptMatch && styleMatch && scriptMatch[1] === styleMatch[1]), "Callback inline script/style nonce is missing or inconsistent");
    check(csp.includes(`script-src 'nonce-${scriptMatch?.[1]}'`) && csp.includes(`style-src 'nonce-${styleMatch?.[1]}'`), "Callback CSP does not authorize its exact nonces");
    check(!/<(?:script|link|img)\b[^>]*(?:src|href)=/i.test(html), "Callback document loaded an external resource");
    check(/<meta name="robots" content="noindex,nofollow">/.test(html), "Callback document lost noindex,nofollow");
    check(/<html lang="ar" dir="rtl">/.test(html) && /[\u0600-\u06ff]/.test(html), "Callback document lost its Arabic RTL copy");
    check(!/__name\b|callbackRuntime|\.toString\(\)|__CALLBACK_OPTIONS__/.test(scriptMatch?.[2] ?? ""), "Generated Cloudflare inline script contains a bundler/helper closure reference");
    check(!/localStorage|sessionStorage/.test(scriptMatch?.[2] ?? ""), "Generated callback script uses browser storage");
    check(/AbortController/.test(scriptMatch?.[2] ?? "") && /15000/.test(scriptMatch?.[2] ?? ""), "Generated callback script has no bounded network failure");
    outputLines.push("HTTP PASS actual-worker callback=200 csp=nonce-only resources=0 no-referrer=1 deny=1 no-store=1 noindex=1 standalone-script=1");

    const debugPort = await freePort();
    profile = await mkdtemp(join(tmpdir(), "twa-admin-callback-"));
    chrome = spawn(chromePath, [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-allow-origins=*",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ], { stdio: "ignore", windowsHide: true });
    let chromeSpawnError;
    chrome.once("error", (error) => { chromeSpawnError = error; });
    await waitFor(`http://127.0.0.1:${debugPort}/json/version`).catch((error) => { throw chromeSpawnError ?? error; });
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const target = targets.find((item) => item.type === "page");
    check(Boolean(target?.webSocketDebuggerUrl), "Chrome did not expose a page target");
    cdp = new CDP(target.webSocketDebuggerUrl);
    await cdp.open();

    const interceptionCommands = new Set();
    let interceptionFailure;
    const recordInterceptionFailure = (error) => {
      if (!cdp.isExpectedShutdownError(error) && !interceptionFailure) interceptionFailure = error instanceof Error ? error : new Error(String(error));
    };
    const trackInterception = (promise) => {
      let tracked;
      tracked = promise.catch(recordInterceptionFailure).finally(() => interceptionCommands.delete(tracked));
      interceptionCommands.add(tracked);
    };
    const throwIfInterceptionFailed = () => {
      if (interceptionFailure) throw new Error(`CDP interception failed: ${interceptionFailure.message}`, { cause: interceptionFailure });
    };
    const drainInterceptionCommands = async () => {
      while (interceptionCommands.size) await Promise.all([...interceptionCommands]);
      throwIfInterceptionFailed();
    };

    const browserErrors = [];
    const callbackPosts = [];
    let activeRedirect = "/admin/login?error=link";
    cdp.on("Runtime.exceptionThrown", (params) => browserErrors.push(params.exceptionDetails?.exception?.description ?? params.exceptionDetails?.text ?? "browser exception"));
    cdp.on("Runtime.consoleAPICalled", (params) => {
      if (params.type === "error") browserErrors.push(params.args?.map((argument) => argument.value ?? argument.description ?? argument.type).join(" ") ?? "console.error");
    });
    cdp.on("Log.entryAdded", (params) => {
      if (params.entry?.level === "error") browserErrors.push(params.entry.text);
    });
    cdp.on("Fetch.requestPaused", (params) => {
      try {
        const requestUrl = new URL(params.request.url);
        const sameOrigin = requestUrl.origin === baseUrl.origin;
        const isCallbackPost = sameOrigin && requestUrl.pathname === CALLBACK_PATH && params.request.method === "POST";
        const isMockTarget = sameOrigin && ["/admin/login", "/admin/set-password"].includes(requestUrl.pathname) && params.request.method === "GET";
        if (isCallbackPost) {
          callbackPosts.push({ url: requestUrl.href, body: params.request.postData ?? "" });
          const body = Buffer.from(JSON.stringify({ redirect: activeRedirect })).toString("base64");
          trackInterception(cdp.send("Fetch.fulfillRequest", {
            requestId: params.requestId,
            responseCode: 200,
            responseHeaders: [
              { name: "content-type", value: "application/json; charset=utf-8" },
              { name: "cache-control", value: "no-store" },
            ],
            body,
          }));
        } else if (isMockTarget) {
          const body = Buffer.from(targetHtml(requestUrl.pathname + requestUrl.search)).toString("base64");
          trackInterception(cdp.send("Fetch.fulfillRequest", {
            requestId: params.requestId,
            responseCode: 200,
            responseHeaders: [{ name: "content-type", value: "text/html; charset=utf-8" }],
            body,
          }));
        } else if (!sameOrigin) {
          trackInterception(cdp.send("Fetch.failRequest", { requestId: params.requestId, errorReason: "BlockedByClient" }));
        } else {
          trackInterception(cdp.send("Fetch.continueRequest", { requestId: params.requestId }));
        }
      } catch (error) {
        recordInterceptionFailure(error);
      }
    });

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Network.enable");
    await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
    const probe = await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        window.__callbackProbe={scrubs:[],submits:0};
        const original=history.replaceState.bind(history);
        history.replaceState=function(){window.__callbackProbe.scrubs.push({search:location.search,hash:location.hash,time:performance.now()});return original(...arguments);};
        addEventListener("submit",function(){window.__callbackProbe.submits+=1;},{capture:true});
      })();`,
    });

    const evaluate = async (expression) => {
      const result = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? "Browser evaluation failed");
      return result.result?.value;
    };
    const wait = async (expression, timeout = 10_000) => {
      const deadline = Date.now() + timeout;
      let lastError;
      while (Date.now() < deadline) {
        throwIfInterceptionFailed();
        try {
          if (await evaluate(expression)) return;
        } catch (error) {
          lastError = error;
          if (!/Execution context was destroyed|Cannot find context|Inspected target navigated/.test(String(error))) throw error;
        }
        await pause(75);
      }
      throwIfInterceptionFailed();
      throw new Error(`Browser wait timed out: ${expression}${lastError ? ` (${lastError})` : ""}`);
    };
    const navigate = async (suffix) => {
      await cdp.send("Network.clearBrowserCookies");
      await cdp.send("Page.navigate", { url: new URL(`${CALLBACK_PATH}${suffix}`, baseUrl).href });
    };
    const waitForTarget = async (pathAndSearch) => {
      const expected = new URL(pathAndSearch, baseUrl);
      await wait(`location.pathname===${JSON.stringify(expected.pathname)}&&location.search===${JSON.stringify(expected.search)}&&document.documentElement.dataset.callbackVerifierTarget===${JSON.stringify(expected.pathname + expected.search)}`);
    };
    const postBody = (index) => JSON.parse(callbackPosts[index].body);

    activeRedirect = "/admin/login?error=link";
    let postIndex = callbackPosts.length;
    await navigate("");
    await waitForTarget(activeRedirect);
    check(callbackPosts.length === postIndex + 1 && postBody(postIndex).kind === "error", "Missing callback parameters did not POST a generic error payload");

    for (const type of ["invite", "recovery"]) {
      activeRedirect = "/admin/set-password";
      postIndex = callbackPosts.length;
      await navigate(`?next=/admin/set-password#access_token=fake-access-${type}&refresh_token=fake-refresh-${type}&type=${type}&expires_in=3600&expires_at=2000000000&token_type=bearer&sb=`);
      await wait("document.getElementById('callback-email-form')?.hidden===false");
      const beforeSubmit = await evaluate(`(() => ({
        pathname:location.pathname,search:location.search,hash:location.hash,
        scrubs:window.__callbackProbe?.scrubs?.length||0,submits:window.__callbackProbe?.submits||0,
        formHidden:document.getElementById("callback-email-form")?.hidden
      }))()`);
      check(beforeSubmit.pathname === CALLBACK_PATH && beforeSubmit.search === "" && beforeSubmit.hash === "" && beforeSubmit.scrubs === 1 && beforeSubmit.submits === 0 && beforeSubmit.formHidden === false, `${type} did not scrub credentials before showing the e-mail form: ${JSON.stringify(beforeSubmit)}`);
      await evaluate(`(() => {const input=document.getElementById("callback-email");input.value="recipient@example.com";document.getElementById("callback-email-form").requestSubmit();})()`);
      await waitForTarget(activeRedirect);
      const payload = postBody(postIndex);
      check(callbackPosts.length === postIndex + 1, `${type} made an unexpected number of callback POSTs`);
      check(payload.kind === "implicit" && payload.type === type && payload.email === "recipient@example.com", `${type} payload shape is wrong`);
      check(payload.accessToken === `fake-access-${type}` && payload.refreshToken === `fake-refresh-${type}` && payload.next === "/admin/set-password", `${type} payload values changed`);
      check(!Object.hasOwn(payload, "sb"), `${type} forwarded the inert Supabase marker`);
    }

    activeRedirect = "/admin/set-password";
    postIndex = callbackPosts.length;
    await navigate("?code=fake-one-time-code&sb_flow_id=flow_id-12345678&next=/admin/set-password");
    await waitForTarget(activeRedirect);
    const pkce = postBody(postIndex);
    check(callbackPosts.length === postIndex + 1, "PKCE made an unexpected number of callback POSTs");
    check(pkce.kind === "pkce" && pkce.code === "fake-one-time-code" && pkce.flowId === "flow_id-12345678" && pkce.next === "/admin/set-password", "PKCE payload shape is wrong");

    await drainInterceptionCommands();
    await cdp.send("Fetch.disable");
    await drainInterceptionCommands();
    await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: probe.identifier });
    check(browserErrors.length === 0, `Actual generated callback script raised browser/CSP errors: ${browserErrors.slice(0, 5).join(" | ")}`);
    check(callbackPosts.length === 4, `Expected four intercepted callback POSTs, saw ${callbackPosts.length}`);
    outputLines.push("BROWSER PASS actual-worker-get=4 csp-executed=1 runtime-errors=0 invalid=generic implicit=invite,recovery supabase-sb-marker=accepted-not-posted url-scrub-before-submit=1 pkce=1 callback-posts-intercepted=4 external-requests-blocked=1");
    outputLines.push(`PASS assertions=${assertions} stage=${stage}`);
  } catch (error) {
    verificationError = error;
  }

  const cleanupErrors = [];
  try { await cdp?.close(); } catch (error) { cleanupErrors.push(error); }
  try { await terminateTree(chrome, "Chrome"); } catch (error) { cleanupErrors.push(error); }
  if (profile) {
    try { await rm(profile, { recursive: true, force: true }); } catch (error) { cleanupErrors.push(error); }
  }
  try { await terminateTree(worker, "Wrangler Worker"); } catch (error) { cleanupErrors.push(error); }
  try { await requirePort8788Free(); } catch (error) { cleanupErrors.push(error); }

  const failures = [verificationError, ...cleanupErrors].filter(Boolean);
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) throw new AggregateError(failures, "Callback verification or owned-process cleanup failed");
  process.stdout.write(`${outputLines.join("\n")}\n`);
}

main().catch((error) => {
  process.stderr.write(`FAIL ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  process.exitCode = 1;
});
