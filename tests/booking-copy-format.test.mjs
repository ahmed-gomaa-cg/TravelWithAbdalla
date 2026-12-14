import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ar from "../messages/ar.json" with { type: "json" };
import en from "../messages/en.json" with { type: "json" };
import { formatMoney, formatNumber } from "../lib/i18n/format.ts";

const formFiles=["components/site/BookingForm.tsx","components/site/BookingLookup.tsx","components/site/RealInquiryForm.tsx"];
test("every booking and inquiry form label exists in both locales without key-name fallback",async()=>{
 const keys=new Set();
 for(const path of formFiles){
  const source=await readFile(new URL(`../${path}`,import.meta.url),"utf8");
  for(const match of source.matchAll(/(?:label|textFor)\("([A-Za-z0-9_]+)"\)|labels\.([A-Za-z0-9_]+)/g))keys.add(match[1]??match[2]);
  assert.doesNotMatch(source,/labels\[(?:name|k)\]\s*\?\?\s*(?:name|k)/,`${path} must not expose missing translation keys`);
 }
 const dynamicKeys=["service_not_connected","service_not_configured","turnstile_failed","not_enough_seats","rate_limited","departure_closed","invalid_pickup","invalid_extra","invalid_phone","invalid_request","booking_unavailable","bookingNotFound","awaiting_payment","pending","confirmed","completed","cancelled","inquirySuccess","estimateDemoNote","estimateServerNote"];
 for(const key of [...keys,...dynamicKeys])for(const messages of [ar.Site,en.Site])assert.equal(typeof messages[key],"string",`missing Site.${key}`);
 assert.ok(keys.has("adults"),"adult-count label must be covered");
});

test("Arabic and English use Western digits in the shared number formatter",()=>{
 assert.equal(formatMoney(1250,"ar","جنيه"),"1,250 جنيه");
 assert.equal(formatMoney(1250,"en","EGP"),"1,250 EGP");
 assert.equal(formatNumber(4,"ar"),"4");
 assert.equal(formatNumber(1234.5,"ar"),"1,234.5");
});

test("booking and inquiry email subjects are localized for both languages",async()=>{
 for(const messages of [ar.Site,en.Site])for(const key of ["emailBookingAdminSubject","emailBookingCustomerSubject","emailInquirySubject"])assert.equal(typeof messages[key],"string",`missing Site.${key}`);
 const actions=await readFile(new URL("../lib/booking/actions.ts",import.meta.url),"utf8");
 assert.match(actions,/messages\.emailBookingAdminSubject/);assert.match(actions,/messages\.emailBookingCustomerSubject/);assert.match(actions,/messages\.emailInquirySubject/);
 assert.doesNotMatch(actions,/deliverEmail\([^\n]*"(?:Booking|New contact request)/);
});

test("live lookup copy is neutral and DEMO lookup has a separate notice",async()=>{
 assert.match(ar.Site.statusNote,/أدخل رقم الحجز/);assert.match(en.Site.statusNote,/Enter your booking reference/);
 assert.match(ar.Site.bookingNotConnected,/DEMO/);assert.match(en.Site.bookingNotConnected,/DEMO/);
 assert.equal(ar.Site.book,"احجز الآن");assert.equal(en.Site.book,"Book now");
 const registry=JSON.parse(await readFile(new URL("../lib/content/settings-registry.json",import.meta.url),"utf8"));const book=registry.find(row=>row.key==="ui_copy.site.book");
 assert.equal(book.label.ar,ar.Site.book);assert.equal(book.label.en,en.Site.book);
 for(const [registryKey,messageKey] of [["booking_note","bookingNote"],["form_note","formNote"],["status_note","statusNote"]]){const row=registry.find(item=>item.key===`ui_copy.site.${registryKey}`);assert.equal(row.label.ar,ar.Site[messageKey]);assert.equal(row.label.en,en.Site[messageKey]);}
});
