import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import postcss from "postcss";
import tailwindcss from "@tailwindcss/postcss";
import ts from "typescript";

const workspaceRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const args = process.argv.slice(2);
const argValue = (flag) => {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
};
const sourceRoot = path.resolve(argValue("--stage") ?? workspaceRoot);
const artifactRoot = path.resolve(argValue("--artifacts") ?? path.join(workspaceRoot, "artifacts", "dark-mode"));
const screenshotRoot = path.join(artifactRoot, "screenshots");
const widths = [360, 768, 1440];
const directions = [
  { locale: "ar", dir: "rtl" },
  { locale: "en", dir: "ltr" },
];

let assertions = 0;
const failures = [];
const measurements = [];
const browserErrors = [];
const screenshots = [];
const resources = {
  directory: undefined,
  server: undefined,
  chrome: undefined,
  clients: [],
};

function check(condition, message, evidence) {
  assertions += 1;
  if (!condition) failures.push({ message, evidence });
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
  const server = createNetServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitForHttp(url, attempts = 60) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError?.message ?? "unknown error"}`);
}

function readSource(relativePath) {
  return readFileSync(path.join(sourceRoot, relativePath), "utf8");
}

function transpile(relativePath) {
  return ts.transpileModule(readSource(relativePath), {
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
  const result = await postcss([tailwindcss({ base: sourceRoot, optimize: false })]).process(readSource("app/globals.css"), { from: cssPath });
  return result.css;
}

async function fixtureMessages() {
  const { navigation_items } = await import(pathToFileURL(path.join(sourceRoot, "supabase/seed/demo-data.mjs")).href);
  return Object.fromEntries(directions.map(({ locale }) => {
    const source = JSON.parse(readSource(`messages/${locale}.json`));
    const Navigation = navigation_items.filter((item) => item.placement === "header" && item.is_visible && !item.parent_id)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((item) => ({ id: item.id, href: item.href, label: item[`label_${locale}`] }));
    return [locale, { Theme: source.Theme, Common: source.Common, Brand: source.Brand, Site: source.Site, Navigation }];
  }));
}

function browserModules() {
  const react = readFileSync(path.join(workspaceRoot, "node_modules", "react/cjs/react.development.js"), "utf8");
  return {
    react,
    "react/jsx-runtime": readFileSync(path.join(workspaceRoot, "node_modules", "react/cjs/react-jsx-runtime.development.js"), "utf8"),
    scheduler: readFileSync(path.join(workspaceRoot, "node_modules", "scheduler/cjs/scheduler.development.js"), "utf8"),
    "react-dom": readFileSync(path.join(workspaceRoot, "node_modules", "react-dom/cjs/react-dom.development.js"), "utf8"),
    "react-dom/client": readFileSync(path.join(workspaceRoot, "node_modules", "react-dom/cjs/react-dom-client.development.js"), "utf8"),
    "./ThemeController": transpile("components/theme/ThemeController.tsx"),
    "./ThemeSelector": transpile("components/theme/ThemeSelector.tsx"),
    "@/lib/theme/store": transpile("lib/theme/store.ts"),
    "./preference": transpile("lib/theme/preference.ts"),
    "./HeaderNavigation": transpile("components/site/HeaderNavigation.tsx"),
    "./header-navigation": transpile("components/site/header-navigation.ts"),
    "./Interactive": transpile("components/site/Interactive.tsx"),
    "./DeveloperCredit": transpile("components/site/DeveloperCredit.tsx"),
    "./gallery-navigation": transpile("components/site/gallery-navigation.ts"),
    "./AdminShell": transpile("components/admin/AdminShell.tsx"),
    "./ui/shell": transpile("components/admin/ui/shell.tsx"),
    "next/navigation": `exports.usePathname=()=>window.location.pathname;exports.useRouter=()=>({push:()=>{},replace:()=>{}});exports.useSearchParams=()=>new URLSearchParams(window.location.search);`,
    "next/link": `const React=require("react");function Link(props){return React.createElement("a",props)}exports.__esModule=true;exports.default=Link;`,
    "next/image": `const React=require("react");const Image=React.forwardRef((props,ref)=>{const {fill,priority,unoptimized,sizes,loading,...rest}=props;const style={objectFit:"cover",...(fill?{position:"absolute",inset:0,width:"100%",height:"100%"}:{}),...props.style};return React.createElement("img",{...rest,ref,src:props.src,style})});exports.__esModule=true;exports.default=Image;`,
    "@/lib/theme/preference": transpile("lib/theme/preference.ts"),
    "@/lib/admin/nav": `exports.filterAdminNav=()=>[{href:"/admin",icon:"home",key:"home"},{href:"/admin/bookings",icon:"book",key:"bookings"},{href:"/admin/catalog",icon:"map",key:"catalog"},{href:"/admin/settings",icon:"settings",key:"settings"},{href:"/admin/users",icon:"users",key:"users"}];`,
    "@/lib/admin/auth": `exports.AppRole={};`,
    "@/lib/public/forms": `exports.inquiryPreviewSchema={safeParse:()=>({success:true})};`,
    "@/lib/i18n/format": `exports.formatMoney=(value)=>String(value);exports.formatNumber=(value)=>String(value);`,
    "@/lib/i18n/localized": `exports.AppLocale={};`,
    "@/lib/analytics/events": `exports.trackAnalytics=()=>{};`,
  };
}

function fixtureHtml(css, bootstrap, modules, messages) {
  const safeCss = css.replaceAll("</style", "<\\/style");
  const safeModules = JSON.stringify(modules).replaceAll("<", "\\u003c");
  const safeMessages = JSON.stringify(messages).replaceAll("<", "\\u003c");
  const safeBootstrap = bootstrap.replaceAll("</script", "<\\/script");
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>${safeCss}</style>
<script>${safeBootstrap}</script>
<script>window.__themeBeforeReact=document.documentElement.getAttribute("data-theme");</script>
</head>
<body>
<div id="root"></div>
<script>
window.process={env:{NODE_ENV:"development"}};
const moduleSources=${safeModules};
const messages=${safeMessages};
const moduleCache=Object.create(null);
function require(id){if(moduleCache[id])return moduleCache[id].exports;if(!Object.prototype.hasOwnProperty.call(moduleSources,id))throw new Error("Missing browser module: "+id);const module={exports:{}};moduleCache[id]=module;new Function("require","module","exports",moduleSources[id])(require,module,module.exports);return module.exports;}
function h(React,type,props,...children){return React.createElement(type,props,...children);}
(async()=>{
  try {
    const params=new URLSearchParams(location.search);
    const locale=params.get("locale")||"ar";
    const dir=locale==="ar"?"rtl":"ltr";
    const count=Math.max(1,Number(params.get("count")||1));
    document.documentElement.lang=locale;
    document.documentElement.dir=dir;
    const React=require("react");
    const {createRoot}=require("react-dom/client");
    const {ThemeController}=require("./ThemeController");
    const {ThemeSelector}=require("./ThemeSelector");
    const {AdaptiveSiteHeader,DesktopHeaderNavigation,HeaderNavLink}=require("./HeaderNavigation");
    const {Menu,Gallery}=require("./Interactive");
    const {DeveloperCredit}=require("./DeveloperCredit");
    const {AdminShell}=require("./AdminShell");
    const copy=messages[locale];
    const themeLabels=copy.Theme;
    const site=copy.Site;
    const labels={menu:site.menu,more:site.moreLinks,book:site.book,language:locale==="ar"?"English":"العربية",languageShort:locale==="ar"?"EN":"AR",languageHref:locale==="ar"?"/en":"/ar",languageAria:copy.Common.languageSwitchLabel+": "+(locale==="ar"?"English":"العربية"),brand:copy.Brand.name,gallery:site.gallery,close:site.close,expand:site.expand,previous:site.previousImage,next:site.nextImage,imageCount:site.imageCount,of:site.of,thumbnail:site.thumbnailImage};
    window.__fixtureBrand=labels.brand;
    window.__themeLabels=themeLabels;
    const image="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='900' height='560'%3E%3Crect width='900' height='560' fill='%235b7f8b'/%3E%3Ccircle cx='690' cy='150' r='120' fill='%23d8b66f'/%3E%3Cpath d='M0 470 260 250 420 390 610 220 900 500V560H0Z' fill='%230b1f3a'/%3E%3C/svg%3E";
    const images=Array.from({length:count},(_,index)=>({src:image,alt:site.gallery+" "+(index+1)}));
    const link=(href,text)=>h(React,HeaderNavLink,{href,className:"header-nav-link"},h(React,"span",{lang:locale},text));
    const items=[...copy.Navigation,{id:"tracking-fallback",href:"/booking",label:site.trackBooking,protectsTracking:true}].map(item=>({
      ...item,label:h(React,"span",{lang:locale},item.label),
      dropdownChildren:["/trips","/destinations"].includes(item.href)?link(item.href,item.label+" ↗"):undefined,
      moreContent:link(item.href,item.label),
    }));
    function MobileNavigation(){return h(React,React.Fragment,null,...items.map(item=>h(React,HeaderNavLink,{key:item.id,href:item.href,className:"header-nav-link"},item.label)),h(React,"a",{href:"/trips",className:"btn btn-gold mobile-menu-cta"},labels.book));}
    function BrandName(){return h(React,"strong",{className:"brand-name",lang:locale},labels.brand);}
    function Header(){return h(React,AdaptiveSiteHeader,null,h(React,"div",{className:"container nav-wrap"},h(React,"a",{href:"/",className:"logo"},h(React,"img",{src:"/brand/icon-trimmed.png",alt:"",width:42,height:39}),h(React,BrandName)),h(React,DesktopHeaderNavigation,{items,label:labels.menu,moreLabel:labels.more}),h(React,"div",{className:"nav-actions"},h(React,ThemeSelector,{label:themeLabels.label,system:themeLabels.system,light:themeLabels.light,dark:themeLabels.dark}),h(React,"a",{href:labels.languageHref,lang:locale==="ar"?"en":"ar",hrefLang:locale==="ar"?"en":"ar",className:"language-switcher","aria-label":labels.languageAria,"data-testid":"language-switch"},h(React,"span",{className:"language-label-short"},labels.languageShort)),h(React,"a",{href:"/trips",className:"btn btn-gold header-cta"},labels.book),h(React,Menu,{label:labels.menu},h(React,MobileNavigation)))));}
    function AdminFixture(){return h(React,"div",{"data-admin-root":""},h(React,"div",{className:"admin-theme-toolbar"},h(React,ThemeSelector,{label:themeLabels.label,system:themeLabels.system,light:themeLabels.light,dark:themeLabels.dark})),h(React,AdminShell,{role:"owner",labels:{home:locale==="ar"?"الرئيسية":"Home",bookings:locale==="ar"?"الحجوزات":"Bookings",catalog:locale==="ar"?"الكتالوج":"Catalog",settings:locale==="ar"?"الإعدادات":"Settings",users:locale==="ar"?"المستخدمون":"Users"},brand:"Admin",openLabel:"Open menu",closeLabel:"Close menu",logout:"Log out",logoutAction:async()=>{}},h(React,"section",{className:"admin-login-shell rounded-(--radius-card) border border-line bg-white p-6",style:{marginBlock:"24px"}},h(React,"h1",null,locale==="ar"?"تسجيل دخول الإدارة":"Admin login"),h(React,"p",{className:"text-muted"},locale==="ar"?"واجهة اختبار محلية بدون مصادقة حية":"Local test shell without live authentication"),h(React,"form",{className:"grid gap-3",onSubmit:(event)=>event.preventDefault()},h(React,"label",null,locale==="ar"?"البريد الإلكتروني":"Email",h(React,"input",{type:"email",value:"staff@example.test",readOnly:true})),h(React,"label",null,locale==="ar"?"كلمة المرور":"Password",h(React,"input",{type:"password",value:"not-a-secret",readOnly:true})),h(React,"button",{type:"submit",className:"btn btn-dark",style:{marginBlockStart:"8px"}},locale==="ar"?"دخول تجريبي":"Demo sign in")),h(React,"div",{className:"mt-4 inline-flex min-h-8 items-center rounded-full bg-emerald-100 px-3 text-sm text-emerald-900",id:"status-badge"},locale==="ar"?"جاهز":"Ready"))));}
    function PublicFixture(){return h(React,"div",{className:"site-page"},h(React,Header),h(React,"main",{className:"container"},h(React,"section",{className:"hero"},h(React,"div",{className:"hero-copy"},h(React,"p",{className:"eyebrow"},site.upcoming),h(React,"h1",{id:"hero-title"},site.trips),h(React,"p",{className:"hero-lede"},site.illustrative),h(React,"a",{href:"/trips",className:"text-link"},labels.book))),h(React,"section",{className:"content-section"},h(React,"div",{className:"trip-card"},h(React,"div",{className:"trip-image-link"},h(React,"img",{src:image,alt:site.gallery,style:{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:"cover"}}),h(React,"span",{className:"tag"},site.blog)),h(React,"div",{className:"trip-body"},h(React,"h2",null,site.destinations),h(React,"p",{className:"trip-summary"},site.illustrative),h(React,"button",{className:"btn btn-gold",type:"button"},labels.book)))),h(React,"section",{className:"content-section",id:"gallery-section"},h(React,Gallery,{images,labels:{gallery:labels.gallery,close:labels.close,expand:labels.expand,previous:labels.previous,next:labels.next,imageCount:labels.imageCount,of:labels.of,thumbnail:labels.thumbnail,fallback:site.imageFallback,__lang_gallery:locale},locale}),h(React,"div",{className:"notice",style:{marginBlockStart:"20px"}},site.unavailable))),h(React,AdminFixture),h(React,"footer",{className:"footer"},h(React,"div",{className:"container"},h(React,"div",{className:"footer-bottom"},h(React,"p",null,site.footerNote),h(React,"nav",{"aria-label":site.policies},h(React,"a",{href:"/policies/privacy"},site.policiesPrivacy)),h(React,DeveloperCredit,{labels:site})))));}
    window.__reactStarted=true;
    createRoot(document.getElementById("root")).render(h(React,React.Fragment,null,h(React,ThemeController),h(React,PublicFixture)));
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    window.__fixtureReady=true;
    window.dispatchEvent(new Event("fixture-ready"));
  } catch(error) {
    document.body.dataset.error=error&&error.stack||String(error);
    window.__fixtureReady=true;
    window.dispatchEvent(new Event("fixture-ready"));
  }
})();
</script>
</body></html>`;
}

