import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { bookingSuccessPath } from "../lib/booking/core.ts";

test("website booking success redirects to its localized private status route", () => {
  assert.equal(bookingSuccessPath("website", "ar", "TWA-ABC234"), "/booking/TWA-ABC234");
  assert.equal(bookingSuccessPath("website", "en", "TWA-ABC234"), "/en/booking/TWA-ABC234");
  assert.equal(bookingSuccessPath("whatsapp", "ar", "TWA-ABC234"), null);
});

test("booking action preserves redirect control flow after persistence", async () => {
  const source = await readFile(new URL("../lib/booking/actions.ts", import.meta.url), "utf8");
  const persist = source.indexOf('db.rpc("create_booking"');
  const grant = source.indexOf("await grantBookingView");
  const redirect = source.indexOf("if(successPath)redirect(successPath)");
  assert.ok(persist >= 0 && grant > persist && redirect > grant, "redirect must follow persistence and private-view cookie grant");
  assert.match(source, /catch\(e\)\{if\(e instanceof Error&&e\.message\.includes\("NEXT_REDIRECT"\)\)throw e;/);
});
