import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";

const { loadEnvConfig } = nextEnv;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const applyFlag = "--apply-to-test-supabase";
const applying = process.argv.includes(applyFlag);
const extraArgs = process.argv.slice(2).filter((arg) => arg !== applyFlag);
if (extraArgs.length || process.argv.filter((arg) => arg === applyFlag).length > 1) {
  console.error(`Usage: node scripts/apply-trip-digit-updates.mjs [${applyFlag}]`);
  process.exit(2);
}

loadEnvConfig(root, true, { info() {}, error() {} });
const required = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];
for (const name of required) if (!process.env[name]?.trim()) throw new Error(`Missing required environment variable: ${name}`);

const url = process.env.NEXT_PUBLIC_SUPABASE_URL.trim();
const expectedHost = "yeoldqraolbecekrxvfs.supabase.co";
if (new URL(url).hostname !== expectedHost) throw new Error(`Refusing unexpected Supabase project host; expected TEST project ${expectedHost}`);
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY.trim(), options);
const anon = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY.trim(), options);

const scalarChanges = [
  { id: "a4000000-0000-4000-8000-000000000001", slug: "fayoum-wadi-el-rayan-day-use", field: "duration_label_ar", old: "يوم واحد (حوالي ١٢ ساعة)", next: "يوم واحد (حوالي 12 ساعة)" },
  { id: "a4000000-0000-4000-8000-000000000002", slug: "fayoum-tunis-village-qarun-day-use", field: "duration_label_ar", old: "يوم واحد (حوالي ١١ ساعة)", next: "يوم واحد (حوالي 11 ساعة)" },
  { id: "a4000000-0000-4000-8000-000000000003", slug: "ain-sokhna-yacht-day", field: "duration_label_ar", old: "يوم واحد (حوالي ١٢ ساعة)", next: "يوم واحد (حوالي 12 ساعة)" },
  { id: "a4000000-0000-4000-8000-000000000005", slug: "hurghada-3-nights-stay-package", field: "title_ar", old: "باقة إقامة الغردقة ٣ ليالٍ", next: "باقة إقامة الغردقة 3 ليالٍ" },
  { id: "a4000000-0000-4000-8000-000000000005", slug: "hurghada-3-nights-stay-package", field: "duration_label_ar", old: "٤ أيام و٣ ليالٍ", next: "4 أيام و3 ليالٍ" },
  { id: "a4000000-0000-4000-8000-000000000005", slug: "hurghada-3-nights-stay-package", field: "seo_title_ar", old: "باقة إقامة الغردقة ٣ ليالٍ", next: "باقة إقامة الغردقة 3 ليالٍ" },
  { id: "a4000000-0000-4000-8000-000000000005", slug: "hurghada-3-nights-stay-package", field: "seo_description_ar", old: "باقة إقامة ٤ أيام و٣ ليالٍ في الغردقة مع المواصلات.", next: "باقة إقامة 4 أيام و3 ليالٍ في الغردقة مع المواصلات." },
  { id: "a4000000-0000-4000-8000-000000000006", slug: "hurghada-boat-snorkeling-day", field: "duration_label_ar", old: "يوم واحد (حوالي ٧ ساعات)", next: "يوم واحد (حوالي 7 ساعات)" },
  { id: "a4000000-0000-4000-8000-000000000007", slug: "giza-pyramids-sphinx-day-tour", field: "duration_label_ar", old: "يوم واحد (حوالي ٦ ساعات)", next: "يوم واحد (حوالي 6 ساعات)" },
  { id: "a4000000-0000-4000-8000-000000000008", slug: "saqqara-memphis-day-tour", field: "duration_label_ar", old: "يوم واحد (حوالي ٧ ساعات)", next: "يوم واحد (حوالي 7 ساعات)" },
];
const arrayChange = {
  id: "a4000000-0000-4000-8000-000000000005",
  slug: "hurghada-3-nights-stay-package",
  field: "includes_ar",
  oldItem: "إقامة ٣ ليالٍ",
  nextItem: "إقامة 3 ليالٍ",
};
const ids = [...new Set([...scalarChanges.map((change) => change.id), arrayChange.id])];
const label = (change) => `${change.slug}.${change.field}`;
const fail = (context, error) => { throw new Error(`${context}: ${error?.code ?? "query_failed"} ${error?.message ?? "unknown error"}`); };

function postgresTextArray(values) {
  return `{${values.map((value) => `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`).join(",")}}`;
}

async function readFullRows(client, context) {
  const { data, error } = await client.from("trips").select("*").in("id", ids).order("id");
  if (error) fail(context, error);
  return data ?? [];
}