class CdpClient {
  constructor(target) {
    this.target = target;
    this.socket = undefined;
    this.sequence = 0;
    this.pending = new Map();
    this.events = new Map();
    this.errors = [];
  }

  async connect() {
    this.socket = new WebSocket(this.target.webSocketDebuggerUrl);
    this.socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      if (message.method === "Runtime.exceptionThrown") {
        this.errors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? "browser exception");
        browserErrors.push({ target: this.target.id, message: this.errors.at(-1) });
      }
      if (message.id !== undefined) {
        const waiter = this.pending.get(message.id);
        if (!waiter) return;
        this.pending.delete(message.id);
        clearTimeout(waiter.timer);
        if (message.error) waiter.reject(new Error(message.error.message));
        else waiter.resolve(message.result);
        return;
      }
      for (const listener of this.events.get(message.method) ?? []) listener(message.params ?? {});
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("CDP WebSocket open timed out")), 8000);
      this.socket.addEventListener("open", () => { clearTimeout(timer); resolve(); }, { once: true });
      this.socket.addEventListener("error", () => { clearTimeout(timer); reject(new Error("CDP WebSocket connection failed")); }, { once: true });
    });
    this.socket.addEventListener("close", () => {
      for (const waiter of this.pending.values()) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error("CDP WebSocket closed"));
      }
      this.pending.clear();
    }, { once: true });
  }

  on(method, listener) {
    const listeners = this.events.get(method) ?? new Set();
    listeners.add(listener);
    this.events.set(method, listeners);
    return () => listeners.delete(listener);
  }

  waitForEvent(method, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const off = this.on(method, (params) => { clearTimeout(timer); off(); resolve(params); });
      const timer = setTimeout(() => { off(); reject(new Error(`Timed out waiting for CDP event ${method}`)); }, timeout);
    });
  }

  rpc(method, params = {}, timeout = 10000) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error(`CDP socket unavailable for ${method}`));
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP RPC timed out: ${method}`));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.socket.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  async evaluate(expression, timeout = 10000) {
    const result = await this.rpc("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }, timeout);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? "Browser evaluation failed");
    return result.result?.value;
  }

  async ready() {
    await this.evaluate(`new Promise((resolve,reject)=>{if(window.__fixtureReady)resolve(true);else window.addEventListener("fixture-ready",()=>resolve(true),{once:true});})`, 12000);
    const error = await this.evaluate("document.body.dataset.error || ''");
    if (error) throw new Error(`Fixture render failed: ${error}`);
  }

  async navigate(url) {
    const loaded = this.waitForEvent("Page.loadEventFired", 12000);
    await this.rpc("Page.navigate", { url }, 12000);
    await loaded;
    await this.ready();
  }

  async close() {
    for (const waiter of this.pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error("CDP client closing"));
    }
    this.pending.clear();
    try { this.socket?.close(); } catch {}
  }
}

async function listTargets(port) {
  return (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json());
}

async function connectTarget(target) {
  const client = new CdpClient(target);
  await client.connect();
  resources.clients.push(client);
  await client.rpc("Page.enable");
  await client.rpc("Runtime.enable");
  return client;
}

async function configureViewport(page, width, os = "light") {
  await page.rpc("Emulation.setDeviceMetricsOverride", { width, height: width === 1440 ? 760 : 760, deviceScaleFactor: 1, mobile: width < 600 });
  await page.rpc("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "prefers-color-scheme", value: os }] });
}

async function setStoredPreference(page, preference) {
  const value = preference === null ? "null" : JSON.stringify(preference);
  await page.evaluate(`(() => { try { localStorage.clear(); ${preference === null ? "" : `localStorage.setItem("twa-theme",${value});`} return {blocked:false,keys:Object.keys(localStorage)}; } catch(error) { return {blocked:true,error:String(error)}; } })()`);
}

async function waitForExpression(page, expression, timeout = 2500) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.evaluate(expression)) return true;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  return false;
}

function matchedStyleEvidence(response) {
  const collect = (entry, inherited = false) => {
    const rule = entry.rule ?? entry;
    const declarations = (rule.style?.cssProperties ?? [])
      .filter((property) => ["background", "background-color", "color"].includes(property.name))
      .map((property) => ({ name: property.name, value: property.value, important: property.important === true }));
    if (!declarations.length) return null;
    return {
      inherited,
      selector: rule.selectorList?.text ?? null,
      origin: rule.origin ?? null,
      styleSheetId: rule.style?.styleSheetId ?? null,
      media: (rule.media ?? []).map((media) => ({ text: media.text ?? null, source: media.source ?? null, expressions: media.expressions ?? null })),
      declarations,
    };
  };
  return [
    ...(response.matchedCSSRules ?? []).map((entry) => collect(entry)).filter(Boolean),
    ...(response.inheritedStyleRules ?? []).map((entry) => collect(entry, true)).filter(Boolean),
  ];
}

async function bodyStyleEvidence(page) {
  await page.rpc("DOM.enable");
  await page.rpc("CSS.enable");
  const documentNode = await page.rpc("DOM.getDocument", { depth: -1, pierce: true });
  const bodyNode = await page.rpc("DOM.querySelector", { nodeId: documentNode.root.nodeId, selector: "body" });
  if (!bodyNode.nodeId) return { matchedRules: [], bodyNodeId: null };
  const matched = await page.rpc("CSS.getMatchedStylesForNode", { nodeId: bodyNode.nodeId });
  return { bodyNodeId: bodyNode.nodeId, matchedRules: matchedStyleEvidence(matched) };
}

async function snapshot(page) {
  return page.evaluate(`(() => {
    const rect=(selector)=>{const e=document.querySelector(selector);if(!e)return null;const r=e.getBoundingClientRect();const s=getComputedStyle(e);return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom,display:s.display,visibility:s.visibility,color:s.color,backgroundColor:s.backgroundColor,fontSize:s.fontSize,fontWeight:s.fontWeight,filter:s.filter};};
    const style=(selector)=>{const e=document.querySelector(selector);if(!e)return null;const s=getComputedStyle(e);let parent=e.parentElement;let backgroundBase=getComputedStyle(document.body).backgroundColor;while(parent){const candidate=getComputedStyle(parent).backgroundColor;if(candidate!=="transparent"&&candidate!=="rgba(0, 0, 0, 0)"){backgroundBase=candidate;break;}parent=parent.parentElement;}return {color:s.color,backgroundColor:s.backgroundColor,backgroundBase,display:s.display,visibility:s.visibility,fontSize:s.fontSize,fontWeight:s.fontWeight,filter:s.filter};};
    return {theme:document.documentElement.getAttribute("data-theme"),lang:document.documentElement.lang,dir:document.documentElement.dir,preference:document.querySelector(".theme-selector-icon")?.getAttribute("data-theme-icon")??null,storageKeys:Object.keys(localStorage),storageValue:localStorage.getItem("twa-theme"),beforeReact:window.__themeBeforeReact,reactStarted:window.__reactStarted,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,header:rect(".site-header"),brand:(()=>{const e=document.querySelector(".site-header .brand-name"),logo=e?.closest(".logo"),actions=document.querySelector(".site-header .nav-actions"),header=document.querySelector(".site-header");if(!e||!logo||!actions||!header)return null;const r=e.getBoundingClientRect(),lr=logo.getBoundingClientRect(),ar=actions.getBoundingClientRect(),hr=header.getBoundingClientRect(),s=getComputedStyle(e),range=document.createRange();range.selectNodeContents(e);const textRects=[...range.getClientRects()].filter(rect=>rect.width>.1&&rect.height>.1),tr=range.getBoundingClientRect();return {text:e.textContent?.trim()??"",expected:window.__fixtureBrand,lang:e.lang,childElements:e.children.length,rows:new Set(textRects.map(rect=>Math.round(rect.top*10)/10)).size,rect:{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height},textRect:{left:tr.left,right:tr.right,top:tr.top,bottom:tr.bottom,width:tr.width,height:tr.height},lineHeight:parseFloat(s.lineHeight),fontSize:parseFloat(s.fontSize),whiteSpace:s.whiteSpace,clipped:e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1,textContained:tr.left>=r.left-.5&&tr.right<=r.right+.5&&tr.top>=r.top-.5&&tr.bottom<=r.bottom+.5,contained:r.left>=lr.left-.5&&r.right<=lr.right+.5&&r.top>=lr.top-.5&&r.bottom<=lr.bottom+.5&&lr.left>=hr.left-.5&&lr.right<=hr.right+.5&&lr.top>=hr.top-.5&&lr.bottom<=hr.bottom+.5,separated:lr.right<=ar.left+.5||ar.right<=lr.left+.5}})(),languageSwitch:(()=>{const e=document.querySelector(".site-header .language-switcher");if(!e)return null;return {text:e.textContent?.trim()??"",expectedText:document.documentElement.lang==="ar"?"EN":"AR",href:e.getAttribute("href"),expectedHref:document.documentElement.lang==="ar"?"/en":"/ar",lang:e.getAttribute("lang"),hrefLang:e.getAttribute("hreflang"),ariaLabel:e.getAttribute("aria-label"),svgCount:e.querySelectorAll("svg").length,fullLabelCount:e.querySelectorAll(".language-label-full").length,shortLabelCount:e.querySelectorAll(".language-label-short").length}})(),offerLinks:[...document.querySelectorAll(".site-header .header-offers-link")].map((e)=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();let parent=e.parentElement,backgroundBase=getComputedStyle(document.body).backgroundColor;while(parent){const candidate=getComputedStyle(parent).backgroundColor;if(candidate!=="transparent"&&candidate!=="rgba(0, 0, 0, 0)"){backgroundBase=candidate;break;}parent=parent.parentElement;}return {surface:e.closest(".mobile-menu-wrap")?"mobile":e.closest(".header-more-content")?"more":"direct",href:e.getAttribute("href"),text:e.textContent?.trim()??"",className:e.className,color:s.color,textShadow:s.textShadow,animationName:s.animationName,backgroundBase,visible:r.width>.1&&r.height>.1}}),headerControls:{theme:rect(".site-header .theme-selector"),language:rect(".site-header .language-switcher"),menu:rect(".site-header .menu-toggle"),desktopNav:rect(".site-header .desktop-nav")},themeButtons:[...document.querySelectorAll("button.theme-selector")].map((e)=>({tagName:e.tagName,type:e.type,options:e.querySelectorAll("option").length,selects:e.querySelectorAll("select").length,text:e.textContent?.trim()??"",title:e.getAttribute("title"),ariaLabel:e.getAttribute("aria-label"),preference:e.querySelector(".theme-selector-icon")?.getAttribute("data-theme-icon")??null,rect:(()=>{const r=e.getBoundingClientRect();return {width:r.width,height:r.height,x:r.x,y:r.y,right:r.right,bottom:r.bottom}})(),display:getComputedStyle(e).display})),gallery:{stage:rect(".gallery-stage"),label:rect(".gallery-label"),main:rect("[data-gallery-main]"),photo:rect("[data-gallery-main] .photo"),image:rect("[data-gallery-main] .photo img"),thumbnails:document.querySelectorAll("[data-gallery-thumbnail]").length,dialog:document.querySelector("[data-gallery-dialog]")?.open??false,dialogStyle:style("[data-gallery-dialog]"),imageFilters:[...document.querySelectorAll(".photo img")].map((e)=>getComputedStyle(e).filter)},admin:{root:rect("[data-admin-root]"),heading:rect("[data-admin-root] h1"),input:rect("[data-admin-root] input[type=email]"),badge:rect("#status-badge"),inputStyle:style("[data-admin-root] input[type=email]"),badgeStyle:style("#status-badge")},samples:["body","#hero-title",".hero-lede",".tag",".header-cta",".site-header .theme-selector",".site-header .language-switcher",".site-header .menu-toggle",".gallery-label","[data-admin-root] h1","[data-admin-root] input[type=email]","#status-badge"].map((selector)=>({selector,rect:rect(selector),style:style(selector)}))};
  })()`);
}

async function developerCreditSnapshot(page) {
  return page.evaluate(`(() => {
    const root=document.querySelector("[data-developer-credit]");
    if(!root)return null;
    const rectOf=(element)=>{const rect=element.getBoundingClientRect();return {x:rect.x,y:rect.y,right:rect.right,bottom:rect.bottom,width:rect.width,height:rect.height};};
    const backgroundFor=(element)=>{let parent=element;while(parent){const color=getComputedStyle(parent).backgroundColor;if(color!=="transparent"&&color!=="rgba(0, 0, 0, 0)")return color;parent=parent.parentElement;}return getComputedStyle(document.body).backgroundColor;};
    const style=getComputedStyle(root);
    const policy=document.querySelector(".footer-bottom > nav:not(.developer-credit-links)");
    const name=root.querySelector(".developer-credit-name");
    const nav=root.querySelector(".developer-credit-links");
    const links=[...root.querySelectorAll("a")].map((link)=>{const linkStyle=getComputedStyle(link);return {text:link.textContent?.trim()??"",href:link.href,target:link.target,rel:link.rel,rect:rectOf(link),color:linkStyle.color,background:backgroundFor(link)};});
    return {rect:rectOf(root),policy:policy?rectOf(policy):null,flexWrap:style.flexWrap,borderBlockStartWidth:style.borderBlockStartWidth,paddingInlineEnd:getComputedStyle(root.closest(".footer-bottom")).paddingInlineEnd,name:{text:name?.textContent?.trim()??"",tag:name?.tagName??null,lang:name?.lang??null,dir:name?.dir??null},navLabel:nav?.getAttribute("aria-label")??null,links};
  })()`);
}

async function developerCreditKeyboardFocus(page) {
  await page.evaluate(`document.querySelector(".footer-bottom > nav:not(.developer-credit-links) a")?.focus()`);
  await pressKey(page, "Tab");
  return page.evaluate(`(() => {const active=document.activeElement;const style=active?getComputedStyle(active):null;return {text:active?.textContent?.trim()??"",inDeveloperCredit:Boolean(active?.closest("[data-developer-credit]")),outlineStyle:style?.outlineStyle??null,outlineWidth:style?.outlineWidth??null};})()`);
}

async function themeControlsSnapshot(page) {
  return page.evaluate(`(() => [...document.querySelectorAll("button.theme-selector")].map((control) => {
    const icon=control.querySelector(".theme-selector-icon");
    const svg=icon?.querySelector("svg");
    const preference=icon?.getAttribute("data-theme-icon")??null;
    const controlRect=control.getBoundingClientRect();
    const labels=window.__themeLabels;
    return {
      surface:control.closest(".site-header")?"site":control.closest(".admin-theme-toolbar")?"admin":"unknown",
      tagName:control.tagName,
      type:control.type,
      preference,
      accessibleName:control.getAttribute("aria-label"),
      expectedAccessibleName:labels.label+": "+labels[preference],
      title:control.getAttribute("title"),
      text:control.textContent?.trim()??"",
      optionCount:control.querySelectorAll("option,[role=option]").length,
      selectCount:control.querySelectorAll("select,[role=listbox]").length,
      iconMode:preference,
      iconAriaHidden:icon?.getAttribute("aria-hidden")??null,
      svgAriaHidden:svg?.getAttribute("aria-hidden")??null,
      controlRect:{width:controlRect.width,height:controlRect.height},
    };
  }))()`);
}

function parseColor(value) {
  if (!value || value === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const oklch = value.match(/^oklch\(([^)]+)\)$/i);
  if (oklch) {
    const parts = oklch[1].replaceAll("/", " ").split(/[ ,]+/).filter(Boolean);
    const lightness = parts[0].endsWith("%") ? Number.parseFloat(parts[0]) / 100 : Number.parseFloat(parts[0]);
    const chroma = parts[1].endsWith("%") ? Number.parseFloat(parts[1]) / 100 : Number.parseFloat(parts[1]);
    const hue = (Number.parseFloat(parts[2]) * Math.PI) / 180;
    const labA = chroma * Math.cos(hue);
    const labB = chroma * Math.sin(hue);
    const l = (lightness + 0.3963377774 * labA + 0.2158037573 * labB) ** 3;
    const m = (lightness - 0.1055613458 * labA - 0.0638541728 * labB) ** 3;
    const s = (lightness - 0.0894841775 * labA - 1.291485548 * labB) ** 3;
    const red = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const green = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const blue = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
    const toSrgb = (channel) => 255 * (channel <= 0.0031308 ? 12.92 * channel : 1.055 * Math.max(channel, 0) ** (1 / 2.4) - 0.055);
    return { r: Math.max(0, Math.min(255, toSrgb(red))), g: Math.max(0, Math.min(255, toSrgb(green))), b: Math.max(0, Math.min(255, toSrgb(blue))), a: 1 };
  }
  const hex = value.match(/^#([0-9a-f]{3,8})$/i);
  if (hex) {
    const digits = hex[1];
    const expanded = digits.length <= 4 ? [...digits].map((digit) => digit + digit).join("") : digits;
    return { r: Number.parseInt(expanded.slice(0, 2), 16), g: Number.parseInt(expanded.slice(2, 4), 16), b: Number.parseInt(expanded.slice(4, 6), 16), a: expanded.length >= 8 ? Number.parseInt(expanded.slice(6, 8), 16) / 255 : 1 };
  }
  const rgb = value.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const parts = rgb[1].replaceAll("/", " ").split(/[ ,]+/).filter(Boolean);
    const alpha = parts[3] === undefined ? 1 : (parts[3].endsWith("%") ? Number.parseFloat(parts[3]) / 100 : Number.parseFloat(parts[3]));
    const channel = (part) => part.endsWith("%") ? Math.round(Number.parseFloat(part) * 2.55) : Number.parseFloat(part);
    return { r: channel(parts[0]), g: channel(parts[1]), b: channel(parts[2]), a: alpha };
  }
  return null;
}

function composite(foreground, background) {
  if (!foreground) return background;
  if (foreground.a >= 0.999) return foreground;
  const alpha = foreground.a + background.a * (1 - foreground.a);
  if (!alpha) return { r: 0, g: 0, b: 0, a: 0 };
  return { r: (foreground.r * foreground.a + background.r * background.a * (1 - foreground.a)) / alpha, g: (foreground.g * foreground.a + background.g * background.a * (1 - foreground.a)) / alpha, b: (foreground.b * foreground.a + background.b * background.a * (1 - foreground.a)) / alpha, a: alpha };
}

function luminance(color) {
  const channel = (value) => {
    const normalized = value / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

function contrast(first, second) {
  if (!first || !second) return 0;
  const one = luminance(first);
  const two = luminance(second);
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
}

function addContrastChecks(snapshotValue, context) {
  for (const sample of snapshotValue.samples) {
    if (!sample.rect || sample.rect.display === "none" || sample.rect.visibility === "hidden") continue;
    const foreground = parseColor(sample.style.color);
    const ownBackground = parseColor(sample.style.backgroundColor);
    const baseBackground = parseColor(sample.style.backgroundBase) ?? { r: 247, g: 244, b: 238, a: 1 };
    const background = ownBackground && ownBackground.a < 0.999 ? composite(ownBackground, baseBackground) : ownBackground;
    const ratio = contrast(foreground, background);
    check(ratio >= 4.5, `${context} ${sample.selector} contrast is ${ratio.toFixed(2)}:1`, { selector: sample.selector, color: sample.style.color, background: sample.style.backgroundColor, ratio });
  }
}

async function navigateCase(page, baseUrl, width, direction, preference, os, count) {
  await configureViewport(page, width, os);
  await setStoredPreference(page, preference);
  const url = `${baseUrl}/fixture.html?locale=${direction.locale}&count=${count}&case=${width}-${direction.locale}-${preference}-${os}-${Date.now()}`;
  await page.navigate(url);
  const expectedTheme = preference === "system" ? (os === "dark" ? "dark" : "light") : preference;
  const value = await snapshot(page);
  const developerCredit = await developerCreditSnapshot(page);
  const developerCreditFocus = await developerCreditKeyboardFocus(page);
  const themeControls = await themeControlsSnapshot(page);
  const context = `${direction.locale} ${width}px ${preference}/${os}`;
  measurements.push({ context, snapshot: value, developerCredit, developerCreditFocus, themeControls });
  check(value.theme === expectedTheme, `${context} resolved theme is ${value.theme}, expected ${expectedTheme}`, value);
  check(value.lang === direction.locale && value.dir === direction.dir, `${context} locale direction mismatch`, { lang: value.lang, dir: value.dir });
  check(value.beforeReact === expectedTheme && value.reactStarted === true, `${context} first-paint bootstrap did not resolve before React`, { beforeReact: value.beforeReact, reactStarted: value.reactStarted });
  check(value.storageKeys.every((key) => key === "twa-theme"), `${context} localStorage contains a non-preference key`, { keys: value.storageKeys });
  check(value.overflow <= 1, `${context} horizontal overflow is ${value.overflow}px`, { overflow: value.overflow });
  check(Boolean(developerCredit && developerCredit.rect.x >= -1 && developerCredit.rect.right <= width + 1 && developerCredit.rect.width > 0), `${context} developer credit leaves the viewport`, developerCredit);
  check(Boolean(developerCredit && developerCredit.flexWrap === "wrap" && Number.parseFloat(developerCredit.borderBlockStartWidth) >= 1 && Number.parseFloat(developerCredit.paddingInlineEnd) >= (width <= 649 ? 62 : 65)), `${context} developer credit is not separated, wrapping, or protected from the floating contact action`, developerCredit);
  check(Boolean(developerCredit?.policy && developerCredit.policy.bottom <= developerCredit.rect.y + 1), `${context} developer credit is not below the policies row`, developerCredit);
  check(Boolean(developerCredit && developerCredit.name.text === "Eng. Ahmed Gomaa" && developerCredit.name.tag === "BDI" && developerCredit.name.lang === "en" && developerCredit.name.dir === "ltr"), `${context} developer name or bidi metadata changed`, developerCredit?.name);
  check(Boolean(developerCredit && developerCredit.navLabel && developerCredit.links.length === 2), `${context} developer credit navigation is missing its accessible name or links`, developerCredit);
  const expectedCreditLinks = new Map([["Facebook", "https://www.facebook.com/eng2612"], ["LinkedIn", "https://www.linkedin.com/in/ahmed-gomaa95/"]]);
  for (const link of developerCredit?.links ?? []) {
    const expectedHref = expectedCreditLinks.get(link.text);
    const ratio = contrast(parseColor(link.color), parseColor(link.background));
    check(Boolean(expectedHref && link.href === expectedHref && link.target === "_blank" && link.rel.split(/\s+/).sort().join(" ") === "noopener noreferrer"), `${context} ${link.text} developer link metadata changed`, link);
    check(link.rect.height >= 44 && link.rect.width >= 44, `${context} ${link.text} developer link target is below 44px`, link.rect);
    check(ratio >= 4.5, `${context} ${link.text} developer link contrast is ${ratio.toFixed(2)}:1`, { ...link, ratio });
  }
  check(Boolean(developerCreditFocus.inDeveloperCredit && developerCreditFocus.text === "Facebook" && developerCreditFocus.outlineStyle !== "none" && Number.parseFloat(developerCreditFocus.outlineWidth) >= 3), `${context} developer link lacks a visible keyboard focus outline`, developerCreditFocus);
  check(Boolean(value.header && value.header.right <= width + 1 && value.header.x >= -1), `${context} header leaves viewport`, value.header);
  check(Boolean(value.brand && value.brand.text === value.brand.expected && value.brand.lang === direction.locale && value.brand.childElements === 0), `${context} header brand does not preserve the dynamic localized owner text as plain content`, value.brand);
  check(Boolean(value.brand && value.brand.rows === 1 && value.brand.whiteSpace === "nowrap" && !value.brand.clipped && value.brand.textContained && value.brand.contained && value.brand.separated && value.brand.rect.height <= value.header.height + 1), `${context} single-line header brand wraps, clips, escapes, or intersects actions`, value.brand);
  const expectedLanguageName = direction.locale === "ar" ? "English" : "العربية";
  const expectedLanguageTarget = direction.locale === "ar" ? "en" : "ar";
  check(Boolean(value.languageSwitch && value.languageSwitch.text === value.languageSwitch.expectedText && value.languageSwitch.href === value.languageSwitch.expectedHref && value.languageSwitch.lang === expectedLanguageTarget && value.languageSwitch.hrefLang === expectedLanguageTarget && value.languageSwitch.ariaLabel?.endsWith(expectedLanguageName)), `${context} language switcher did not preserve its target metadata and localized accessible name`, value.languageSwitch);
  check(Boolean(value.languageSwitch && value.languageSwitch.svgCount === 0 && value.languageSwitch.fullLabelCount === 0 && value.languageSwitch.shortLabelCount === 1 && ["EN", "AR"].includes(value.languageSwitch.text)), `${context} language switcher exposes a globe or visible full language name`, value.languageSwitch);
  check(value.offerLinks.length === 2 && value.offerLinks.some((link) => link.surface === "mobile") && value.offerLinks.some((link) => link.surface === "direct" || link.surface === "more") && value.offerLinks.every((link) => link.href === "/offers" && link.text.length > 0 && link.className.split(/\s+/).includes("header-offers-link")), `${context} Offers emphasis is missing from direct/More or mobile route-derived links`, value.offerLinks);
  for (const offer of value.offerLinks) {
    const foreground = parseColor(offer.color);
    const rawBackground = parseColor(offer.backgroundBase) ?? { r: 247, g: 244, b: 238, a: 1 };
    const background = rawBackground.a < .999 ? composite(rawBackground, { r: 255, g: 255, b: 255, a: 1 }) : rawBackground;
    const ratio = contrast(foreground, background);
    check(offer.textShadow !== "none" && offer.animationName === "none" && ratio >= 4.5, `${context} ${offer.surface} Offers link lacks a static readable gold glow (${ratio.toFixed(2)}:1)`, { ...offer, ratio });
  }
  check(value.themeButtons.length === 2 && value.themeButtons.every((button) => button.tagName === "BUTTON" && button.type === "button" && button.options === 0 && button.selects === 0 && button.text === "" && button.title === null && button.ariaLabel && button.preference === preference), `${context} theme controls are not icon-only labeled buttons`, value.themeButtons);
  check(value.themeButtons.every((button) => button.rect.height >= 44 && button.rect.width >= 44), `${context} theme button target is below 44px`, value.themeButtons);
  check(themeControls.length === 2 && themeControls.some((control) => control.surface === "site") && themeControls.some((control) => control.surface === "admin"), `${context} site/admin theme controls are missing`, themeControls);
  check(themeControls.every((control) => control.tagName === "BUTTON" && control.type === "button" && control.optionCount === 0 && control.selectCount === 0 && control.title === null && control.text === ""), `${context} theme control exposes a select, options, tooltip, or visible wording`, themeControls);
  check(themeControls.every((control) => control.preference === preference && control.iconMode === preference && control.iconAriaHidden === "true" && control.svgAriaHidden === "true"), `${context} icon does not represent the explicit preference`, themeControls);
  check(themeControls.every((control) => control.accessibleName === control.expectedAccessibleName), `${context} accessible name does not include the localized label and preferred mode`, themeControls);
  check(themeControls.every((control) => Math.abs(control.controlRect.width - 44) <= .5 && Math.abs(control.controlRect.height - 44) <= .5), `${context} theme button is not 44px`, themeControls);
  for (const [name, rect] of Object.entries(value.headerControls)) {
    if (!rect || rect.display === "none" || rect.visibility === "hidden") continue;
    if (name === "menu" && width >= 900) continue;
    check(rect.height >= 40 && rect.width >= 40, `${context} header ${name} target is too small`, rect);
    check(rect.x >= -1 && rect.right <= width + 1, `${context} header ${name} is outside viewport`, rect);
  }
  if (width < 900) {
    check(value.headerControls.language?.display !== "none" && value.headerControls.menu?.display !== "none", `${context} mobile language/menu visibility regressed`, value.headerControls);
  }
  check(value.gallery.label && value.gallery.stage && value.gallery.label.height < 80 && value.gallery.label.width <= value.gallery.stage.width - 20, `${context} gallery label is not compact`, { label: value.gallery.label, stage: value.gallery.stage });
  const galleryStage = value.gallery.stage;
  const fillsStage = (rect) => Boolean(rect && galleryStage && Math.abs(rect.x - galleryStage.x) <= 1 && Math.abs(rect.y - galleryStage.y) <= 1 && Math.abs(rect.width - galleryStage.width) <= 1 && Math.abs(rect.height - galleryStage.height) <= 1);
  check(fillsStage(value.gallery.main) && fillsStage(value.gallery.photo) && fillsStage(value.gallery.image), `${context} gallery main/photo/image no longer fill the stage`, { stage: galleryStage, main: value.gallery.main, photo: value.gallery.photo, image: value.gallery.image });
  check(value.gallery.thumbnails === (count === 1 ? 0 : 3), `${context} gallery thumbnail count changed`, { expected: count === 1 ? 0 : 3, actual: value.gallery.thumbnails });
  check(value.gallery.imageFilters.every((filter) => filter === "none"), `${context} photograph filter changed`, value.gallery.imageFilters);
  addContrastChecks(value, context);
  return { context, expectedTheme, value };
}

async function saveScreenshot(page, name) {
  const screenshot = await page.rpc("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false });
  await mkdir(screenshotRoot, { recursive: true });
  await writeFile(path.join(screenshotRoot, name), Buffer.from(screenshot.data, "base64"));
  screenshots.push(name);
}

async function saveElementScreenshot(page, selector, name) {
  const clip = await page.evaluate(`(() => {const element=document.querySelector(${JSON.stringify(selector)});const rect=element.getBoundingClientRect();const viewportX=Math.max(0,rect.x-8);const viewportY=Math.max(0,rect.y-8);return {x:viewportX+scrollX,y:viewportY+scrollY,width:Math.min(innerWidth-viewportX,rect.width+16),height:Math.min(innerHeight-viewportY,rect.height+16),scale:1};})()`);
  const screenshot = await page.rpc("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false, clip });
  await mkdir(screenshotRoot, { recursive: true });
  await writeFile(path.join(screenshotRoot, name), Buffer.from(screenshot.data, "base64"));
  screenshots.push(name);
}

async function clickElement(page, selector) {
  const point = await page.evaluate(`(() => {const element=document.querySelector(${JSON.stringify(selector)});if(!element)return null;const rect=element.getBoundingClientRect();return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};})()`);
  if (!point) throw new Error(`Missing click target: ${selector}`);
  await page.rpc("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
  await page.rpc("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
  await page.rpc("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
}

async function pressKey(page, key) {
  const details = key === "Enter"
    ? { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r", unmodifiedText: "\r" }
    : key === "Space"
      ? { key: " ", code: "Space", windowsVirtualKeyCode: 32, text: " ", unmodifiedText: " " }
      : { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 };
  await page.rpc("Input.dispatchKeyEvent", { type: "keyDown", ...details });
  await page.rpc("Input.dispatchKeyEvent", { type: "keyUp", ...details });
}

// The full production-length navigation (including tracking), real logo and all three
// actions must fit with readable spacing, not merely avoid horizontal overflow.
async function testDesktopHeaders(page, baseUrl) {
  const headerWidths = argValue("--header-widths")?.split(",").map(Number) ?? [900, 1024, 1200, 1280, 1440, 1536, 1920, 2560];
  for (const rootFont of [16, 20]) for (const width of headerWidths) for (const direction of directions) for (const preference of ["light", "dark"]) {
    const context = `header ${direction.locale} ${width}px root=${rootFont} ${preference}`;
    await configureViewport(page, width);
    await setStoredPreference(page, preference);
    await page.navigate(`${baseUrl}/fixture.html?locale=${direction.locale}&count=1&case=header-${width}-${rootFont}-${preference}`);
    const stability = await page.evaluate(`(async()=>{
      document.documentElement.style.fontSize=${JSON.stringify(`${rootFont}px`)};
      await document.fonts.ready;
      const header=document.querySelector('.site-header');let passes=0,stable=0,last='',frames=0;const history=[];
      const observer=new MutationObserver(records=>{passes+=records.filter(record=>record.attributeName==='data-navigation-measured').length});
      observer.observe(header,{attributes:true});window.dispatchEvent(new Event('site-header:measure'));
      for(;frames<90;frames++){await new Promise(requestAnimationFrame);const signature=header.dataset.navigationTier+':'+header.dataset.navigationMoreCount+':'+document.querySelector('.desktop-nav').getBoundingClientRect().width+':'+passes;stable=signature===last?stable+1:0;last=signature;history.push({signature,fit:header.dataset.navigationFit,labels:[...document.querySelectorAll('[data-header-nav-index]')].map(e=>e.textContent)});if(stable>=6&&header.dataset.navigationMeasured==='true')break;}
      observer.disconnect();return {settled:stable>=6,frames,passes,fonts:document.fonts.status,history:history.slice(-8)};
    })()`);
    const geometry = await page.evaluate(`(()=>{
      const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
      const visible=e=>e&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
      const header=document.querySelector('.site-header'),nav=document.querySelector('.desktop-nav'),navBounds=rect(nav);
      const controls=[...nav.querySelectorAll(':scope > .header-nav-entry > .header-nav-link, :scope > .header-nav-entry > .nav-dropdown > .nav-trigger, :scope > .header-more-shell > .header-more-dropdown > .nav-trigger')].filter(visible).map(e=>{
        const range=document.createRange();range.selectNodeContents(e);return {text:e.textContent.trim(),...rect(e),content:rect(range),fontSize:parseFloat(getComputedStyle(e).fontSize),sizerDelta:(()=>{const index=e.closest('[data-header-nav-index]')?.dataset.headerNavIndex;if(index===undefined)return 0;const sizer=nav.querySelector('[data-header-size-index="'+index+'"]');return Math.abs(Math.max(sizer.scrollWidth,sizer.getBoundingClientRect().width)-Math.max(e.scrollWidth,e.getBoundingClientRect().width))})()};
      }).sort((a,b)=>a.left-b.left);
      const separations=controls.slice(1).map((item,index)=>({between:[controls[index].text,item.text],gap:item.left-controls[index].right,textGap:item.content.left-controls[index].content.right}));
      const sections=[...document.querySelectorAll('.nav-wrap > .logo,.nav-wrap > .desktop-nav,.nav-wrap > .nav-actions')].map(e=>({name:e.className,...rect(e)})).sort((a,b)=>a.left-b.left);
      const actions=[...document.querySelector('.nav-actions').children].filter(visible).map(rect).sort((a,b)=>a.left-b.left);
      const entries=[...nav.querySelectorAll('[data-header-nav-index]')],overflow=[...nav.querySelectorAll('[data-header-more-index]')],moved=overflow.filter(e=>!e.hidden);
      return {tier:header.dataset.navigationTier,moreCount:Number(header.dataset.navigationMoreCount),controls,separations,sections,controlsContained:controls.every(item=>item.left>=navBounds.left-.5&&item.right<=navBounds.right+.5),actionGaps:actions.slice(1).map((item,index)=>item.left-actions[index].right),navGap:parseFloat(getComputedStyle(nav).columnGap),navFont:getComputedStyle(nav).fontFamily,brandFontSize:parseFloat(getComputedStyle(document.querySelector('.brand-name')).fontSize),brand:(()=>{const e=document.querySelector('.site-header .brand-name'),logo=e.closest('.logo'),actions=document.querySelector('.site-header .nav-actions'),r=rect(e),lr=rect(logo),ar=rect(actions),s=getComputedStyle(e),range=document.createRange();range.selectNodeContents(e);const textRects=[...range.getClientRects()].filter(rect=>rect.width>.1&&rect.height>.1),tr=range.getBoundingClientRect();return {text:e.textContent.trim(),expected:window.__fixtureBrand,lang:e.lang,childElements:e.children.length,rows:new Set(textRects.map(rect=>Math.round(rect.top*10)/10)).size,rect:r,textRect:rect(range),whiteSpace:s.whiteSpace,clipped:e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1,textContained:tr.left>=r.left-.5&&tr.right<=r.right+.5&&tr.top>=r.top-.5&&tr.bottom<=r.bottom+.5,contained:r.left>=lr.left-.5&&r.right<=lr.right+.5&&r.top>=lr.top-.5&&r.bottom<=lr.bottom+.5,separated:lr.right<=ar.left+.5||ar.right<=lr.left+.5}})(),trackingDirect:entries.some(e=>e.dataset.headerHref==='/booking'),reachable:overflow.every(e=>[...entries,...moved].some(candidate=>candidate.dataset.headerHref===e.dataset.headerHref&&candidate.querySelector('a[href]'))),expected:overflow.length,direct:entries.length,moved:moved.length,navOverflow:nav.scrollWidth-nav.clientWidth,overflow:document.documentElement.scrollWidth-innerWidth};
    })()`);
    measurements.push({ context, stability, geometry });
    check(stability.settled && stability.passes <= 8 && stability.fonts === "loaded", `${context} measurement did not settle finitely after fonts`, stability);
    check(geometry.expected === 7 && geometry.direct + geometry.moved === 7 && geometry.moreCount === geometry.moved && geometry.reachable, `${context} production destinations are missing or unreachable`, geometry);
    check(geometry.controls.every(item => item.sizerDelta <= 1), `${context} hidden sizing differs from rendered text metrics`, geometry);
    check(geometry.trackingDirect, `${context} booking tracking is not directly visible`, geometry);
    check(geometry.navGap >= rootFont * .75 - .1 && geometry.separations.every(item => item.gap >= rootFont * .75 - .1 && item.textGap >= rootFont * 1.5 - .1), `${context} adjacent navigation controls are crowded`, geometry);
    check(geometry.controls.every(item => item.fontSize >= rootFont * .95 - .1 && item.height >= 44) && geometry.brandFontSize >= rootFont * .98 - .1, `${context} navigation or brand was shrunk to fit`, geometry);
    check(geometry.brand.text === geometry.brand.expected && geometry.brand.lang === direction.locale && geometry.brand.childElements === 0, `${context} header brand does not preserve the dynamic localized owner text as plain content`, geometry.brand);
    check(geometry.brand.rows === 1 && geometry.brand.whiteSpace === "nowrap" && !geometry.brand.clipped && geometry.brand.textContained && geometry.brand.contained && geometry.brand.separated, `${context} single-line header brand wraps, clips, escapes, or intersects actions`, geometry.brand);
    check(geometry.sections.every((item,index) => item.left >= -1 && item.right <= width + 1 && (!index || item.left - geometry.sections[index-1].right >= rootFont * .5 - .1)), `${context} header sections intersect or lose their breathing room`, geometry);
    check(geometry.actionGaps.every(gap => gap >= rootFont * .5 - .1), `${context} adjacent actions are crowded`, geometry);
    check(geometry.controlsContained && geometry.navOverflow <= 1 && geometry.overflow <= 1, `${context} header controls escape their section or overflow`, geometry);

    const dropdowns = await page.evaluate(`[...document.querySelectorAll('.desktop-nav .nav-dropdown')].filter(e=>e.getClientRects().length).length`);
    for (let index = 0; index < dropdowns; index += 1) {
      await page.evaluate(`(()=>{const e=[...document.querySelectorAll('.desktop-nav .nav-dropdown')].filter(e=>e.getClientRects().length)[${index}];window.__testedDropdown=e;e.querySelector('summary').focus()})()`);
      const key = async (name, code) => {
        await page.rpc("Input.dispatchKeyEvent", { type: "keyDown", key: name, code: name, windowsVirtualKeyCode: code, ...(name === "Enter" ? { text: "\r", unmodifiedText: "\r" } : {}) });
        await page.rpc("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: name, windowsVirtualKeyCode: code });
      };
      await key("Enter", 13);
      const panel = await page.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const e=window.__testedDropdown,p=e.querySelector('.dropdown-panel'),r=p.getBoundingClientRect();resolve({open:e.open,left:r.left,right:r.right,top:r.top,bottom:r.bottom,links:[...p.querySelectorAll('a[href]')].filter(a=>a.getClientRects().length).length})})))`);
      check(panel.open && panel.links > 0 && panel.left >= 15 && panel.right <= width - 15 && panel.top >= 44 && panel.bottom <= 745, `${context} dropdown ${index} is not reachable within viewport`, panel);
      const preserved = await page.evaluate(`(async()=>{window.dispatchEvent(new Event('site-header:measure'));for(let frame=0;frame<6;frame++)await new Promise(requestAnimationFrame);return window.__testedDropdown.open})()`);
      check(preserved, `${context} remeasurement closed dropdown ${index}`);
      await key("Tab", 9);
      const tabState = await page.evaluate(`({inside:window.__testedDropdown.querySelector('.dropdown-panel').contains(document.activeElement)&&document.activeElement.matches('a[href]'),active:document.activeElement?.outerHTML,open:window.__testedDropdown.open})`);
      check(tabState.inside, `${context} dropdown ${index} cannot be reached with Tab`, tabState);
      await key("Escape", 27);
      check(await page.evaluate(`!window.__testedDropdown.open&&document.activeElement===window.__testedDropdown.querySelector('summary')`), `${context} dropdown ${index} Escape did not restore trigger focus`);
    }
    if (direction.locale === "ar" && [1440, 2560].includes(width)) {
      await saveScreenshot(page, `header-ar-${width}-${rootFont}-${preference}.png`);
    }
  }
}

