import { createHash } from "node:crypto";
import { lstat, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const PROJECT_REF = "wvcuegumvlwbsxwhzxqz";
export const PROJECT_ORIGIN = "https://wvcuegumvlwbsxwhzxqz.supabase.co";
export const MIGRATIONS_DIRECTORY = "supabase/migrations";
export const BUNDLE_PATH = "supabase-setup/production-schema.sql";
export const MANIFEST_PATH = "supabase-setup/production-schema.manifest.json";
export const GENERATOR_PATH = "scripts/prepare-production-schema.mjs";

const WORKSPACE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SQL_FILE_PATTERN = /^\d{14}_[a-z0-9_]+\.sql$/;
const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });

export class ProductionSchemaError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ProductionSchemaError";
    this.code = code;
  }
}

export function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function parseArguments(argv) {
  if (argv.length === 0) return { mode: "dry-run" };
  if (argv.length === 1 && argv[0] === "--check") return { mode: "check" };
  if (argv.length === 1 && argv[0] === "--write") return { mode: "write" };
  throw new ProductionSchemaError(
    "INVALID_ARGUMENTS",
    "Usage: node scripts/prepare-production-schema.mjs [--check|--write]",
  );
}

function decodeUtf8(bytes, label) {
  try {
    return UTF8_DECODER.decode(bytes);
  } catch {
    throw new ProductionSchemaError("INVALID_UTF8", `${label} is not valid UTF-8.`);
  }
}

