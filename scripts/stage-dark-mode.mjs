import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const safeStageRoot = String.raw`E:\ZadLoop\TravelWithAbdalla-secret-free-stage`;
const expectedWranglerName = "travel-with-abdallah-test";
const allowlist = [
  "app/layout.tsx",
  "app/globals.css",
  "app/admin/layout.tsx",
  "app/[locale]/(site)/not-found.tsx",
  "components/site/SiteHeader.tsx",
  "components/site/SiteFooter.tsx",
  "components/site/DeveloperCredit.tsx",
  "tests/render-fixtures.test.mjs",
  "components/site/HeaderNavigation.tsx",
  "components/site/header-navigation.ts",
  "components/site/LanguageSwitcher.tsx",
  "i18n/config.ts",
  "tests/language-switcher.test.mjs",
  "tests/site-header.test.mjs",
  "components/theme/ThemeController.tsx",
  "components/theme/ThemeSelector.tsx",
  "lib/theme/preference.ts",
  "lib/theme/store.ts",
  "styles/theme-base.css",
  "styles/site-theme.css",
  "styles/nav-theme.css",
  "styles/admin-theme.css",
  "styles/booking-theme.css",
  "messages/ar.json",
  "messages/en.json",
  "TRANSLATIONS_TO_REVIEW.md",
  "tests/theme-preference.test.mjs",
  "tests/routing.test.mjs",
  "scripts/verify-dark-mode.mjs",
  "docs/dark-mode.md",
  "scripts/stage-dark-mode.mjs",
];
const protectedScripts = [
  "scripts/build-cloudflare-next.mjs",
  "scripts/finalize-cloudflare-build.mjs",
];

function fail(message) {
  throw new Error(message);
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function stagePath(relativePath) {
  if (path.isAbsolute(relativePath) || relativePath.split(/[\\/]/).includes("..") || relativePath.split(/[\\/]/).some((part) => part.toLowerCase().startsWith(".env"))) {
    fail(`Unsafe source path in fixed allowlist: ${relativePath}`);
  }
  const resolved = path.resolve(projectRoot, relativePath);
  const fromRoot = path.relative(projectRoot, resolved);
  if (!fromRoot || fromRoot.startsWith(`..${path.sep}`) || path.isAbsolute(fromRoot)) fail(`Source escaped project root: ${relativePath}`);
  return resolved;
}

function parseArguments() {
  const args = process.argv.slice(2);
  let apply = false;
  let stage;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--apply") {
      if (apply) fail("Duplicate --apply");
      apply = true;
    } else if (args[index] === "--stage") {
      if (stage !== undefined || !args[index + 1]) fail("Provide --stage exactly once with an absolute path");
      stage = args[++index];
    } else {
      fail(`Unsupported argument: ${args[index]}`);
    }
  }
  if (!stage || !path.isAbsolute(stage)) fail("--stage must be the exact absolute safe stage path");
  if (stage.split(/[\\/]/).includes("..")) fail("Traversal segments are not allowed in --stage");
  if (path.resolve(stage).toLowerCase() !== path.resolve(safeStageRoot).toLowerCase()) {
    fail(`Refusing stage path; only ${safeStageRoot} is permitted`);
  }
  return { apply, stageRoot: path.resolve(stage) };
}

async function readBytes(filePath) {
  return readFile(filePath);
}

async function fileHash(filePath) {
  return sha256(await readBytes(filePath));
}

async function assertFile(filePath, label) {
  let info;
  try {
    info = await lstat(filePath);
  } catch {
    fail(`Required ${label} is missing: ${filePath}`);
  }
  if (!info.isFile() || info.isSymbolicLink()) fail(`Required ${label} must be a regular file: ${filePath}`);
}

function parseWranglerConfig(text, label) {
  let config;
  try {
    config = JSON.parse(text);
  } catch {
    fail(`${label} wrangler.jsonc is not valid JSON; refusing to inspect vars`);
  }
  if (config?.name !== expectedWranglerName) {
    fail(`${label} wrangler.jsonc must name ${expectedWranglerName}`);
  }
  return config;
}

function privateVarNames(vars) {
  const explicitlyPrivate = new Set([
    "SUPABASE_SERVICE_ROLE_KEY",
    "TURNSTILE_SECRET_KEY",
    "BOOKING_VIEW_SECRET",
    "RESEND_API_KEY",
  ]);
  return Object.keys(vars ?? {}).filter((key) =>
    explicitlyPrivate.has(key.toUpperCase()) ||
    /(secret|private|token|password|credential|api[_-]?key|service[_-]?role)/i.test(key),
  );
}

async function verifyStageHygiene(stageRoot) {
  const entries = await readdir(stageRoot, { withFileTypes: true });
  const contaminatedNames = entries
    .filter((entry) => entry.name.toLowerCase().startsWith(".env") || entry.name.toLowerCase() === ".dev.vars" || entry.name.toLowerCase().startsWith(".dev.vars."))
    .map((entry) => entry.name);
  if (contaminatedNames.length) fail(`Stage root contains prohibited secret-like filenames: ${contaminatedNames.join(", ")}`);

  const wranglerPath = path.join(stageRoot, "wrangler.jsonc");
  await assertFile(wranglerPath, "target wrangler.jsonc");
  const config = parseWranglerConfig((await readBytes(wranglerPath)).toString("utf8"), "Stage");
  const riskyKeys = privateVarNames(config.vars);
  if (riskyKeys.length) fail(`Stage wrangler.jsonc vars contains private key names: ${[...new Set(riskyKeys)].join(", ")}`);
}