async function testGalleryDialog(page, context) {
  await page.evaluate(`document.querySelector(".gallery-label")?.click()`);
  const opened = await waitForExpression(page, `document.querySelector("[data-gallery-dialog]")?.open === true`);
  check(opened, `${context} gallery label did not open the dialog`);
  const dialog = await page.evaluate(`(() => {const e=document.querySelector("[data-gallery-dialog]");const s=e&&getComputedStyle(e);return {open:Boolean(e?.open),background:s?.backgroundColor,color:s?.color}})()`);
  check(dialog.open === true, `${context} gallery dialog state is not open`, dialog);
  await page.evaluate(`document.querySelector("[data-gallery-dialog]")?.close()`);
  const restored = await waitForExpression(page, `document.activeElement === document.querySelector("[data-gallery-main]")`);
  check(restored, `${context} gallery dialog close did not restore focus`);
}

async function testButtonCycles(page, baseUrl) {
  const sequence = ["light", "dark", "system", "light", "dark", "system"];
  for (const direction of directions) {
    for (const interaction of ["click", "keyboard"]) {
      const selector = interaction === "click" ? ".site-header .theme-selector" : ".admin-theme-toolbar .theme-selector";
      const context = `${direction.locale} ${interaction} theme cycle`;
      await configureViewport(page, 768, "dark");
      await setStoredPreference(page, "system");
      await page.navigate(`${baseUrl}/fixture.html?locale=${direction.locale}&count=1&case=cycle-${interaction}-${Date.now()}`);
      if (interaction === "keyboard") {
        await pressKey(page, "Tab");
        const focusState = await page.evaluate(`(()=>{const button=document.querySelector(${JSON.stringify(selector)});button.focus();const style=getComputedStyle(button);return {active:document.activeElement===button,focusVisible:button.matches(":focus-visible"),outlineStyle:style.outlineStyle,outlineWidth:style.outlineWidth};})()`);
        check(focusState.active && focusState.focusVisible && focusState.outlineStyle !== "none" && focusState.outlineWidth !== "0px", `${context} button does not expose a visible keyboard focus state`, focusState);
      }
      for (const [index, expectedPreference] of sequence.entries()) {
        if (interaction === "click") await clickElement(page, selector);
        else await pressKey(page, index % 2 === 0 ? "Enter" : "Space");
        const expectedTheme = expectedPreference === "light" ? "light" : "dark";
        const settled = await waitForExpression(page, `document.documentElement.dataset.theme===${JSON.stringify(expectedTheme)}&&[...document.querySelectorAll(".theme-selector-icon")].every(icon=>icon.dataset.themeIcon===${JSON.stringify(expectedPreference)})`);
        const state = await page.evaluate(`({theme:document.documentElement.dataset.theme,stored:localStorage.getItem("twa-theme"),buttons:[...document.querySelectorAll("button.theme-selector")].map(button=>({preference:button.querySelector(".theme-selector-icon")?.dataset.themeIcon,ariaLabel:button.getAttribute("aria-label"),expected:window.__themeLabels.label+": "+window.__themeLabels[button.querySelector(".theme-selector-icon")?.dataset.themeIcon]}))})`);
        check(settled && state.theme === expectedTheme && state.stored === expectedPreference && state.buttons.length === 2 && state.buttons.every((button) => button.preference === expectedPreference && button.ariaLabel === button.expected), `${context} step ${index + 1} did not cycle to ${expectedPreference} and synchronize both controls`, state);
        if (interaction === "click" && index === 1) {
          const reloadedUrl = await page.evaluate("location.href");
          await page.navigate(reloadedUrl);
          const reloaded = await snapshot(page);
          check(reloaded.theme === "dark" && reloaded.preference === "dark" && reloaded.storageValue === "dark", `${context} dark preference did not survive reload`, reloaded);
        }
      }
    }
  }
}

