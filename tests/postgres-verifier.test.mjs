import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import {
  CONCURRENCY_CASES,
  cleanupCluster,
  determineFinalOutcome,
  expectedCaseExecutions,
  isOwnedTemporaryPath,
  parseArguments,
  persistFinalOutcome,
  sanitizePgEnvironment,
} from "../scripts/verify-postgres-local.mjs";

const workspace = resolve(new URL("..", import.meta.url).pathname.replace(/^\/(?:([A-Za-z]:))/, "$1"));

test("sanitizePgEnvironment removes inherited libpq and external database targets", () => {
  const clean = sanitizePgEnvironment({
    Path: "C:\\Windows",
    PGHOST: "external.invalid",
    pgPORT: "5432",
    PGSERVICE: "live",
    PGOPTIONS: "-c statement_timeout=0",
    TEST_DATABASE_URL: "postgres://external.invalid/test",
    DATABASE_URL: "postgres://external.invalid/live",
    SUPABASE_DB_URL: "postgres://external.invalid/supabase",
    KEEP_ME: "yes",
  }, { PGCONNECT_TIMEOUT: "5" });
  assert.deepEqual(clean, { Path: "C:\\Windows", KEEP_ME: "yes", PGCONNECT_TIMEOUT: "5" });
});

test("argument parser permits only an explicit absolute native bin path", () => {
  const absolute = resolve("C:\\owned-postgres\\bin");
  assert.equal(parseArguments(["--pg-bin", absolute]).pgBin, absolute);
  assert.throws(() => parseArguments(["--pg-bin", "relative\\bin"]), /absolute path/);
  assert.throws(() => parseArguments(["--database-url", "postgres://example.invalid/db"]), /Unsupported argument/);
  assert.throws(() => parseArguments(["--host", "example.invalid"]), /Unsupported argument/);
});

test("cleanup path guard accepts only the named child under the system temp root", () => {
  const root = resolve(tmpdir());
  assert.equal(isOwnedTemporaryPath(join(root, "travel-with-abdalla-pg-unit"), root), true);
  assert.equal(isOwnedTemporaryPath(join(root, "other-project"), root), false);
  assert.equal(isOwnedTemporaryPath(resolve(root, "..", "travel-with-abdalla-pg-escape"), root), false);
  assert.equal(isOwnedTemporaryPath(root, root), false);
});

test("deterministic case definitions cover all required races for three rounds", () => {
  assert.equal(expectedCaseExecutions(), 15);
  assert.deepEqual(CONCURRENCY_CASES.map((item) => item.id), [
    "quota-new",
    "quota-existing",
    "quota-rollback",
    "capacity",
    "independent",
  ]);
  assert.ok(CONCURRENCY_CASES.every((item) => item.rounds === 3));
});

test("source keeps loopback and ownership guards without a blind PID kill fallback", () => {
  const source = readFileSync(join(workspace, "scripts", "verify-postgres-local.mjs"), "utf8");
  assert.match(source, /const HOST = "127\.0\.0\.1"/);
  assert.match(source, /OWNER_MARKER/);
  assert.match(source, /status\.status === 3/);
  assert.match(source, /resolve\(process\.argv\[1\]\) === fileURLToPath\(import\.meta\.url\)/);
  assert.match(source, /pg_blocking_pids\(pid\)/);
  assert.doesNotMatch(source, /taskkill\.exe/i);
  assert.doesNotMatch(source, /process\.env\.TEST_DATABASE_URL/);
});

function cleanupState(label = "unit") {
  const tempRoot = join(tmpdir(), `travel-with-abdalla-pg-${label}`);
  return {
    tempRoot,
    dataDir: join(tempRoot, "data"),
    binPath: join(tempRoot, "pgsql", "bin"),
    runId: `run-${label}`,
    ownerToken: `token-${label}`,
    started: true,
    postgresPid: 4242,
  };
}

test("cleanup retains the owned root when stop cannot be independently proven", () => {
  const state = cleanupState("unproven");
  const calls = [];
  let removeCalls = 0;
  const evidence = cleanupCluster(state, {
    verifyOwnership() {},
    exists(path) { return path === state.dataDir || path === state.tempRoot; },
    spawn(command, args) {
      calls.push({ command, args });
      return args[0] === "stop" ? { status: 1 } : { status: 0 };
    },
    remove() { removeCalls += 1; },
  });
  assert.equal(evidence.status, "FAIL");
  assert.equal(evidence.stoppedProven, false);
  assert.equal(evidence.rootRetained, true);
  assert.equal(removeCalls, 0);
  assert.deepEqual(calls.map((call) => call.args[0]), ["stop", "status"]);
  assert.ok(calls.every((call) => /pg_ctl\.exe$/i.test(call.command)));
});

test("stale PID evidence never causes taskkill or root removal", () => {
  const state = cleanupState("stale-pid");
  state.started = false;
  state.postgresPid = 9999;
  const commands = [];
  let removeCalls = 0;
  const evidence = cleanupCluster(state, {
    verifyOwnership() {},
    exists(path) { return path === state.dataDir || path === state.tempRoot; },
    spawn(command, args) {
      commands.push([command, ...args]);
      return args[0] === "stop" ? { status: 1 } : { status: 0 };
    },
    remove() { removeCalls += 1; },
  });
  assert.equal(evidence.status, "FAIL");
  assert.equal(removeCalls, 0);
  assert.ok(commands.every(([command]) => /pg_ctl\.exe$/i.test(command)));
  assert.ok(commands.flat().every((part) => !/taskkill/i.test(String(part))));
});

