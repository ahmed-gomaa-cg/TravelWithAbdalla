// Runs supabase/tests/*.sql against a DISPOSABLE Supabase/Postgres database with `psql`.
//
//   npm run test:db            (needs TEST_DATABASE_URL in the environment and psql on PATH)
//
// Exit codes: 0 = all SQL tests passed, 1 = a SQL test failed, 2 = NOT RUN (prerequisites missing).
// "Not run" is never reported as a pass. Each file runs in a transaction that is rolled back.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  console.error("NOT RUN: TEST_DATABASE_URL is not set. Point it at a disposable Supabase database (never production).");
  process.exit(2);
}

const probe = spawnSync("psql", ["--version"], { encoding: "utf8" });
if (probe.error || probe.status !== 0) {
  console.error("NOT RUN: the psql client was not found on PATH. Install the PostgreSQL client tools.");
  process.exit(2);
}

const dir = fileURLToPath(new URL("../supabase/tests/", import.meta.url));
const files = readdirSync(dir).filter((name) => /^\d\d_.+\.sql$/.test(name)).sort();
if (files.length === 0) {
  console.error("No SQL test files found.");
  process.exit(1);
}

let failed = false;
for (const file of files) {
  console.log(`\n=== ${file}`);
  // stdio is inherited: psql prints "NOTICE: ok - ..." lines and any FAIL message directly.
  const result = spawnSync("psql", [url, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", join(dir, file)], { stdio: "inherit" });
  if (result.status !== 0) {
    failed = true;
    console.error(`FAILED: ${file}`);
  } else {
    console.log(`passed: ${file}`);
  }
}
process.exit(failed ? 1 : 0);