async function testSystemAndManualOverride(page, baseUrl) {
  await configureViewport(page, 360, "dark");
  await setStoredPreference(page, "system");
  await page.navigate(`${baseUrl}/fixture.html?locale=ar&count=1&case=system-dark-${Date.now()}`);
  let state = await snapshot(page);
  const systemControls = await themeControlsSnapshot(page);
  check(state.theme === "dark" && state.preference === "system", "system preference did not follow dark OS", { theme: state.theme, preference: state.preference });
  check(systemControls.length === 2 && systemControls.every((control) => control.surface !== "unknown" && control.preference === "system" && control.iconMode === "system"), "system preference displayed the resolved OS icon instead of the laptop icon", systemControls);
  check(systemControls.every((control) => control.text === "" && control.title === null && control.optionCount === 0 && control.selectCount === 0 && control.accessibleName === control.expectedAccessibleName), "system site/admin controls expose visible wording, options, a tooltip, or an incomplete accessible name", systemControls);
  await saveElementScreenshot(page, ".site-header .theme-selector", "theme-site-system-os-dark.png");
  await page.rpc("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "prefers-color-scheme", value: "light" }] });
  check(await waitForExpression(page, `document.documentElement.dataset.theme === "light"`), "system preference did not follow a live OS change to light");
  await clickElement(page, ".site-header .theme-selector");
  await clickElement(page, ".site-header .theme-selector");
  const manual = await snapshot(page);
  check(manual.theme === "dark" && manual.preference === "dark", "two real presses did not cycle system through light to manual dark", manual);
  await page.rpc("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "prefers-color-scheme", value: "dark" }] });
  check((await snapshot(page)).theme === "dark", "manual dark preference changed when OS changed", await snapshot(page));
}

async function testBlockedStorage(page, baseUrl) {
  await configureViewport(page, 360, "light");
  await setStoredPreference(page, null);
  await page.navigate(`${baseUrl}/fixture.html?locale=en&count=1&case=blocked-${Date.now()}`);
  await page.evaluate(`window.__originalStorageSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new Error("blocked by gate")}`);
  try {
    await clickElement(page, ".site-header .theme-selector");
    await waitForExpression(page, `document.querySelector(".site-header .theme-selector-icon")?.dataset.themeIcon === "light"`);
    await clickElement(page, ".site-header .theme-selector");
    await waitForExpression(page, `document.querySelector(".site-header .theme-selector-icon")?.dataset.themeIcon === "dark"`);
    const result = await snapshot(page);
    check(result.theme === "dark" && result.preference === "dark", "blocked storage prevented real button presses from reaching manual dark", result);
  } finally {
    await page.evaluate(`Storage.prototype.setItem=window.__originalStorageSetItem;delete window.__originalStorageSetItem`);
  }
}

async function testCrossTab(page, baseUrl, port) {
  const step = async (label, action) => { try { return await action(); } catch (error) { throw new Error(`${label}: ${error instanceof Error ? error.message : String(error)}`); } };
  await configureViewport(page, 360, "light");
  await setStoredPreference(page, "light");
  await page.navigate(`${baseUrl}/fixture.html?locale=ar&count=1&case=cross-tab-a-${Date.now()}`);
  const popupUrl = `${baseUrl}/fixture.html?locale=en&count=1&case=cross-tab-b-${Date.now()}`;
  const newTargetResponse = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(popupUrl)}`, { method: "PUT" });
  if (!newTargetResponse.ok) throw new Error(`Chrome target creation failed with HTTP ${newTargetResponse.status}`);
  const createdTarget = await newTargetResponse.json();
  let secondTarget = createdTarget;

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const targets = await listTargets(port);
    secondTarget = targets.find((target) => target.type === "page" && target.id !== page.target.id && target.url.includes("cross-tab-b-"));
    if (secondTarget) break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!secondTarget) throw new Error("Cross-tab page target was not created");
  const second = await step("attach second tab", () => connectTarget(secondTarget));
  await step("navigate second tab", () => second.navigate(popupUrl));
  await step("press dark in first tab", () => clickElement(page, ".site-header .theme-selector"));
  const firstSet = await step("read dark first tab storage", () => page.evaluate(`localStorage.getItem("twa-theme")`));
  check(firstSet === "dark", "cross-tab source press did not write dark preference", firstSet);
  const secondDark = await step("wait for dark storage event", () => waitForExpression(second, `document.documentElement.dataset.theme === "dark" && document.querySelector(".theme-selector-icon")?.dataset.themeIcon === "dark"`));
  const secondDarkState = await step("read dark second tab state", () => second.evaluate(`({theme:document.documentElement.dataset.theme,preference:document.querySelector(".theme-selector-icon")?.dataset.themeIcon})`));
  check(secondDark, "cross-tab dark preference did not synchronize", secondDarkState);
  await step("press system in second tab", () => clickElement(second, ".site-header .theme-selector"));
  await step("wait for system in second tab", () => waitForExpression(second, `document.querySelector(".theme-selector-icon")?.dataset.themeIcon === "system"`));
  await step("press light in second tab", () => clickElement(second, ".site-header .theme-selector"));
  const secondSet = await step("read light second tab storage", () => second.evaluate(`localStorage.getItem("twa-theme")`));
  check(secondSet === "light", "cross-tab target presses did not cycle dark through system to light", secondSet);
  const firstLight = await step("wait for light storage event", () => waitForExpression(page, `document.documentElement.dataset.theme === "light" && document.querySelector(".theme-selector-icon")?.dataset.themeIcon === "light"`));
  const firstLightState = await step("read light first tab state", () => page.evaluate(`({theme:document.documentElement.dataset.theme,preference:document.querySelector(".theme-selector-icon")?.dataset.themeIcon})`));
  check(firstLight, "cross-tab light preference did not synchronize back", firstLightState);
  try { await second.rpc("Page.close"); } catch {}
  await second.close();
}

async function testPrint(page, baseUrl, compiledCssLength) {
  await configureViewport(page, 1440, "dark");
  await setStoredPreference(page, "dark");
  await page.navigate(`${baseUrl}/fixture.html?locale=en&count=3&case=print-${Date.now()}`);
  const screen = await page.evaluate(`({theme:document.documentElement.dataset.theme,background:getComputedStyle(document.body).backgroundColor,selector:getComputedStyle(document.querySelector(".theme-selector")).display,screen:matchMedia("screen").matches,print:matchMedia("print").matches,themeBg:getComputedStyle(document.documentElement).getPropertyValue("--theme-bg").trim(),colorWarm:getComputedStyle(document.documentElement).getPropertyValue("--color-warm").trim()})`);
  await page.rpc("Emulation.setEmulatedMedia", { media: "print", features: [] });
  const print = await page.evaluate(`new Promise((resolve)=>{let done=false;let frames=0;const started=performance.now();const finish=(state)=>{if(done)return;done=true;resolve(state)};const read=()=>{void document.documentElement.offsetHeight;void document.body.getBoundingClientRect().height;const root=getComputedStyle(document.documentElement);const body=getComputedStyle(document.body);const state={theme:document.documentElement.dataset.theme,background:body.backgroundColor,color:body.color,selector:getComputedStyle(document.querySelector(".theme-selector")).display,toolbar:getComputedStyle(document.querySelector(".admin-theme-toolbar")).display,screen:matchMedia("screen").matches,print:matchMedia("print").matches,themeBg:root.getPropertyValue("--theme-bg").trim(),themeText:root.getPropertyValue("--theme-text").trim(),colorWarm:root.getPropertyValue("--color-warm").trim(),colorInk:root.getPropertyValue("--color-ink").trim(),bodyClass:document.body.className,bodyStyle:document.body.getAttribute("style"),bodyAttributes:[...document.body.attributes].map((attribute)=>[attribute.name,attribute.value]),inlineStyleLength:document.querySelector("head style")?.textContent.length??0,frames,elapsedMs:Math.round(performance.now()-started)};const expected=state.print===true&&state.screen===false&&state.background==="rgb(247, 244, 238)"&&state.color==="rgb(31, 41, 51)"&&state.themeBg==="#f7f4ee"&&state.themeText==="#1f2933"&&state.colorWarm==="#f7f4ee"&&state.colorInk==="#1f2933"&&state.selector==="none"&&state.toolbar==="none";if(expected||frames>=60||performance.now()-started>=3000)finish({...state,settled:expected,timedOut:!expected&&performance.now()-started>=3000});else{frames+=1;requestAnimationFrame(read)}};const timer=setTimeout(()=>{read()},3500);read();})`);
  const stylesheetEvidence = await page.evaluate(`[...document.styleSheets].map((sheet)=>({href:sheet.href,media:sheet.media.mediaText,disabled:sheet.disabled,ownerTag:sheet.ownerNode?.tagName??null,ruleCount:sheet.cssRules?.length??null}))`);
  const matchedEvidence = await bodyStyleEvidence(page);
  check(screen.theme === "dark", "print test did not start in dark screen mode", screen);
  check(print.settled === true && print.inlineStyleLength === compiledCssLength && print.print === true && print.screen === false && print.background === "rgb(247, 244, 238)" && print.color === "rgb(31, 41, 51)" && print.themeBg === "#f7f4ee" && print.themeText === "#1f2933" && print.colorWarm === "#f7f4ee" && print.colorInk === "#1f2933" && print.selector === "none" && print.toolbar === "none", "print emulation did not retain the concrete light palette or hide theme-only controls", { screen, print, compiledCssLength, stylesheetEvidence, matchedEvidence });
  await page.rpc("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "prefers-color-scheme", value: "dark" }] });
}

async function waitForOwnedChromeExit(child, timeout = 2500) {
  if (!child || child.exitCode !== null) return true;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (exited) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.off("exit", onExit);
      resolve(exited);
    };
    const onExit = () => finish(true);
    const timer = setTimeout(() => finish(child.exitCode !== null), timeout);
    child.once("exit", onExit);
  });
}

async function cleanup() {
  for (const client of [...resources.clients].reverse()) await client.close().catch(() => {});
  resources.clients.length = 0;
  let chromeStopped = true;
  if (resources.chrome && resources.chrome.exitCode === null) {
    const ownedChrome = resources.chrome;
    ownedChrome.kill();
    chromeStopped = await waitForOwnedChromeExit(ownedChrome);
    if (!chromeStopped) failures.push({ message: `Owned Chrome process ${ownedChrome.pid ?? "unknown"} did not exit after kill; temporary profile retained.` });
  }
  if (resources.server) {
    await new Promise((resolve) => resources.server.close(() => resolve()));
    resources.server = undefined;
  }
  if (resources.directory) {
    const directory = path.resolve(resources.directory);
    const tempRoot = path.resolve(tmpdir());
    if (!chromeStopped) {
      failures.push({ message: `Temporary directory retained because owned Chrome may still be alive: ${directory}` });
    } else if (directory === tempRoot || !directory.startsWith(`${tempRoot}${path.sep}`)) {
      failures.push({ message: `Refused to remove unexpected temporary directory: ${directory}` });
    } else {
      await rm(directory, { recursive: true, force: true }).catch((error) => failures.push({ message: `Temporary directory cleanup failed: ${error.message}` }));
    }
    resources.directory = undefined;
  }
}

async function run() {
  const startedAt = new Date().toISOString();
  let css;
  let bootstrap;
  let modules;
  let baseUrl;
  let mainPage;
  let port;
  let phase = "setup";
  try {
    for (const relativePath of [
      "app/globals.css",
      "lib/theme/preference.ts",
      "lib/theme/store.ts",
      "components/theme/ThemeController.tsx",
      "components/theme/ThemeSelector.tsx",
      "components/site/HeaderNavigation.tsx",
      "components/site/Interactive.tsx",
      "components/admin/ui/shell.tsx",
    ]) {
      if (!existsSync(path.join(sourceRoot, relativePath))) throw new Error(`Missing ${relativePath} under ${sourceRoot}`);
    }
    const chromePath = chromeExecutable();
    if (!chromePath) throw new Error("Chrome executable not found; set CHROME_PATH to run the dark-mode gate");
    if (typeof WebSocket !== "function") throw new Error("Node WebSocket API unavailable; dark-mode gate requires Node 22+");
    css = await compiledCss();
    const preferenceSource = readSource("lib/theme/preference.ts");
    const bootstrapMarker = "export const THEME_BOOTSTRAP_SCRIPT = `";
    const bootstrapStart = preferenceSource.indexOf(bootstrapMarker);
    const bootstrapEnd = bootstrapStart === -1 ? -1 : preferenceSource.indexOf("`;", bootstrapStart + bootstrapMarker.length);
    bootstrap = bootstrapStart === -1 || bootstrapEnd === -1 ? undefined : preferenceSource.slice(bootstrapStart + bootstrapMarker.length, bootstrapEnd);
    if (!bootstrap) throw new Error("Could not extract THEME_BOOTSTRAP_SCRIPT from lib/theme/preference.ts");
    modules = browserModules();
    const messages = await fixtureMessages();
    const html = fixtureHtml(css, bootstrap, modules, messages);
    resources.directory = await mkdtemp(path.join(tmpdir(), "twa-dark-mode-"));
    const server = createServer((request, response) => {
      if (request.url?.startsWith("/fixture.html")) {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        response.end(html);
      } else if (request.url === "/brand/icon-trimmed.png") {
        response.writeHead(200, { "content-type": "image/png" });
        response.end(readFileSync(path.join(sourceRoot, "public/brand/icon-trimmed.png")));
      } else {
        response.writeHead(404);
        response.end("not found");
      }
    });
    resources.server = server;
    await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
    const address = server.address();
    port = typeof address === "object" && address ? address.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
    await waitForHttp(`${baseUrl}/fixture.html`);
    const debugPort = await freePort();
    const profile = path.join(resources.directory, "chrome-profile");
    resources.chrome = spawn(chromePath, ["--headless=new", "--disable-gpu", "--disable-dev-shm-usage", "--no-first-run", "--no-default-browser-check", "--disable-background-networking", "--remote-debugging-address=127.0.0.1", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore", windowsHide: true });
    await waitForHttp(`http://127.0.0.1:${debugPort}/json/version`);
    const targets = await listTargets(debugPort);
    const target = targets.find((item) => item.type === "page");
    if (!target?.webSocketDebuggerUrl) throw new Error("Chrome did not create a page target");
    mainPage = await connectTarget(target);
    await mainPage.navigate(`${baseUrl}/fixture.html?locale=ar&count=1&case=initial-${Date.now()}`);

    if (!args.includes("--header-only")) {
    phase = "viewport-and-contrast";
    for (const width of widths) {
      for (const direction of directions) {
        for (const preference of ["light", "dark"]) {
          const count = preference === "dark" ? 3 : 1;
          const result = await navigateCase(mainPage, baseUrl, width, direction, preference, "light", count);
          if (width === 360 && direction.locale === "ar" && preference === "light") {
            await testGalleryDialog(mainPage, result.context);
            await saveScreenshot(mainPage, "mobile-ar-light.png");
            await saveElementScreenshot(mainPage, ".site-header .theme-selector", "theme-site-light.png");
          }
          if (width === 360 && direction.locale === "ar" && preference === "dark") {
            await testGalleryDialog(mainPage, result.context);
            await saveScreenshot(mainPage, "mobile-ar-dark.png");
            await saveElementScreenshot(mainPage, ".site-header .theme-selector", "theme-site-dark.png");
          }
          if (width === 360 && direction.locale === "en") {
            await saveScreenshot(mainPage, `mobile-en-${preference}.png`);
          }
          if (width === 1440 && direction.locale === "en" && preference === "dark") {
            await testGalleryDialog(mainPage, result.context);
            await saveScreenshot(mainPage, "desktop-en-dark.png");
          }
          await mainPage.evaluate(`(() => {const admin=document.querySelector("[data-admin-root]");if(admin)admin.style.display="none";if(document.activeElement instanceof HTMLElement)document.activeElement.blur();document.querySelector(".footer-bottom")?.scrollIntoView({block:"end"});})()`);
          await saveElementScreenshot(mainPage, ".footer-bottom", `footer-${direction.locale}-${width}-${preference}.png`);
        }
      }
    }
    phase = "button-cycle-sync";
    await testButtonCycles(mainPage, baseUrl);
    phase = "system-and-manual-override";
    await testSystemAndManualOverride(mainPage, baseUrl);
    phase = "blocked-storage";
    await testBlockedStorage(mainPage, baseUrl);
    phase = "cross-tab";
    await testCrossTab(mainPage, baseUrl, debugPort);
    phase = "print-emulation";
    await testPrint(mainPage, baseUrl, css.length);
    }
    phase = "desktop-header-spacing";
    await testDesktopHeaders(mainPage, baseUrl);
    check(browserErrors.length === 0, "Browser exceptions observed", browserErrors);
  } catch (error) {
    failures.push({ message: `${phase}: ${error instanceof Error ? error.message : String(error)}` });
  } finally {
    await cleanup();
  }
  const result = {
    startedAt,
    finishedAt: new Date().toISOString(),
    sourceRoot,
    artifactRoot,
    assertions,
    pass: failures.length === 0,
    failures,
    browserErrors,
    cases: measurements.length,
    screenshots,
    fixture: {
      realBrowser: true,
      browser: "Chromium headless via native CDP",
      css: { source: "app/globals.css", compiler: "PostCSS + @tailwindcss/postcss", bytes: css.length, sha256: createHash("sha256").update(css).digest("hex") },
      realComponents: ["components/theme/ThemeController.tsx", "components/theme/ThemeSelector.tsx", "components/site/HeaderNavigation.tsx", "components/site/Interactive.tsx", "components/site/DeveloperCredit.tsx", "components/admin/ui/shell.tsx"],
      siteHeaderLimit: "Server SiteHeader was source-composed with its real client navigation/menu/theme components because its server import requires Next request/database context; production-length seed navigation, tracking fallback, real logo, and translated actions are used. No live route, auth, database, mail, or external request was used.",
      developerCreditLimit: "The real DeveloperCredit component is rendered in the production footer-bottom structure with translated policy/footer labels. SiteFooter itself remains covered by the injected-catalog SSR test because its server imports require the public catalog and settings graph.",
      fontLimit: "External Google fonts are not requested by this offline fixture: the production CSS stacks use installed fallbacks. Font readiness, root-font changes, and sizing/rendered metric parity are checked; hosted IBM Plex Sans Arabic/Inter/Playfair loading remains a separate acceptance check.",
    },
    measurements,
  };
  await mkdir(artifactRoot, { recursive: true });
  await writeFile(path.join(artifactRoot, "results.json"), JSON.stringify(result, null, 2), "utf8");
  return result;
}

run().then((result) => {
  if (result.pass) {
    process.stdout.write(`PASS dark-mode cases=${result.cases} assertions=${result.assertions} screenshots=${result.screenshots.length} artifacts=${artifactRoot}\n`);
    return;
  }
  process.stderr.write(`FAIL dark-mode assertions=${result.assertions} failures=${result.failures.length} results=${path.join(artifactRoot, "results.json")}\n`);
  for (const failure of result.failures.slice(0, 40)) process.stderr.write(`- ${failure.message}\n`);
  process.exitCode = 1;
}).catch((error) => {
  process.stderr.write(`FAIL dark-mode verifier crashed: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  process.exitCode = 1;
});
