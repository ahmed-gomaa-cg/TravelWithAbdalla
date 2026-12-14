import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./helpers.mjs";
test("departure create and status actions use the contracted staff RPCs",()=>{const src=readFileSync(join(root,"lib/admin/departures/actions.ts"),"utf8");assert.match(src,/admin_create_departures/);assert.match(src,/admin_set_departure_status/);assert.match(src,/capacity_below_reserved|update\(values\)/);assert.match(src,/departure_has_bookings|setDepartureStatus/);assert.match(src,/role:\s*"staff"/);});
test("Cairo calendar uses Arabic month names with Western digits",()=>{const page=readFileSync(join(root,"app/admin/(panel)/departures/page.tsx"),"utf8");assert.match(page,/Africa\/Cairo/);assert.match(page,/ar-EG-u-nu-latn/);assert.match(page,/monthlyCalendar/);assert.match(page,/DepartureManager/);assert.match(page,/trip/);assert.doesNotMatch(page,/0x0660|u-nu-arab|arabicDigits/);const component=readFileSync(join(root,"components/admin/departures/DepartureManager.tsx"),"utf8");assert.match(component,/weekdays/);assert.match(component,/manifest/);assert.match(component,/createDepartures/);assert.doesNotMatch(component,/0x0660|arabicDigits/);});
test("departure RPC returns created and skipped counts",()=>{const text=readFileSync(join(root,"components/admin/departures/DepartureManager.tsx"),"utf8");assert.match(text,/result\.data\.created/);assert.match(text,/result\.data\.skipped/);});
