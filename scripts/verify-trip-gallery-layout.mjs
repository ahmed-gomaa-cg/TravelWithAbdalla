import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import postcss from "postcss";
import tailwindcss from "@tailwindcss/postcss";
import ts from "typescript";

const workspaceRoot = path.resolve(new URL("..", import.meta.url).pathname.replace(/^\/(?:([A-Za-z]):)/, "$1:"));
const args = process.argv.slice(2);
const valueAfter = flag => {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
};
const sourceRoot = path.resolve(valueAfter("--stage") ?? workspaceRoot);
const capturePrefix = valueAfter("--capture");
const artifactRoot = path.resolve(valueAfter("--artifacts") ?? path.join(workspaceRoot, "artifacts", "trip-gallery-layout"));
const widths = [360, 390, 414, 1280];
const directions = [
  { locale: "ar", dir: "rtl" },
  { locale: "en", dir: "ltr" },
];
const imageCounts = [1, 3];
let assertions = 0;
const failures = [];

function check(condition, message) {
  assertions += 1;
  if (!condition) failures.push(message);
}

function chromeExecutable() {
  return [
    process.env.CHROME_PATH,
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, "Google", "Chrome", "Application", "chrome.exe"),
    process.env["ProgramFiles(x86)"] && path.join(process.env["ProgramFiles(x86)"], "Google", "Chrome", "Application", "chrome.exe"),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe"),
  ].filter(Boolean).find(existsSync);
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function waitFor(url, attempts = 100) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function packageSource(relativePath) {
  return readFileSync(path.join(workspaceRoot, "node_modules", relativePath), "utf8");
}

function transpile(relativePath) {
  const filePath = path.join(sourceRoot, relativePath);
  return ts.transpileModule(readFileSync(filePath, "utf8"), {
    compilerOptions: {
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: relativePath,
  }).outputText;
}

async function compiledCss() {
  const cssPath = path.join(sourceRoot, "app", "globals.css");
  const result = await postcss([tailwindcss({ base: sourceRoot, optimize: false })]).process(readFileSync(cssPath, "utf8"), { from: cssPath });
  return result.css;
}

function fixtureMessages() {
  return Object.fromEntries(directions.map(({ locale }) => {
    const site = JSON.parse(readFileSync(path.join(sourceRoot, "messages", `${locale}.json`), "utf8")).Site;
    return [locale, {
      gallery: site.gallery,
      close: site.close,
      expand: site.expand,
      fallback: site.imageFallback,
      previous: site.previousImage,
      next: site.nextImage,
      imageCount: site.imageCount,
      of: site.of,
      thumbnail: site.thumbnailImage,
    }];
  }));
}

function browserModules() {
  return {
    react: packageSource("react/cjs/react.development.js"),
    "react/jsx-runtime": packageSource("react/cjs/react-jsx-runtime.development.js"),
    scheduler: packageSource("scheduler/cjs/scheduler.development.js"),
    "react-dom": packageSource("react-dom/cjs/react-dom.development.js"),
    "react-dom/client": packageSource("react-dom/cjs/react-dom-client.development.js"),
    "./Gallery": transpile("components/site/Interactive.tsx"),
    "./gallery-navigation": transpile("components/site/gallery-navigation.ts"),
    "next/image": `const React=require("react");const source="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1200' height='800'%3E%3Cdefs%3E%3ClinearGradient id='g' x2='1' y2='1'%3E%3Cstop stop-color='%238fb7c5'/%3E%3Cstop offset='.5' stop-color='%23dfc28c'/%3E%3Cstop offset='1' stop-color='%23856b43'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='1200' height='800' fill='url(%23g)'/%3E%3C/svg%3E";function Image(props){const {fill,priority,unoptimized,...rest}=props;return React.createElement("img",{...rest,src:source,style:{position:"absolute",inlineSize:"100%",blockSize:"100%",inset:0,color:"transparent"}})}exports.__esModule=true;exports.default=Image;`,
    "@/lib/public/forms": `exports.inquiryPreviewSchema={safeParse:()=>({success:true})};`,
    "@/lib/i18n/format": `exports.formatMoney=value=>String(value);exports.formatNumber=value=>String(value);`,
    "@/lib/analytics/events": `exports.trackAnalytics=()=>{};`,
  };
}

async function createFixture(directory) {
  const css = (await compiledCss()).replaceAll("</style", "<\\/style");
  const sources = JSON.stringify(browserModules()).replaceAll("<", "\\u003c");
  const messageSources = JSON.stringify(fixtureMessages()).replaceAll("<", "\\u003c");
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}\n.fixture{inline-size:calc(100% - 32px);margin:24px auto}@media(min-width:960px){.fixture{inline-size:min(824px,calc(100% - 40px))}}</style></head><body><main class="fixture"><div id="root"></div></main><script>
window.process={env:{NODE_ENV:"development"}};
const moduleSources=${sources};const messages=${messageSources};const moduleCache=Object.create(null);
function require(id){if(moduleCache[id])return moduleCache[id].exports;if(!Object.prototype.hasOwnProperty.call(moduleSources,id))throw new Error("Missing browser module: "+id);const module={exports:{}};moduleCache[id]=module;new Function("require","module","exports",moduleSources[id])(require,module,module.exports);return module.exports}
(async()=>{try{const params=new URLSearchParams(location.search);const locale=params.get("locale")||"ar";const count=Number(params.get("count")||1);document.documentElement.lang=locale;document.documentElement.dir=locale==="ar"?"rtl":"ltr";const React=require("react");const {createRoot}=require("react-dom/client");const {Gallery}=require("./Gallery");const labels={...messages[locale],__lang_gallery:locale};const images=Array.from({length:count},(_,index)=>({src:"/fixture-"+index+".jpg",alt:labels.gallery+" "+(index+1)}));createRoot(document.getElementById("root")).render(React.createElement(Gallery,{images,labels,locale}));await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));window.__galleryReady=true}catch(error){document.body.dataset.error=error&&error.stack||String(error);window.__galleryReady=true}})();
</script></body></html>`;
  const filePath = path.join(directory, "gallery.html");
  await writeFile(filePath, html, "utf8");
  return new URL(`file:///${filePath.replaceAll("\\", "/")}`).href;
}

