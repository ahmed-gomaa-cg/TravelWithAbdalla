import test from "node:test";
import assert from "node:assert/strict";
import { read, readJson } from "./helpers.mjs";

test("engagement routes enforce the assigned roles", () => {
  assert.match(read("app/admin/(panel)/page.tsx"), /requireStaff\(\)/);
  assert.match(read("app/admin/(panel)/reviews/page.tsx"), /requireStaff\(\)/);
  assert.match(read("app/admin/(panel)/inquiries/page.tsx"), /requireOwner\(\)/);
  assert.match(read("app/admin/(panel)/reports/page.tsx"), /requireOwner\(\)/);
  assert.match(read("app/admin/(panel)/reports/export/route.ts"), /requireOwner\(\)/);
});

test("reviews keep their original comment locale and safe photo prefix", () => {
  const actions = read("lib/admin/reviews/actions.ts");
  assert.match(actions, /comment_source_locale/);
  assert.match(actions, /input\.comment_source_locale === "ar"/);
  assert.match(actions, /trips\/\$\{input\.trip_id\}\/reviews\//);
  assert.match(read("components/admin/reviews/review-manager.tsx"), /uploadAdminImage/);
  assert.match(read("components/admin/reviews/review-manager.tsx"), /trips\/\$\{draft\.trip_id\}\/reviews/);
});

test("dashboard, inquiries and reports use the approved contracts", () => {
  assert.match(read("lib/admin/dashboard/index.ts"), /admin_dashboard_summary/);
  assert.match(read("lib/admin/inquiries/actions.ts"), /role: "owner"/);
  const reports = read("lib/admin/reports/index.ts");
  for (const rpc of ["admin_report_monthly", "admin_report_top_trips", "admin_report_sources"]) assert.match(reports, new RegExp(rpc));
  assert.match(read("app/admin/(panel)/reports/export/route.ts"), /monthlyReportSheet/);
  assert.match(read("app/admin/(panel)/reports/export/route.ts"), /rightToLeft: true/);
});

test("admin dashboard and reports keep Cairo Arabic dates with Western digits", () => {
  for (const file of ["components/admin/dashboard/dashboard-home.tsx", "components/admin/reports/report-dashboard.tsx"]) {
    const source = read(file);
    assert.match(source, /ar-EG-u-nu-latn/);
    assert.match(source, /Africa\/Cairo/);
  }
});

test("engagement dictionaries provide all rendered labels", () => {
  for (const file of ["dashboard", "reviews", "inquiries", "reports"]) assert.ok(Object.keys(readJson(`messages/admin/${file}.json`)).length > 5, file);
});

test("engagement migration protects staff inquiry urgency and owner reports", () => {
  const migration = read("supabase/migrations/20261024000700_admin_engagement.sql");
  assert.match(migration, /case when public\.is_owner\(\) then/);
  assert.match(migration, /admin_dashboard_summary/);
  const sql = read("supabase/tests/11_admin_engagement.sql");
  assert.match(sql, /tap\.affected/);
  assert.match(sql, /staff cannot update inquiries/);
  assert.match(sql, /staff cannot read monthly reports/);
  assert.match(sql, /owner can update inquiry status and notes/);
});
