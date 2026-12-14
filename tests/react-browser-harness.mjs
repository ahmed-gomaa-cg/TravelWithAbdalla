import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import ts from "typescript";

function chromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, "Google", "Chrome", "Application", "chrome.exe"),
    process.env["ProgramFiles(x86)"] && path.join(process.env["ProgramFiles(x86)"], "Google", "Chrome", "Application", "chrome.exe"),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe"),
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  return candidates.find(existsSync);
}

function packageSource(relativePath) {
  return readFileSync(new URL(`../node_modules/${relativePath}`, import.meta.url), "utf8");
}

export function transpileBrowserModule(relativePath) {
  const source = readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
  return ts.transpileModule(source, {
    compilerOptions: {
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: relativePath,
  }).outputText;
}

export async function runReactBrowserTest({ modules, testSource }) {
  const chrome = chromeExecutable();
  if (!chrome) return { skipped: true, reason: "Chrome is unavailable; set CHROME_PATH to run the React DOM regression" };

  const sources = {
    react: packageSource("react/cjs/react.development.js"),
    "react/jsx-runtime": packageSource("react/cjs/react-jsx-runtime.development.js"),
    scheduler: packageSource("scheduler/cjs/scheduler.development.js"),
    "react-dom": packageSource("react-dom/cjs/react-dom.development.js"),
    "react-dom/client": packageSource("react-dom/cjs/react-dom-client.development.js"),
    ...modules,
  };
  const encodedSources = JSON.stringify(sources).replaceAll("<", "\\u003c");
  const encodedTest = JSON.stringify(testSource).replaceAll("<", "\\u003c");
  const directory = await mkdtemp(path.join(tmpdir(), "turnstile-react-"));
  const htmlPath = path.join(directory, "test.html");
  const profilePath = path.join(directory, "chrome-profile");
  const html = `<!doctype html><html><body><div id="booking-root"></div><div id="widget-root"></div><pre id="result">pending</pre><script>
window.process={env:{NODE_ENV:"development",NEXT_PUBLIC_TURNSTILE_SITE_KEY:"test-site-key"}};
const moduleSources=${encodedSources};
const browserTestSource=${encodedTest};
const moduleCache=Object.create(null);
function require(id){
 if(moduleCache[id])return moduleCache[id].exports;
 if(!Object.prototype.hasOwnProperty.call(moduleSources,id))throw new Error("Missing browser module: "+id);
 const module={exports:{}};moduleCache[id]=module;
 new Function("require","module","exports",moduleSources[id])(require,module,module.exports);
 return module.exports;
}
(async()=>{
 try{await new Function("require","return (async()=>{"+browserTestSource+"})()" )(require);document.getElementById("result").textContent="PASS";}
 catch(error){document.getElementById("result").textContent="FAIL: "+(error&&error.stack||error);}
 document.documentElement.dataset.finished="true";
})();
</script></body></html>`;

  try {
    await writeFile(htmlPath, html, "utf8");
    const run = spawnSync(chrome, [
      "--headless=new",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${profilePath}`,
      "--virtual-time-budget=5000",
      "--dump-dom",
      new URL(`file:///${htmlPath.replaceAll("\\", "/")}`).href,
    ], { encoding: "utf8", timeout: 20_000, maxBuffer: 32 * 1024 * 1024 });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error(`Chrome exited ${run.status}: ${run.stderr}`);
    const match = run.stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/);
    if (!match) throw new Error(`Chrome did not return a browser result: ${run.stdout.slice(-1000)}`);
    const result = match[1].replaceAll("&gt;", ">").replaceAll("&lt;", "<").replaceAll("&amp;", "&");
    if (result !== "PASS") throw new Error(result);
    return { skipped: false };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