function inspect(rows) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length) throw new Error(`Preflight stopped: ${missing.length} documented trip row(s) are not readable`);
  const conflicts = [];
  const scalarStates = scalarChanges.map((change) => {
    const row = byId.get(change.id);
    if (row.slug !== change.slug) conflicts.push(`${label(change)} slug mismatch`);
    const state = row[change.field] === change.old ? "pending" : row[change.field] === change.next ? "already-applied" : "conflict";
    if (state === "conflict") conflicts.push(`${label(change)} changed from both documented values`);
    return { ...change, state };
  });
  const row = byId.get(arrayChange.id);
  if (row.slug !== arrayChange.slug) conflicts.push(`${label(arrayChange)} slug mismatch`);
  if (!Array.isArray(row[arrayChange.field])) conflicts.push(`${label(arrayChange)} is not an array`);
  const current = Array.isArray(row[arrayChange.field]) ? [...row[arrayChange.field]] : [];
  const oldCount = current.filter((item) => item === arrayChange.oldItem).length;
  const nextCount = current.filter((item) => item === arrayChange.nextItem).length;
  const arrayState = oldCount === 1 && nextCount === 0 ? "pending" : oldCount === 0 && nextCount === 1 ? "already-applied" : "conflict";
  if (arrayState === "conflict") conflicts.push(`${label(arrayChange)} does not contain exactly one documented old or new element`);
  return {
    scalarStates,
    arrayState: { ...arrayChange, state: arrayState, oldArray: current, nextArray: current.map((item) => item === arrayChange.oldItem ? arrayChange.nextItem : item) },
    conflicts,
  };
}

async function arrayFilterIsSafe(change) {
  if (change.state !== "pending") return true;
  const literal = postgresTextArray(change.oldArray);
  const { data, error } = await service.from("trips").select("id").eq("id", change.id).eq("slug", change.slug).filter(change.field, "eq", literal);
  return !error && data?.length === 1;
}

function verify(rows, context) {
  const state = inspect(rows);
  const incomplete = [...state.scalarStates.filter((change) => change.state !== "already-applied"), ...(state.arrayState.state === "already-applied" ? [] : [state.arrayState])];
  if (state.conflicts.length || incomplete.length) throw new Error(`${context} failed: ${state.conflicts.length} conflict(s), ${incomplete.length} incomplete update(s)`);
}

const before = await readFullRows(service, "Service-role preflight read failed");
const plan = inspect(before);
if (plan.conflicts.length) {
  for (const conflict of plan.conflicts) console.error(`CONFLICT: ${conflict}`);
  throw new Error(`Preflight stopped before writes with ${plan.conflicts.length} conflict(s)`);
}
const arraySafe = await arrayFilterIsSafe(plan.arrayState);
const pendingScalars = plan.scalarStates.filter((change) => change.state === "pending");
const already = plan.scalarStates.filter((change) => change.state === "already-applied").length + (plan.arrayState.state === "already-applied" ? 1 : 0);
console.log(`${applying ? "APPLY" : "DRY-RUN"}: ${pendingScalars.length + (plan.arrayState.state === "pending" && arraySafe ? 1 : 0)} ready, ${already} already applied, ${plan.arrayState.state === "pending" && !arraySafe ? 1 : 0} array update pending as unsafe`);
if (!applying) {
  console.log(`No writes performed. Use ${applyFlag} only for the approved TEST update.`);
  process.exit(0);
}

let applied = 0;
for (const change of pendingScalars) {
  const { data, error } = await service.from("trips").update({ [change.field]: change.next }).eq("id", change.id).eq("slug", change.slug).eq(change.field, change.old).select("id");
  if (error) fail(`CAS update failed for ${label(change)}`, error);
  if (data?.length !== 1) throw new Error(`CAS update stopped for ${label(change)}: expected 1 row, received ${data?.length ?? 0}`);
  applied += 1;
}
if (plan.arrayState.state === "pending" && arraySafe) {
  const change = plan.arrayState;
  const { data, error } = await service.from("trips").update({ [change.field]: change.nextArray }).eq("id", change.id).eq("slug", change.slug).filter(change.field, "eq", postgresTextArray(change.oldArray)).select("id");
  if (error) fail(`CAS update failed for ${label(change)}`, error);
  if (data?.length !== 1) throw new Error(`CAS update stopped for ${label(change)}: expected 1 row, received ${data?.length ?? 0}`);
  applied += 1;
}

const serviceAfter = await readFullRows(service, "Service-role verification read failed");
if (arraySafe || plan.arrayState.state === "already-applied") verify(serviceAfter, "Service-role full-row verification");
else {
  const scalarVerification = inspect(serviceAfter);
  if (scalarVerification.scalarStates.some((change) => change.state !== "already-applied")) throw new Error("Service-role scalar verification failed");
}
const anonAfter = await readFullRows(anon, "Anon public verification read failed");
if (arraySafe || plan.arrayState.state === "already-applied") verify(anonAfter, "Anon public verification");
else {
  const anonVerification = inspect(anonAfter);
  if (anonVerification.scalarStates.some((change) => change.state !== "already-applied")) throw new Error("Anon public scalar verification failed");
}
console.log(`DONE: ${applied} applied now, ${already} idempotently skipped, ${arraySafe ? 0 : 1} pending; service and anon verified ${serviceAfter.length}/${anonAfter.length} full rows.`);