async function run() {
  const { apply, stageRoot } = parseArguments();
  const stageInfo = await lstat(stageRoot).catch(() => undefined);
  if (!stageInfo?.isDirectory() || stageInfo.isSymbolicLink()) fail(`Safe stage must already exist as a directory: ${stageRoot}`);

  const sourceFiles = new Map();
  for (const relativePath of allowlist) {
    const sourcePath = stagePath(relativePath);
    await assertFile(sourcePath, `allowlisted source ${relativePath}`);
    sourceFiles.set(relativePath, await readBytes(sourcePath));
  }

  const targetWranglerPath = path.join(stageRoot, "wrangler.jsonc");
  await assertFile(targetWranglerPath, "target wrangler.jsonc");
  const targetWranglerBefore = await readBytes(targetWranglerPath);
  parseWranglerConfig(targetWranglerBefore.toString("utf8"), "Target");

  const protectedBefore = new Map();
  for (const relativePath of protectedScripts) {
    const sourcePath = stagePath(relativePath);
    const targetPath = path.join(stageRoot, relativePath);
    await assertFile(sourcePath, `protected source ${relativePath}`);
    await assertFile(targetPath, `protected target ${relativePath}`);
    const sourceHash = await fileHash(sourcePath);
    const targetHash = await fileHash(targetPath);
    protectedBefore.set(relativePath, { sourceHash, targetHash });
  }

  await verifyStageHygiene(stageRoot);
  process.stdout.write(`${apply ? "APPLY" : "DRY RUN"} dark-mode safe stage: ${stageRoot}\n`);
  process.stdout.write(`Fixed allowlist (${allowlist.length} files):\n`);
  let identical = 0;
  let toCopy = 0;
  for (const [relativePath, bytes] of sourceFiles) {
    const destination = path.join(stageRoot, relativePath);
    let destinationHash;
    let destinationInfo;
    try {
      destinationInfo = await lstat(destination);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (destinationInfo) {
      if (!destinationInfo.isFile() || destinationInfo.isSymbolicLink()) fail(`Existing target must be a regular file: ${relativePath}`);
      destinationHash = sha256(await readBytes(destination));
    }
    const sourceHash = sha256(bytes);
    const isIdentical = destinationHash === sourceHash;
    if (isIdentical) identical += 1;
    else toCopy += 1;
    process.stdout.write(`${isIdentical ? "MATCH" : destinationHash ? "UPDATE" : "NEW"} ${relativePath} sha256=${sourceHash}${destinationHash ? ` target=${destinationHash}` : ""}\n`);
  }
  process.stdout.write(`Allowlist summary: ${sourceFiles.size} sources inspected, ${identical} identical, ${toCopy} would copy.\n`);
  process.stdout.write(`Target wrangler name verified: ${expectedWranglerName}\n`);
  for (const [relativePath, hashes] of protectedBefore) {
    process.stdout.write(`PROTECTED unchanged ${relativePath} source=${hashes.sourceHash} stage=${hashes.targetHash}${hashes.sourceHash === hashes.targetHash ? " (match)" : " (different pre-existing versions)"}\n`);
  }
  process.stdout.write("Stage root secret-filename check: clear; wrangler.jsonc vars private-key-name check: clear.\n");

  if (apply) {
    for (const [relativePath, bytes] of sourceFiles) {
      const destination = path.join(stageRoot, relativePath);
      let destinationInfo;
      try {
        destinationInfo = await lstat(destination);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      if (destinationInfo) {
        if (!destinationInfo.isFile() || destinationInfo.isSymbolicLink()) fail(`Existing target must be a regular file: ${relativePath}`);
        await readBytes(destination); // Observe existing file before replacing it.
      } else {
        await mkdir(path.dirname(destination), { recursive: true });
      }
      await writeFile(destination, bytes);
    }
  }

  if (apply) {
    for (const [relativePath, sourceBytes] of sourceFiles) {
      const destinationBytes = await readBytes(path.join(stageRoot, relativePath));
      const expectedHash = sha256(sourceBytes);
      const actualHash = sha256(destinationBytes);
      if (actualHash !== expectedHash) fail(`Post-copy readback hash mismatch: ${relativePath}`);
      process.stdout.write(`READBACK MATCH ${relativePath} sha256=${actualHash}\n`);
    }
  }

  const targetWranglerAfter = await readBytes(targetWranglerPath);
  parseWranglerConfig(targetWranglerAfter.toString("utf8"), "Target after staging");
  if (sha256(targetWranglerBefore) !== sha256(targetWranglerAfter)) fail("Target wrangler.jsonc changed during staging");
  for (const [relativePath, hashes] of protectedBefore) {
    const sourceAfter = await fileHash(stagePath(relativePath));
    const targetAfter = await fileHash(path.join(stageRoot, relativePath));
    if (sourceAfter !== hashes.sourceHash || targetAfter !== hashes.targetHash) {
      fail(`Protected build script changed during staging: ${relativePath}`);
    }
  }
  await verifyStageHygiene(stageRoot);
  process.stdout.write(`Verified unchanged target wrangler.jsonc sha256=${sha256(targetWranglerAfter)}\n`);
  process.stdout.write(apply ? "Staging complete; no files were deleted.\n" : "Dry run complete; no files were written.\n");
}

run().catch((error) => {
  process.stderr.write(`FAIL dark-mode staging: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