test("ownership mismatch performs no process or filesystem action", () => {
  const state = cleanupState("ownership-mismatch");
  let spawnCalls = 0;
  let removeCalls = 0;
  const evidence = cleanupCluster(state, {
    verifyOwnership() { throw new Error("marker mismatch"); },
    exists() { return true; },
    spawn() { spawnCalls += 1; return { status: 0 }; },
    remove() { removeCalls += 1; },
  });
  assert.equal(evidence.status, "FAIL");
  assert.equal(evidence.ownershipVerified, false);
  assert.equal(spawnCalls, 0);
  assert.equal(removeCalls, 0);
});

test("proven pg_ctl status exit 3 removes only the verified owned root", () => {
  const state = cleanupState("normal");
  let rootExists = true;
  const removed = [];
  const evidence = cleanupCluster(state, {
    verifyOwnership() {},
    exists(path) {
      if (path === state.dataDir) return true;
      if (path === state.tempRoot) return rootExists;
      return false;
    },
    spawn(_command, args) { return args[0] === "stop" ? { status: 0 } : { status: 3 }; },
    remove(path) { removed.push(path); rootExists = false; },
  });
  assert.equal(evidence.status, "PASS");
  assert.equal(evidence.stoppedProven, true);
  assert.equal(evidence.dataDirectoryRemoved, true);
  assert.deepEqual(removed, [state.tempRoot]);
});

test("final outcome requires both body and cleanup to pass", () => {
  assert.deepEqual(determineFinalOutcome({ status: "FAIL" }, { status: "PASS" }), { status: "FAIL", reason: "body", exitCode: 1 });
  assert.deepEqual(determineFinalOutcome({ status: "PASS" }, { status: "FAIL" }), { status: "FAIL", reason: "cleanup", exitCode: 1 });
  assert.deepEqual(determineFinalOutcome({ status: "PASS" }, { status: "PASS" }), { status: "PASS", reason: null, exitCode: 0 });
});

test("final persistence overwrites previous latest PASS and emits PASS artifacts only after all-pass", () => {
  const workspacePath = resolve("unit-final-outcome");
  const latestPath = join(workspacePath, "artifacts", "postgres-local-verification", "latest-run.json");
  const startedAt = new Date("2026-10-29T00:00:00.000Z");
  const finishedAt = new Date("2026-10-29T00:00:01.000Z");

  for (const scenario of [
    { name: "body-fail", bodyResult: { status: "FAIL", error: new Error("body failed") }, cleanupEvidence: { status: "PASS" }, expectedReason: "body" },
    { name: "cleanup-fail", bodyResult: { status: "PASS", metadata: {}, summaryLines: [] }, cleanupEvidence: { status: "FAIL", manualCleanupGuidance: "retain root" }, expectedReason: "cleanup" },
    { name: "all-pass", bodyResult: { status: "PASS", metadata: { runId: "all-pass" }, summaryLines: ["PASS"] }, cleanupEvidence: { status: "PASS", stoppedProven: true, dataDirectoryRemoved: true }, expectedReason: null },
  ]) {
    const files = new Map([[latestPath, JSON.stringify({ runId: "previous", status: "PASS" })]]);
    const runDir = join(workspacePath, "artifacts", "postgres-local-verification", "runs", scenario.name);
    const final = persistFinalOutcome({
      workspace: workspacePath,
      runDir,
      runId: scenario.name,
      startedAt,
      finishedAt,
      bodyResult: scenario.bodyResult,
      cleanupEvidence: scenario.cleanupEvidence,
    }, { write(path, content) { files.set(path, content); } });
    const latest = JSON.parse(files.get(latestPath));
    assert.equal(latest.runId, scenario.name);
    assert.equal(latest.status, scenario.name === "all-pass" ? "PASS" : "FAIL");
    assert.equal(latest.reason, scenario.expectedReason);
    assert.equal(final.exitCode, scenario.name === "all-pass" ? 0 : 1);
    assert.equal(files.has(join(runDir, "metadata.json")), scenario.name === "all-pass");
    assert.equal(files.has(join(runDir, "summary.txt")), scenario.name === "all-pass");
    assert.equal(files.has(join(runDir, "outcome.json")), true);
  }
});

test("setup pins the official EDB artifact and avoids global installation surfaces", () => {
  const source = readFileSync(join(workspace, "scripts", "setup-postgres-local.ps1"), "utf8");
  assert.match(source, /postgresql-17\.11-5-windows-x64-binaries\.zip/);
  assert.match(source, /80379b2c04d51c30225532e0ae04509899141e9957ed096fe749d7fd9df8f82f/);
  assert.match(source, /\.partial/);
  assert.match(source, /NOT an authenticated independent checksum/);
  assert.doesNotMatch(source, /\b(?:New-Service|Start-Service|Set-Service|setx|reg\.exe)\b/i);
});

test("missing native prerequisite exits 2 without downloading or creating a cache", { skip: process.platform !== "win32" }, () => {
  const fakeLocalAppData = mkdtempSync(join(tmpdir(), "twa-pg-missing-prereq-"));
  try {
    const result = spawnSync(process.execPath, [join(workspace, "scripts", "verify-postgres-local.mjs")], {
      cwd: workspace,
      encoding: "utf8",
      windowsHide: true,
      env: { ...process.env, LOCALAPPDATA: fakeLocalAppData },
      timeout: 15_000,
    });
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /NOT RUN:/);
    assert.deepEqual(readdirSync(fakeLocalAppData), []);
  } finally {
    rmSync(fakeLocalAppData, { recursive: true, force: true });
  }
});
