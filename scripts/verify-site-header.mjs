import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseUrl = new URL(process.env.SITE_HEADER_BASE_URL || "http://localhost:3000");
const widths = [360, 768, 899, 900, 1024, 1200, 1280, 1366, 1440, 1536, 1920];
const fontRuns = [
  { key: "default", size: 16 },
  { key: "20px", size: 20 },
];
const reviewDir = join(process.env.TEMP || tmpdir(), "twa-header-review");
let assertions = 0;

function check(condition, message) {
  assertions += 1;
  if (!condition) throw new Error(message);
}

function decodeHtml(value) {
  return value.replaceAll("&amp;", "&").replaceAll("&quot;", "\"").replaceAll("&#x27;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
}

async function fetchHtml(path) {
  const response = await fetch(new URL(path, baseUrl), { headers: { "user-agent": "site-header-verifier" }, redirect: "follow" });
  check(response.ok, `${path} returned HTTP ${response.status}`);
  return response.text();
}

async function discoverTrip() {
  const html = await fetchHtml("/trips");
  const path = [...html.matchAll(/<a\b[^>]*\bhref=(?:"([^"]*)"|'([^']*)')[^>]*>/gi)]
    .map(match => decodeHtml(match[1] ?? match[2] ?? ""))
    .map(href => {
      try { return new URL(href, baseUrl); } catch { return null; }
    })
    .find(url => url?.origin === baseUrl.origin && /^\/trips\/[^/]+\/?$/.test(url.pathname))?.pathname;
  check(Boolean(path), "No public trip detail link was found on /trips");
  return path;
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
      if (response.ok) return;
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

const inspectHeaderExpression = `(() => {
  const visible=element=>{if(!element)return false;const style=getComputedStyle(element),rect=element.getBoundingClientRect();return style.display!=='none'&&style.visibility!=='hidden'&&style.opacity!=='0'&&rect.width>0&&rect.height>0&&element.getClientRects().length>0;};
  const normalize=value=>{const path=new URL(value,location.origin).pathname.replace(/^\\/(?:ar|en)(?=\\/|$)/,'')||'/';return path==='/'?path:path.replace(/\\/+$/,'');};
  const rectOf=(element,label)=>{const rect=element.getBoundingClientRect();return {element,label,left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height,center:(rect.top+rect.bottom)/2};};
  const inlineContentWidth=(container,controls)=>{if(!container)return 0;const shown=controls.filter(visible);const parsedGap=parseFloat(getComputedStyle(container).columnGap);const gap=Number.isFinite(parsedGap)?parsedGap:0;return shown.reduce((width,control)=>width+Math.max(control.scrollWidth,control.getBoundingClientRect().width),Math.max(0,shown.length-1)*gap);};
  const container=document.querySelector('.nav-wrap');
  const header=document.querySelector('.site-header');
  const logo=document.querySelector('.nav-wrap > .logo');
  const desktop=document.querySelector('.desktop-nav[data-booking-navigation="desktop"]');
  const actions=document.querySelector('.nav-wrap > .nav-actions');
  const mobile=document.querySelector('.mobile-menu-wrap');
  const language=document.querySelector('.nav-wrap > .nav-actions > .language-switcher');
  const book=document.querySelector('.nav-wrap > .nav-actions > .header-cta');
  const toggle=document.querySelector('.nav-wrap > .nav-actions > .mobile-menu-wrap > .menu-toggle');
  const direct=[...document.querySelectorAll('.desktop-nav > [data-header-nav-index]')].filter(visible);
  const allOverflow=[...document.querySelectorAll('[data-header-more-index]')];
  const moved=allOverflow.filter(entry=>!entry.hidden);
  const moreShell=document.querySelector('.header-more-shell');
  const moreTrigger=moreShell?.querySelector(':scope > .header-more-dropdown > .nav-trigger');
  const expected=[...new Set(allOverflow.map(entry=>normalize(entry.dataset.headerHref)))];
  const reachable=[];
  for(const entry of [...direct,...moved])for(const link of entry.querySelectorAll('a[href]'))reachable.push(normalize(link.href));
  const missing=expected.filter(href=>!reachable.includes(href));
  const targets=[];
  if(visible(logo))targets.push(rectOf(logo,'logo'));
  direct.forEach((item,index)=>targets.push(rectOf(item,'nav-'+index)));
  if(visible(moreTrigger))targets.push(rectOf(moreTrigger,'more'));
  if(visible(language))targets.push(rectOf(language,'language'));
  if(visible(book))targets.push(rectOf(book,'book'));
  if(visible(toggle))targets.push(rectOf(toggle,'menu'));
  const bounds=container?.getBoundingClientRect();
  const outsideViewport=targets.filter(target=>target.left<-1||target.right>innerWidth+1||target.top<-1||target.bottom>innerHeight+1).map(target=>target.label);
  const outsideContainer=bounds?targets.filter(target=>target.left<bounds.left-1||target.right>bounds.right+1||target.top<bounds.top-1||target.bottom>bounds.bottom+1).map(target=>target.label):['container'];
  const collisions=[];
  for(let first=0;first<targets.length;first+=1){for(let second=first+1;second<targets.length;second+=1){const a=targets[first],b=targets[second];if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>.5&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.5)collisions.push(a.label+'x'+b.label);}}
  const clipped=[];
  if(visible(desktop)&&desktop.scrollWidth>desktop.clientWidth+1)clipped.push('navigation');
  for(const target of targets)if(target.element.scrollWidth>target.element.clientWidth+1)clipped.push(target.label);
  const rowTargets=targets.filter(target=>target.label!=='menu');
  const centers=rowTargets.map(target=>target.center);
  const centerDelta=centers.length?Math.max(...centers)-Math.min(...centers):0;
  const active=[...document.querySelectorAll('.site-header a[aria-current="page"]')].map(link=>normalize(link.href));
  const containerWidth=container?.getBoundingClientRect().width||0;
  const logoWidth=Math.max(logo?.scrollWidth||0,logo?.getBoundingClientRect().width||0);
  const navigationControls=[...direct,...(visible(moreTrigger)?[moreTrigger]:[])];
  const navigationWidth=inlineContentWidth(desktop,navigationControls);
  const actionsWidth=inlineContentWidth(actions,[language,book].filter(Boolean));
  return {
    lang:document.documentElement.lang,dir:document.documentElement.dir,rootFont:parseFloat(getComputedStyle(document.documentElement).fontSize),
    tier:Number(header?.dataset.navigationTier),moreCount:Number(header?.dataset.navigationMoreCount),measured:header?.dataset.navigationMeasured,measuredFit:header?.dataset.navigationFit,viewportWidth:innerWidth,
    overflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-document.documentElement.clientWidth,
    desktopVisible:visible(desktop),mobileVisible:visible(mobile),logoVisible:visible(logo),
    desktopItems:expected.length,directCount:direct.length,movedCount:moved.length,moreVisible:visible(moreTrigger),navOverflow:desktop?desktop.scrollWidth-desktop.clientWidth:0,centerDelta,
    languageVisible:visible(language),languageHeight:language?.getBoundingClientRect().height||0,
    bookVisible:visible(book),bookHeight:book?.getBoundingClientRect().height||0,
    menuVisible:visible(toggle),menuHeight:toggle?.getBoundingClientRect().height||0,
    headerHeight:container?.getBoundingClientRect().height||0,
    collisions,outsideViewport,outsideContainer,clipped,active,missing,
    measurements:{containerWidth,logoWidth,navigationWidth,actionsWidth,available:Math.max(0,containerWidth-logoWidth-actionsWidth)}
  };
})()`;

function measurementText(state) {
  const value = state.measurements;
  return `container=${value.containerWidth.toFixed(1)} logo=${value.logoWidth.toFixed(1)} nav=${value.navigationWidth.toFixed(1)} actions=${value.actionsWidth.toFixed(1)} available=${value.available.toFixed(1)} tier=${state.tier} more=${state.moreCount}`;
}

function assertHeaderLayout(state, context, expectedActive, width) {
  check(state.measured === "true", `${context} header measurement did not complete`);
  check(state.lang && state.dir, `${context} locale or direction is missing`);
  check(state.overflow <= 1, `${context} page overflows horizontally by ${state.overflow}px`);
  check(state.logoVisible, `${context} logo is not visible`);
  check(state.languageVisible && state.languageHeight >= 44, `${context} language switcher is missing or shorter than 44px`);
  check(state.active.includes(expectedActive), `${context} has no matching aria-current link (${state.active.join(", ")})`);
  check(state.collisions.length === 0, `${context} header items intersect: ${state.collisions.join(", ")}; ${measurementText(state)}`);
  check(state.outsideViewport.length === 0, `${context} header items leave the viewport: ${state.outsideViewport.join(", ")}`);
  check(state.outsideContainer.length === 0, `${context} header items leave the container: ${state.outsideContainer.join(", ")}`);
  check(state.clipped.length === 0, `${context} header content is clipped: ${state.clipped.join(", ")}`);
  check(Number.isInteger(state.tier) && state.tier >= 0 && state.tier <= 3, `${context} has invalid tier ${state.tier}`);

  if (width < 900) {
    check(!state.desktopVisible && state.directCount === 0, `${context} desktop navigation must be hidden below 900px`);
    check(state.mobileVisible && state.menuVisible && state.menuHeight >= 44, `${context} mobile menu toggle must be visible below 900px`);
    check(!state.bookVisible, `${context} desktop booking button must be hidden below 900px`);
    check(state.headerHeight >= 68 && state.headerHeight <= 78, `${context} mobile header height is ${state.headerHeight}px`);
    return;
  }

  check(state.desktopVisible && !state.mobileVisible && !state.menuVisible, `${context} desktop/mobile visibility is wrong at 900px or above`);
  check(state.desktopItems > 0 && state.directCount + state.movedCount === state.desktopItems, `${context} destinations are missing from direct/More navigation`);
  check(state.moreCount === state.movedCount && state.moreVisible === (state.moreCount > 0), `${context} More count/visibility mismatch (${state.moreCount}/${state.movedCount}/${state.moreVisible})`);
  check(state.missing.length === 0, `${context} destinations are unreachable: ${state.missing.join(", ")}`);
  check(state.navOverflow <= 1, `${context} desktop navigation overflows by ${state.navOverflow}px`);
  check(state.bookVisible && state.bookHeight >= 44 && Math.abs(state.bookHeight - state.languageHeight) <= 2, `${context} language/book controls are missing or mismatched (${state.languageHeight}/${state.bookHeight})`);
  check(state.centerDelta <= 6, `${context} header controls are not in one row (centre delta ${state.centerDelta}px)`);
  check(state.headerHeight >= 76 && state.headerHeight <= 82, `${context} one-row header height is ${state.headerHeight}px`);
}

async function verifyBrowser(routes) {
  const chromePath = chromeExecutable();
  check(Boolean(chromePath), "Chrome executable not found; header browser checks cannot run");
  check(typeof WebSocket === "function", "Node WebSocket API unavailable; header browser checks cannot run");

  await rm(reviewDir, { recursive: true, force: true }).catch(() => {});
  await mkdir(reviewDir, { recursive: true });
  const debugPort = await freePort();
  const profile = await mkdtemp(join(tmpdir(), "twa-site-header-"));
  const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore", windowsHide: true });
  let socket;
  let sequence = 0;
  let context = "";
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
      if (context && message.method === "Runtime.exceptionThrown") browserErrors.push(`${context}: ${message.params.exceptionDetails?.text || "browser exception"}`);
      if (context && message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
        const text = message.params.args.map(value => value.value ?? value.description ?? value.type).join(" ");
        browserErrors.push(`${context}: console.error ${text}`);
      }
      if (context && message.method === "Log.entryAdded" && message.params.entry?.level === "error") browserErrors.push(`${context}: ${message.params.entry.text}`);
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
      await rpc("Input.dispatchKeyEvent", { type: "keyDown", key: value, code: value, windowsVirtualKeyCode: value === "Escape" ? 27 : 0 });
      await rpc("Input.dispatchKeyEvent", { type: "keyUp", key: value, code: value, windowsVirtualKeyCode: value === "Escape" ? 27 : 0 });
    };
    const settleMeasurement = async () => {
      await wait("document.querySelector('.site-header')?.dataset.navigationMeasured === 'true'");
      await evaluate("document.fonts.ready.then(()=>{window.dispatchEvent(new Event('site-header:measure'));return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));})");
    };

    await rpc("Page.enable");
    await rpc("Runtime.enable");
    await rpc("Log.enable");
    await rpc("Network.enable");

    let nativeFontSizes = true;
    try {
      await rpc("Page.setFontSizes", { fontSizes: { standard: 16, fixed: 13 } });
    } catch {
      nativeFontSizes = false;
    }
    const applyFontSize = async font => {
      if (nativeFontSizes) {
        await rpc("Page.setFontSizes", { fontSizes: { standard: font.size, fixed: Math.max(13, font.size - 3) } });
      } else {
        await evaluate(`document.documentElement.style.fontSize=${JSON.stringify(`${font.size}px`)}`);
      }
    };
    const navigate = async (path, marker, font) => {
      const script = await rpc("Page.addScriptToEvaluateOnNewDocument", { source: `window.__siteHeaderVerifier=${JSON.stringify(marker)}` });
      try {
        await rpc("Page.navigate", { url: new URL(path, baseUrl).href });
        await wait(`document.readyState === 'complete' && window.__siteHeaderVerifier === ${JSON.stringify(marker)}`);
        await wait("document.querySelector('.site-header') && document.querySelector('[data-testid=\"language-switch\"]') && Object.keys(document.querySelector('.nav-dropdown') || {}).some(key => key.startsWith('__reactProps'))");
        if (!nativeFontSizes) await applyFontSize(font);
        await settleMeasurement();
      } finally {
        await rpc("Page.removeScriptToEvaluateOnNewDocument", { identifier: script.identifier });
      }
    };
    let screenshots = 0;
    const screenshot = async name => {
      const result = await rpc("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false });
      await writeFile(join(reviewDir, name), Buffer.from(result.data, "base64"));
      screenshots += 1;
    };
    const verifyDesktopDropdown = async (selector, kind) => {
      await evaluate(`document.querySelector(${JSON.stringify(`${selector} > summary`)})?.click()`);
      await wait(`document.querySelector(${JSON.stringify(selector)})?.open === true`);
      await wait(`document.querySelector(${JSON.stringify(`${selector} > .dropdown-panel`)})?.style.getPropertyValue('--dropdown-block-start')`);
      const opened = await evaluate(`(() => {const details=document.querySelector(${JSON.stringify(selector)});const trigger=details?.querySelector(':scope > summary');const panel=details?.querySelector(':scope > .dropdown-panel');const rect=panel?.getBoundingClientRect();const links=[...panel?.querySelectorAll('a[href]')||[]].filter(link=>getComputedStyle(link).display!=='none'&&link.getClientRects().length);return {visible:Boolean(panel&&getComputedStyle(panel).display!=='none'&&panel.getClientRects().length),links:links.length,below:Boolean(rect&&trigger&&rect.top>=trigger.getBoundingClientRect().bottom-1),inside:Boolean(rect&&rect.left>=-1&&rect.right<=innerWidth+1&&rect.top>=-1&&rect.bottom<=innerHeight+1),overflow:panel?panel.scrollWidth-panel.clientWidth:999,panelTop:rect?.top,triggerBottom:trigger?.getBoundingClientRect().bottom,blockStart:panel?.style.getPropertyValue('--dropdown-block-start'),position:panel&&getComputedStyle(panel).position};})()`);
      check(opened.visible && opened.links > 0 && opened.below && opened.inside && opened.overflow <= 1, `${context} ${kind} dropdown is hidden, empty, misplaced, clipped, or outside the viewport: ${JSON.stringify(opened)}`);
      await evaluate("document.querySelector('.header-cta')?.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))");
      await wait(`document.querySelector(${JSON.stringify(selector)})?.open === false`);
      await evaluate(`document.querySelector(${JSON.stringify(`${selector} > summary`)})?.click()`);
      await wait(`document.querySelector(${JSON.stringify(selector)})?.open === true`);
      await key("Escape");
      await wait(`document.querySelector(${JSON.stringify(selector)})?.open === false`);
      const focusState = await evaluate(`(() => {const expected=document.querySelector(${JSON.stringify(`${selector} > summary`)});return {same:document.activeElement===expected,activeTag:document.activeElement?.tagName,activeClass:document.activeElement?.className,expectedConnected:expected?.isConnected};})()`);
      check(focusState.same, `${context} ${kind} Escape did not restore trigger focus: ${JSON.stringify(focusState)}`);
    };
    const verifyMobileMenu = async capture => {
      await evaluate("document.querySelector('.menu-toggle')?.click()");
      await wait("document.querySelector('.menu-toggle')?.getAttribute('aria-expanded') === 'true' && document.getElementById('mobile-menu')?.hidden === false");
      const menuState = await evaluate(`(() => {const menu=document.getElementById('mobile-menu');const cta=menu?.querySelector('.mobile-menu-cta');const rows=[...menu.querySelectorAll(':scope > .header-nav-link,:scope > .nav-dropdown > summary')].map(item=>item.getBoundingClientRect().height);const style=menu&&getComputedStyle(menu);const contentWidth=(menu?.getBoundingClientRect().width||0)-(parseFloat(style?.paddingInlineStart)||0)-(parseFloat(style?.paddingInlineEnd)||0);return {overflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-document.documentElement.clientWidth,ctaVisible:Boolean(cta&&getComputedStyle(cta).display!=='none'&&cta.getClientRects().length),ctaWidth:cta?.getBoundingClientRect().width||0,contentWidth,minRow:rows.length?Math.min(...rows):0};})()`);
      check(menuState.overflow <= 1 && menuState.ctaVisible, `${context} open mobile menu overflows or lacks its booking button`);
      check(menuState.minRow >= 48 && menuState.ctaWidth >= menuState.contentWidth - 2, `${context} mobile rows or full-width booking button are undersized`);
      if (capture) await screenshot("ar-360-menu-open.png");
      await evaluate("document.querySelector('#mobile-menu .nav-dropdown > summary')?.click()");
      await wait("document.querySelector('#mobile-menu .nav-dropdown')?.open === true");
      await key("Escape");
      await wait("document.getElementById('mobile-menu')?.hidden === true && document.querySelector('#mobile-menu .nav-dropdown')?.open === false && document.activeElement === document.querySelector('.menu-toggle')");
      const focus = await evaluate(`(() => {const button=document.querySelector('.menu-toggle');const style=getComputedStyle(button);return {visible:button.matches(':focus-visible'),width:parseFloat(style.outlineWidth)||0,kind:style.outlineStyle};})()`);
      check(focus.visible && focus.width >= 3 && focus.kind !== "none", `${context} menu focus was not visibly restored`);
    };

    let viewports = 0;
    let desktopChecks = 0;
    let mobileChecks = 0;
    let dropdownChecks = 0;
    let activeChecks = 0;
    let normalDropdownChecked = false;
    let moreDropdownChecked = false;
    let moreScreenshot = false;
    const layouts = new Map();

    for (const font of fontRuns) {
      if (nativeFontSizes) await applyFontSize(font);
      for (const route of routes) {
        for (const width of widths) {
          context = `${font.key} ${route.path} ${width}px`;
          await rpc("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
          await rpc("Network.clearBrowserCookies");
          await navigate(route.path, `${font.key}-${route.locale}-${width}-${viewports}`, font);

          const state = await evaluate(inspectHeaderExpression);
          check(state.lang === route.locale && state.dir === route.dir, `${context} locale or direction mismatch`);
          check(Math.abs(state.rootFont - font.size) < .1, `${context} root font is ${state.rootFont}px instead of ${font.size}px`);
          assertHeaderLayout(state, context, route.active, width);
          activeChecks += 1;
          const layoutKey = `${font.key}-${route.locale}-${width}`;
          const layoutValue = width < 900 ? "mobile" : `t${state.tier}/m${state.moreCount}`;
          const previousLayout = layouts.get(layoutKey);
          check(!previousLayout || previousLayout === layoutValue, `${context} layout differs across routes (${previousLayout}/${layoutValue})`);
          layouts.set(layoutKey, layoutValue);

          if (font.key === "default" && width >= 1366) {
            check(state.moreCount === 0, `${context} must not use More at default font size; ${measurementText(state)}`);
          }

          if (font.key === "default" && route.path === "/en" && width === 1024) await screenshot("en-1024-default.png");
          if (font.key === "default" && route.path === "/" && width === 1440) await screenshot("ar-1440-default.png");
          if (font.key === "default" && route.path === "/en" && width === 1440) await screenshot("en-1440-default.png");
          if (font.key === "20px" && route.path === "/" && width === 1024) await screenshot("ar-1024-20px.png");
          if (font.key === "20px" && route.path === "/en" && width === 1440) {
            await screenshot("en-1440-20px-closed.png");
            if (state.moreCount > 0) {
              await evaluate("document.querySelector('.header-more-shell:not([hidden]) > .header-more-dropdown > summary')?.click()");
              await wait("document.querySelector('.header-more-shell:not([hidden]) > .header-more-dropdown')?.open === true");
              await screenshot("en-1440-20px-more-open.png");
              moreScreenshot = true;
              await evaluate("document.querySelector('.header-cta')?.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))");
            }
          }

          if (width < 900) {
            mobileChecks += 1;
            if (route.path === "/" && width === 360 && font.key === "default") await verifyMobileMenu(true);
          } else {
            desktopChecks += 1;
            const hasNormalDropdown = await evaluate("Boolean(document.querySelector('.header-nav-entry .nav-dropdown'))");
            if (!normalDropdownChecked && hasNormalDropdown) {
              await verifyDesktopDropdown(".header-nav-entry .nav-dropdown", "navigation");
              normalDropdownChecked = true;
              dropdownChecks += 1;
            }
            if (!moreDropdownChecked && state.moreCount > 0) {
              await verifyDesktopDropdown(".header-more-shell:not([hidden]) > .header-more-dropdown", "More");
              moreDropdownChecked = true;
              dropdownChecks += 1;
            }
          }
          viewports += 1;
        }
      }
    }

    check(normalDropdownChecked, "No direct Trips/Destinations dropdown was checked");
    check(moreDropdownChecked, "No More dropdown was checked");

    const stressFont = fontRuns[0];
    if (nativeFontSizes) await applyFontSize(stressFont);
    context = "stress default /en 1920px";
    await rpc("Emulation.setDeviceMetricsOverride", { width: 1920, height: 900, deviceScaleFactor: 1, mobile: false });
    await rpc("Network.clearBrowserCookies");
    await navigate("/en", "stress-en-1920", stressFont);
    const stressBefore = await evaluate(inspectHeaderExpression);
    check(stressBefore.moreCount === 0, `${context} must start without More; ${measurementText(stressBefore)}`);
    await evaluate(`(() => {const style=document.createElement('style');style.dataset.headerStress='true';style.textContent='.header-nav-entry > .header-nav-link::before,.header-nav-entry > .nav-dropdown > .nav-trigger::before,.header-overflow-size::before{content:"Owner-added exceptionally long navigation label";display:inline;}';document.head.append(style);window.dispatchEvent(new Event('site-header:measure'));})()`);
    await wait("Number(document.querySelector('.site-header')?.dataset.navigationMoreCount) > 0");
    await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
    const stressOverflow = await evaluate(inspectHeaderExpression);
    assertHeaderLayout(stressOverflow, context, "/", 1920);
    check(stressOverflow.moreCount > 0 && stressOverflow.movedCount > 0, `${context} did not move long navigation items into More`);
    await evaluate("document.querySelector('style[data-header-stress]')?.remove();window.dispatchEvent(new Event('site-header:measure'))");
    await wait("Number(document.querySelector('.site-header')?.dataset.navigationMoreCount) === 0");
    const stressRestored = await evaluate(inspectHeaderExpression);
    assertHeaderLayout(stressRestored, `${context} restored`, "/", 1920);

    check(browserErrors.length === 0, `Browser errors observed (${browserErrors.length}): ${browserErrors.slice(0, 4).join(" | ")}`);
    const expectedScreenshots = moreScreenshot ? 7 : 6;
    check(screenshots === expectedScreenshots, `Expected ${expectedScreenshots} screenshots, wrote ${screenshots}`);
    for (const font of fontRuns) {
      for (const locale of ["ar", "en"]) {
        process.stdout.write(`LAYOUTS font=${font.key} locale=${locale} ${widths.map(width => `${width}:${layouts.get(`${font.key}-${locale}-${width}`)}`).join(" ")}\n`);
      }
    }
    process.stdout.write(`FONT_EMULATION ${nativeFontSizes ? "Page.setFontSizes" : "injected-root-style"}\n`);
    process.stdout.write(`BROWSER PASS pages=${routes.length} fontRuns=${fontRuns.length} viewports=${viewports} desktop=${desktopChecks} mobile=${mobileChecks} dropdowns=${dropdownChecks} active=${activeChecks} stress=1 overflow=0 collisions=0 clipped=0 consoleErrors=0 screenshots=${screenshots}\n`);
  } finally {
    context = "";
    try { socket?.close(); } catch {}
    if (chrome.exitCode === null) chrome.kill();
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}

try {
  const tripPath = await discoverTrip();
  const routes = [
    { path: "/", locale: "ar", dir: "rtl", active: "/" },
    { path: "/trips", locale: "ar", dir: "rtl", active: "/trips" },
    { path: tripPath, locale: "ar", dir: "rtl", active: "/trips" },
    { path: "/en", locale: "en", dir: "ltr", active: "/" },
    { path: "/en/trips", locale: "en", dir: "ltr", active: "/trips" },
  ];
  process.stdout.write(`DISCOVERY PASS trip=${tripPath}\n`);
  await verifyBrowser(routes);
  process.stdout.write(`SCREENSHOTS ${reviewDir}\n`);
  process.stdout.write(`PASS assertions=${assertions}\n`);
} catch (error) {
  process.stderr.write(`FAIL ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