async function run() {
  const chromePath = chromeExecutable();
  if (!chromePath) throw new Error("Chrome executable not found; set CHROME_PATH to run the gallery layout regression");
  if (typeof WebSocket !== "function") throw new Error("Node WebSocket API unavailable; gallery layout regression requires Node 22+");
  for (const relativePath of ["app/globals.css", "components/site/Interactive.tsx", "components/site/gallery-navigation.ts"]) {
    if (!existsSync(path.join(sourceRoot, relativePath))) throw new Error(`Missing ${relativePath} under ${sourceRoot}`);
  }

  const directory = await mkdtemp(path.join(tmpdir(), "twa-gallery-layout-"));
  const profile = path.join(directory, "chrome-profile");
  const fixtureUrl = await createFixture(directory);
  const debugPort = await freePort();
  const chrome = spawn(chromePath, ["--headless=new", "--disable-gpu", "--disable-dev-shm-usage", "--no-first-run", "--no-default-browser-check", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore", windowsHide: true });
  let socket;
  try {
    await waitFor(`http://127.0.0.1:${debugPort}/json/version`);
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const target = targets.find(item => item.type === "page");
    if (!target?.webSocketDebuggerUrl) throw new Error("Chrome did not create a page target");
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    let sequence = 0;
    const pending = new Map();
    const browserErrors = [];
    socket.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (message.method === "Runtime.exceptionThrown") browserErrors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? "browser exception");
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
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? "Browser evaluation failed");
      return result.result?.value;
    };
    const wait = async (expression, timeout = 10000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        if (await evaluate(expression)) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw new Error(`Browser wait timed out: ${expression}`);
    };

    await rpc("Page.enable");
    await rpc("Runtime.enable");
    let cases = 0;
    const measurements = [];
    if (capturePrefix) await mkdir(artifactRoot, { recursive: true });
    for (const width of widths) {
      for (const direction of directions) {
        for (const count of imageCounts) {
          await rpc("Emulation.setDeviceMetricsOverride", { width, height: width === 1280 ? 720 : 620, deviceScaleFactor: 1, mobile: width < 600 });
          await rpc("Page.navigate", { url: `${fixtureUrl}?locale=${direction.locale}&count=${count}` });
          await wait("window.__galleryReady === true");
          const pageError = await evaluate("document.body.dataset.error || ''");
          check(!pageError, `${direction.locale} ${width}px ${count} image fixture failed: ${pageError}`);
          const geometry = await evaluate(`(() => {
            const rect=element=>{const value=element.getBoundingClientRect();return {x:value.x,y:value.y,width:value.width,height:value.height,top:value.top,right:value.right,bottom:value.bottom,left:value.left}};
            const stage=document.querySelector('.gallery-stage');const main=document.querySelector('[data-gallery-main]');const photo=main?.querySelector('.photo');const label=document.querySelector('.gallery-label');const style=label&&getComputedStyle(label);const mainStyle=main&&getComputedStyle(main);const labelRect=label&&rect(label);const stageRect=stage&&rect(stage);
            return {dir:document.documentElement.dir,stage:stageRect,main:main&&rect(main),photo:photo&&rect(photo),label:labelRect,thumbnailCount:document.querySelectorAll('[data-gallery-thumbnail]').length,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,style:style&&{display:style.display,position:style.position,inlineSize:style.inlineSize,blockSize:style.blockSize,insetBlockStart:style.insetBlockStart,insetBlockEnd:style.insetBlockEnd,insetInlineStart:style.insetInlineStart,insetInlineEnd:style.insetInlineEnd,top:style.top,right:style.right,bottom:style.bottom,left:style.left,alignSelf:style.alignSelf},mainStyle:mainStyle&&{display:mainStyle.display,alignItems:mainStyle.alignItems}};
          })()`);
          measurements.push({ width, locale: direction.locale, count, ...geometry });
          if (capturePrefix && width === 390 && count === 1) {
            const screenshot = await rpc("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false });
            await writeFile(path.join(artifactRoot, `${capturePrefix}-${direction.dir}-390-one.png`), Buffer.from(screenshot.data, "base64"));
          }
          check(geometry.dir === direction.dir, `${direction.locale} ${width}px direction mismatch`);
          check(Boolean(geometry.stage && geometry.main && geometry.photo && geometry.label), `${direction.locale} ${width}px ${count} image gallery geometry is incomplete`);
          if (geometry.stage && geometry.main && geometry.photo && geometry.label) {
            check(Math.abs(geometry.main.width - geometry.stage.width) <= 1 && Math.abs(geometry.main.height - geometry.stage.height) <= 1, `${direction.locale} ${width}px main button no longer fills the stage`);
            check(Math.abs(geometry.photo.width - geometry.stage.width) <= 1 && Math.abs(geometry.photo.height - geometry.stage.height) <= 1, `${direction.locale} ${width}px image no longer fills the stage`);
            check(geometry.label.height < 80 && geometry.label.height < geometry.stage.height / 4, `${direction.locale} ${width}px ${count} image label stretched to ${geometry.label.height}px in a ${geometry.stage.height}px stage`);
            check(geometry.label.width <= geometry.stage.width - 36, `${direction.locale} ${width}px ${count} image label exceeds the image width`);
            const inlineEndGap = direction.dir === "rtl" ? geometry.label.left - geometry.stage.left : geometry.stage.right - geometry.label.right;
            const expectedInlineEndGap = width < 650 ? 12 : 18;
            check(Math.abs(inlineEndGap - expectedInlineEndGap) <= 1, `${direction.locale} ${width}px label inline-end gap is ${inlineEndGap}px instead of ${expectedInlineEndGap}px`);
            check(Math.abs(geometry.label.top - geometry.stage.top - 18) <= 1, `${direction.locale} ${width}px label block-start gap is not 18px`);
          }
          check(geometry.overflow <= 1, `${direction.locale} ${width}px ${count} image fixture overflows horizontally by ${geometry.overflow}px`);
          check(geometry.thumbnailCount === (count === 1 ? 0 : 3), `${direction.locale} ${width}px ${count} image thumbnail layout changed`);
          await evaluate("document.querySelector('.gallery-label')?.click()");
          await wait("document.querySelector('[data-gallery-dialog]')?.open === true");
          check(await evaluate("document.querySelector('[data-gallery-dialog]')?.open === true"), `${direction.locale} ${width}px label click did not open the dialog`);
          await evaluate("document.querySelector('[data-gallery-dialog]')?.close()");
          await wait("document.activeElement === document.querySelector('[data-gallery-main]')");
          check(await evaluate("document.activeElement === document.querySelector('[data-gallery-main]')"), `${direction.locale} ${width}px dialog close did not restore gallery focus`);
          cases += 1;
        }
      }
    }
    check(browserErrors.length === 0, `Browser exceptions observed: ${browserErrors.join(" | ")}`);
    const baseline = measurements.find(item => item.width === 390 && item.locale === "ar" && item.count === 1);
    process.stdout.write(`GEOMETRY cases=${cases} assertions=${assertions} baseline=${JSON.stringify(baseline)}\n`);
    if (failures.length) throw new Error(`${failures.length} assertion(s) failed:\n- ${failures.join("\n- ")}`);
    process.stdout.write(`PASS gallery-label-layout cases=${cases} assertions=${assertions} screenshots=${capturePrefix ? 2 : 0}\n`);
  } finally {
    try { socket?.close(); } catch {}
    if (chrome.exitCode === null) chrome.kill();
    await new Promise(resolve => {
      if (chrome.exitCode !== null) return resolve();
      chrome.once("exit", resolve);
      setTimeout(resolve, 2000);
    });
    await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}

run().catch(error => {
  process.stderr.write(`FAIL ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
