// Usage:
//   npm run seed:generate   writes supabase/seed.sql and TRANSLATIONS_TO_REVIEW.md
//   npm run seed:check      exits 1 when the committed files differ from the generated output
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderSeedSql, renderTranslationsReview } from "./seed-lib.mjs";

const targets = [
  { path: fileURLToPath(new URL("../supabase/seed.sql", import.meta.url)), render: renderSeedSql },
  { path: fileURLToPath(new URL("../TRANSLATIONS_TO_REVIEW.md", import.meta.url)), render: renderTranslationsReview },
];

const check = process.argv.includes("--check");
let stale = false;

for (const { path, render } of targets) {
  const content = render();
  if (check) {
    const current = existsSync(path) ? readFileSync(path, "utf8").replaceAll("\r\n", "\n") : null;
    if (current !== content) {
      stale = true;
      console.error(`STALE: ${path} differs from the generated output. Run: npm run seed:generate`);
    } else {
      console.log(`up to date: ${path}`);
    }
  } else {
    writeFileSync(path, content, "utf8");
    console.log(`wrote ${path}`);
  }
}

if (stale) process.exit(1);