export function visibleSqlStatements(sql) {
  const statements = [];
  let current = "";
  let index = 0;
  let state = "normal";
  let blockDepth = 0;
  let dollarTag = "";

  const appendSpace = (character) => {
    current += character === "\n" || character === "\r" ? character : " ";
  };

  while (index < sql.length) {
    const character = sql[index];
    const next = sql[index + 1];

    if (state === "line-comment") {
      appendSpace(character);
      index += 1;
      if (character === "\n") state = "normal";
      continue;
    }

    if (state === "block-comment") {
      if (character === "/" && next === "*") {
        current += "  ";
        blockDepth += 1;
        index += 2;
      } else if (character === "*" && next === "/") {
        current += "  ";
        blockDepth -= 1;
        index += 2;
        if (blockDepth === 0) state = "normal";
      } else {
        appendSpace(character);
        index += 1;
      }
      continue;
    }

    if (state === "single-quote") {
      appendSpace(character);
      index += 1;
      if (character === "'" && sql[index] === "'") {
        current += " ";
        index += 1;
      } else if (character === "'") {
        state = "normal";
      }
      continue;
    }

    if (state === "double-quote") {
      current += character;
      index += 1;
      if (character === '"' && sql[index] === '"') {
        current += '"';
        index += 1;
      } else if (character === '"') {
        state = "normal";
      }
      continue;
    }

    if (state === "dollar-quote") {
      if (sql.startsWith(dollarTag, index)) {
        current += " ".repeat(dollarTag.length);
        index += dollarTag.length;
        state = "normal";
      } else {
        appendSpace(character);
        index += 1;
      }
      continue;
    }

    if (character === "-" && next === "-") {
      current += "  ";
      index += 2;
      state = "line-comment";
      continue;
    }
    if (character === "/" && next === "*") {
      current += "  ";
      index += 2;
      state = "block-comment";
      blockDepth = 1;
      continue;
    }
    if (character === "'") {
      current += " ";
      index += 1;
      state = "single-quote";
      continue;
    }
    if (character === '"') {
      current += character;
      index += 1;
      state = "double-quote";
      continue;
    }
    if (character === "$") {
      const match = sql.slice(index).match(/^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/);
      if (match) {
        dollarTag = match[0];
        current += " ".repeat(dollarTag.length);
        index += dollarTag.length;
        state = "dollar-quote";
        continue;
      }
    }
    if (character === ";") {
      if (current.trim()) statements.push(current.trim());
      current = "";
      index += 1;
      continue;
    }

    current += character;
    index += 1;
  }

  if (state !== "normal" && state !== "line-comment") {
    throw new ProductionSchemaError("MALFORMED_SQL", `Unterminated SQL ${state}.`);
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

const TRANSACTION_UNSAFE_PATTERNS = [
  /^(?:begin|start\s+transaction|commit|end|rollback|savepoint|release\s+savepoint|prepare\s+transaction)\b/i,
  /^create\s+(?:unique\s+)?index\s+concurrently\b/i,
  /^drop\s+index\s+concurrently\b/i,
  /^reindex\b[\s\S]*\bconcurrently\b/i,
  /^refresh\s+materialized\s+view\s+concurrently\b/i,
  /^(?:vacuum|cluster|alter\s+system)\b/i,
  /^(?:create|drop)\s+(?:database|tablespace)\b/i,
  /^alter\s+type\b[\s\S]*\badd\s+value\b/i,
];

export function assertTransactionSafe(sql, filename = "migration") {
  for (const statement of visibleSqlStatements(sql)) {
    const normalized = statement.replace(/\s+/g, " ").trim();
    if (TRANSACTION_UNSAFE_PATTERNS.some((pattern) => pattern.test(normalized))) {
      throw new ProductionSchemaError(
        "TRANSACTION_UNSAFE_MIGRATION",
        `${filename} contains a transaction-unsafe top-level statement: ${normalized.slice(0, 120)}`,
      );
    }
  }
}

function collectMatches(statements, expression) {
  const values = [];
  const seen = new Set();
  for (const statement of statements) {
    const match = statement.match(expression);
    if (match && !seen.has(match[1])) {
      seen.add(match[1]);
      values.push(match[1]);
    }
  }
  return values;
}

export function inspectMigrationObjects(migrations) {
  const statements = migrations.flatMap(({ text }) => visibleSqlStatements(text));
  return {
    tables: collectMatches(statements, /^create\s+table\s+public\.([a-z_][a-z0-9_$]*)\b/i),
    routines: collectMatches(statements, /^create\s+(?:or\s+replace\s+)?function\s+public\.([a-z_][a-z0-9_$]*)\s*\(/i),
    views: collectMatches(statements, /^create\s+(?:or\s+replace\s+)?view\s+public\.([a-z_][a-z0-9_$]*)\b/i),
  };
}

function sqlLiteral(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

function sqlTextArray(values) {
  return `array[${values.map(sqlLiteral).join(", ")}]::text[]`;
}

function bundleHeader(objects) {
  const routineNames = sqlTextArray(objects.routines);
  const viewNames = sqlTextArray(objects.views);
  return `-- Travel with Abdallah: fresh production schema handoff only.\n-- Target Supabase project ref: ${PROJECT_REF}\n-- Target origin: ${PROJECT_ORIGIN}\n-- BEFORE EXECUTION, the authorized human operator must confirm in the Supabase Dashboard\n-- that SQL Editor is open for exactly the project ref above. This SQL cannot verify host or\n-- project identity from a ref in a comment. Do not execute before final owner review and a\n-- separate explicit production-apply authorization.\n--\n-- Fresh-project only: no seed.sql, demo data, TEST export, Auth users, owner profile, trips,\n-- prices, bookings, payments, policies content, or business settings are added beyond the exact\n-- migration-owned schema/configuration statements embedded below. Manual SQL Editor execution\n-- does NOT populate Supabase CLI migration history; record this handoff separately and reconcile\n-- migration history before any later CLI upgrade. Never mark migrations applied without proof.\n-- Scheduling is NOT VERIFIED by this bundle; pg_cron requires mandatory separate postflight.\n\nBEGIN;\n\nDO $fresh_production_guard$\nDECLARE\n  existing_public_tables text;\n  existing_app_views text;\n  existing_app_routines text;\nBEGIN\n  SELECT string_agg(quote_ident(c.relname), ', ' ORDER BY c.relname)\n    INTO existing_public_tables\n    FROM pg_catalog.pg_class AS c\n    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace\n   WHERE n.nspname = 'public'\n     AND c.relkind IN ('r', 'p');\n\n  SELECT string_agg(quote_ident(c.relname), ', ' ORDER BY c.relname)\n    INTO existing_app_views\n    FROM pg_catalog.pg_class AS c\n    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace\n   WHERE n.nspname = 'public'\n     AND c.relkind IN ('v', 'm')\n     AND c.relname = ANY (${viewNames});\n\n  SELECT string_agg(DISTINCT quote_ident(p.proname), ', ' ORDER BY quote_ident(p.proname))\n    INTO existing_app_routines\n    FROM pg_catalog.pg_proc AS p\n    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace\n   WHERE n.nspname = 'public'\n     AND p.proname = ANY (${routineNames});\n\n  IF existing_public_tables IS NOT NULL\n     OR existing_app_views IS NOT NULL\n     OR existing_app_routines IS NOT NULL THEN\n    RAISE EXCEPTION USING\n      ERRCODE = '55000',\n      MESSAGE = 'Fresh production guard refused schema application.',\n      DETAIL = concat_ws('; ',\n        CASE WHEN existing_public_tables IS NOT NULL THEN 'public tables: ' || existing_public_tables END,\n        CASE WHEN existing_app_views IS NOT NULL THEN 'app views: ' || existing_app_views END,\n        CASE WHEN existing_app_routines IS NOT NULL THEN 'app routines: ' || existing_app_routines END\n      ),\n      HINT = 'Use only on a fresh Supabase project. Do not drop, reset, or overwrite an existing database.';\n  END IF;\nEND\n$fresh_production_guard$;\n`;
}

function bundleFooter(objects) {
  const tableNames = sqlTextArray(objects.tables);
  const routineNames = sqlTextArray(objects.routines);
  const tableCount = objects.tables.length;
  const routineCount = objects.routines.length;
  return `\n\nCOMMIT;\n\n-- READ-ONLY POSTFLIGHT. These queries expose schema/configuration indicators only, not PII.\nSELECT\n  ${tableCount}::integer AS expected_app_tables,\n  count(*)::integer AS present_app_tables,\n  count(*) FILTER (WHERE c.relrowsecurity)::integer AS rls_enabled_app_tables\nFROM pg_catalog.pg_class AS c\nJOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace\nWHERE n.nspname = 'public'\n  AND c.relkind IN ('r', 'p')\n  AND c.relname = ANY (${tableNames});\n\nSELECT\n  ${routineCount}::integer AS expected_app_routine_names,\n  count(DISTINCT p.proname)::integer AS present_app_routine_names,\n  to_regclass('public.booking_phone_daily_limits') IS NOT NULL AS quota_guard_table_present,\n  to_regprocedure('public._admin_create_booking_internal(uuid,uuid,uuid,integer,integer,integer,uuid[],text,text,text,text,text,text,jsonb,boolean)') IS NOT NULL AS latest_booking_guard_present,\n  to_regprocedure('public.admin_record_payment(uuid,numeric,text,text,text,text,text)') IS NOT NULL AS latest_receipt_guard_present\nFROM pg_catalog.pg_proc AS p\nJOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace\nWHERE n.nspname = 'public'\n  AND p.proname = ANY (${routineNames});\n\nSELECT grantee, privilege_type, count(*)::integer AS grant_count\nFROM information_schema.role_table_grants\nWHERE table_schema = 'public'\n  AND grantee IN ('anon', 'authenticated', 'service_role')\nGROUP BY grantee, privilege_type\nORDER BY grantee, privilege_type;\n\nSELECT id, public, file_size_limit, allowed_mime_types\nFROM storage.buckets\nWHERE id IN ('public-media', 'payment-receipts')\nORDER BY id;\n\nSELECT\n  (SELECT count(*) FROM public.trips) AS trips_rows,\n  (SELECT count(*) FROM public.profiles) AS profiles_rows,\n  (SELECT count(*) FROM public.bookings) AS bookings_rows,\n  (SELECT count(*) FROM public.payments) AS payments_rows,\n  (SELECT count(*) FROM public.booking_phone_daily_limits) AS quota_rows;\n\n-- Mandatory separate live checks remain: Dashboard project identity, Supabase plan, Auth/JWT,\n-- Storage gateway and signed URLs, effective privileges through Supabase APIs, pg_cron job and\n-- executions, backups/restore, and production content. This schema handoff is not a GO decision.\n`;
}

export function buildArtifacts({ migrations, generatorBytes }) {
  if (!Array.isArray(migrations) || migrations.length === 0) {
    throw new ProductionSchemaError("NO_MIGRATIONS", "No migration files were provided.");
  }

  const normalized = migrations.map((migration) => {
    if (!SQL_FILE_PATTERN.test(migration.name)) {
      throw new ProductionSchemaError("INVALID_MIGRATION_NAME", `Unsafe migration filename: ${migration.name}`);
    }
    const bytes = Buffer.isBuffer(migration.bytes) ? migration.bytes : Buffer.from(migration.bytes);
    const text = decodeUtf8(bytes, migration.name);
    assertTransactionSafe(text, migration.name);
    return { name: migration.name, bytes, text, sha256: sha256(bytes) };
  });

  const names = normalized.map(({ name }) => name);
  const sortedNames = [...names].sort((left, right) => left.localeCompare(right, "en"));
  if (new Set(names).size !== names.length || names.some((name, index) => name !== sortedNames[index])) {
    throw new ProductionSchemaError("MIGRATION_ORDER_INVALID", "Migrations must be unique and sorted by filename.");
  }

  const objects = inspectMigrationObjects(normalized);
  if (objects.tables.length === 0 || objects.routines.length === 0) {
    throw new ProductionSchemaError("SCHEMA_OBJECTS_MISSING", "Could not identify application tables and routines.");
  }

  const chunks = [Buffer.from(bundleHeader(objects), "utf8")];
  for (const migration of normalized) {
    chunks.push(Buffer.from(
      `\n-- ============================================================================\n-- BEGIN EXACT MIGRATION: ${migration.name}\n-- source sha256: ${migration.sha256}\n-- ============================================================================\n`,
      "utf8",
    ));
    chunks.push(migration.bytes);
    chunks.push(Buffer.from(
      `\n-- ============================================================================\n-- END EXACT MIGRATION: ${migration.name}\n-- ============================================================================\n`,
      "utf8",
    ));
  }
  chunks.push(Buffer.from(bundleFooter(objects), "utf8"));
  const bundleBytes = Buffer.concat(chunks);

  const manifest = {
    formatVersion: 1,
    purpose: "Fresh Supabase production schema handoff; no seed or business data",
    project: { ref: PROJECT_REF, origin: PROJECT_ORIGIN },
    generator: { path: GENERATOR_PATH, sha256: sha256(generatorBytes) },
    migrationDirectory: MIGRATIONS_DIRECTORY,
    migrationCount: normalized.length,
    migrations: normalized.map(({ name, bytes, sha256: digest }) => ({
      file: name,
      bytes: bytes.length,
      sha256: digest,
    })),
    bundle: {
      path: BUNDLE_PATH,
      bytes: bundleBytes.length,
      sha256: sha256(bundleBytes),
    },
    deterministic: true,
  };
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  return { bundleBytes, manifestBytes, manifest, objects };
}

async function assertSafeDirectory(directory, label) {
  const stat = await lstat(directory);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new ProductionSchemaError("UNSAFE_PATH", `${label} must be a real directory, not a symlink.`);
  }
}

async function readSafeFile(file, label) {
  const stat = await lstat(file);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new ProductionSchemaError("UNSAFE_PATH", `${label} must be a regular file, not a symlink.`);
  }
  return readFile(file);
}

async function readOptionalSafeFile(file, label) {
  try {
    return await readSafeFile(file, label);
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

export async function readMigrationInputs(root = WORKSPACE_ROOT) {
  const directory = path.join(root, MIGRATIONS_DIRECTORY);
  await assertSafeDirectory(directory, MIGRATIONS_DIRECTORY);
  const entries = await readdir(directory, { withFileTypes: true });
  const sqlEntries = entries.filter((entry) => entry.name.endsWith(".sql"));
  if (sqlEntries.some((entry) => entry.isSymbolicLink() || !entry.isFile())) {
    throw new ProductionSchemaError("UNSAFE_MIGRATION_PATH", "Every migration must be a regular file, not a symlink.");
  }
  const names = sqlEntries.map((entry) => entry.name).sort((left, right) => left.localeCompare(right, "en"));
  const migrations = [];
  for (const name of names) {
    migrations.push({
      name,
      bytes: await readSafeFile(path.join(directory, name), `${MIGRATIONS_DIRECTORY}/${name}`),
    });
  }
  return migrations;
}

export async function prepareArtifacts(root = WORKSPACE_ROOT) {
  const [migrations, generatorBytes] = await Promise.all([
    readMigrationInputs(root),
    readSafeFile(path.join(root, GENERATOR_PATH), GENERATOR_PATH),
  ]);
  return buildArtifacts({ migrations, generatorBytes });
}

async function compareOutput(root, relativePath, expectedBytes) {
  const actual = await readOptionalSafeFile(path.join(root, relativePath), relativePath);
  return actual !== null && actual.equals(expectedBytes);
}

async function assertOutputTargetSafe(root, relativePath) {
  const absolute = path.join(root, relativePath);
  await assertSafeDirectory(path.dirname(absolute), path.dirname(relativePath));
  const existing = await readOptionalSafeFile(absolute, relativePath);
  return existing;
}

export async function runCli(argv, { root = WORKSPACE_ROOT, stdout = process.stdout, stderr = process.stderr } = {}) {
  try {
    const { mode } = parseArguments(argv);
    const artifacts = await prepareArtifacts(root);
    const manifestSha = sha256(artifacts.manifestBytes);

    if (mode === "write") {
      await assertOutputTargetSafe(root, BUNDLE_PATH);
      await assertOutputTargetSafe(root, MANIFEST_PATH);
      await writeFile(path.join(root, BUNDLE_PATH), artifacts.bundleBytes);
      await writeFile(path.join(root, MANIFEST_PATH), artifacts.manifestBytes);
      stdout.write(`WROTE ${BUNDLE_PATH} (${artifacts.bundleBytes.length} bytes, sha256 ${artifacts.manifest.bundle.sha256})\n`);
      stdout.write(`WROTE ${MANIFEST_PATH} (${artifacts.manifestBytes.length} bytes, sha256 ${manifestSha})\n`);
      return 0;
    }

    const [bundleMatches, manifestMatches] = await Promise.all([
      compareOutput(root, BUNDLE_PATH, artifacts.bundleBytes),
      compareOutput(root, MANIFEST_PATH, artifacts.manifestBytes),
    ]);

    if (mode === "check") {
      if (!bundleMatches || !manifestMatches) {
        throw new ProductionSchemaError(
          "GENERATED_OUTPUT_STALE",
          `Generated output mismatch: ${BUNDLE_PATH}=${bundleMatches ? "exact" : "missing/stale"}, ${MANIFEST_PATH}=${manifestMatches ? "exact" : "missing/stale"}. Run with --write only when explicitly preparing local artifacts.`,
        );
      }
      stdout.write(`CHECKED ${artifacts.manifest.migrationCount} migrations; generated outputs are exact.\n`);
      stdout.write(`BUNDLE sha256 ${artifacts.manifest.bundle.sha256}; MANIFEST sha256 ${manifestSha}.\n`);
      return 0;
    }

    stdout.write(`DRY RUN: ${artifacts.manifest.migrationCount} sorted migrations; no files written.\n`);
    stdout.write(`Expected bundle: ${artifacts.bundleBytes.length} bytes, sha256 ${artifacts.manifest.bundle.sha256}.\n`);
    stdout.write(`Expected manifest: ${artifacts.manifestBytes.length} bytes, sha256 ${manifestSha}.\n`);
    stdout.write(`Existing outputs: bundle=${bundleMatches ? "exact" : "missing/stale"}, manifest=${manifestMatches ? "exact" : "missing/stale"}.\n`);
    return 0;
  } catch (error) {
    const code = error instanceof ProductionSchemaError ? error.code : "UNEXPECTED_ERROR";
    stderr.write(`[${code}] ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

const isMain = process.argv[1]
  && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  process.exitCode = await runCli(process.argv.slice(2));
}
