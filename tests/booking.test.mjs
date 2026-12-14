import test from "node:test";
import assert from "node:assert/strict";
import { bookingErrorKey, bookingInputSchema, egyptianPhone, estimatePrice, sanitizeUtm } from "../lib/booking/core.ts";
import { bookingDateLabel, buildBookingWhatsApp } from "../lib/booking/whatsapp.ts";
import { turnstilePolicy } from "../lib/booking/turnstile.ts";

test("Egyptian mobile validation accepts only the four Egyptian prefixes",()=>{
 for(const n of ["01012345678","01112345678","01212345678","01512345678"])assert.match(n,egyptianPhone);
 for(const n of ["01612345678","0101234567","+201012345678"])assert.doesNotMatch(n,egyptianPhone);
});
test("booking schema requires travelers and valid Egyptian phone",()=>{
 const base={trip_id:"00000000-0000-4000-8000-000000000001",departure_id:"00000000-0000-4000-8000-000000000002",pickup_id:"00000000-0000-4000-8000-000000000003",adults:1,children:0,free_children:0,extra_ids:[],customer_name:"A Customer",customer_phone:"01012345678",source:"website",locale:"ar"};
 assert.equal(bookingInputSchema.safeParse(base).success,true);
 assert.equal(bookingInputSchema.safeParse({...base,adults:0,customer_phone:"01612345678"}).success,false);
});
test("estimator includes free seats, per-person and per-booking extras, discount and deposit",()=>{
 assert.deepEqual(estimatePrice({adultPrice:100,childPrice:50,adults:2,children:1,freeChildren:1,pickupExtra:10,extras:[{price:5,perPerson:true},{price:20,perPerson:false}],discountPercent:10,depositPercent:25}),{subtotal:330,discount:33,total:297,deposit:74.25});
});
test("UTM sanitizer is bounded and allowlisted",()=>{
 assert.deepEqual(sanitizeUtm({utm_source:"Social",utm_campaign:"a".repeat(150),junk:"secret",utm_content:"<img>ok"}),{utm_source:"Social",utm_campaign:"a".repeat(120),utm_content:"imgok"});
});
test("Arabic booking dates keep the month name and Cairo timezone with Western digits",()=>{
 assert.equal(bookingDateLabel("2026-11-12","ar"),"12 نوفمبر 2026");
 assert.doesNotMatch(bookingDateLabel("2026-11-12","ar"),/[٠-٩]/);
});
test("WhatsApp template renders locale, currency/date data, free children and rejects missing placeholders",()=>{
 const template={key:"whatsapp.booking_request",channel:"whatsapp",body_ar:"رحلة {trip_name} في {date}: {adults} بالغ + {children} طفل، الإجمالي {total}. المرجع {ref}",body_en:"{trip_name} on {date}: {adults} adults + {children} children, total {total}; ref {ref}.",placeholders:["trip_name","date","pickup","adults","children","total","ref"]};
 const ar=buildBookingWhatsApp({phone:"+20 100 000 0000",template,locale:"ar",values:{trip_name:"رحلة",date:"١٢ نوفمبر",adults:2,children:3,total:"١٬٢٣٤",ref:"TWA-ABC234"}});
 assert.ok(ar?.startsWith("https://wa.me/201000000000?"));assert.match(decodeURIComponent(ar??""),/3 طفل/);
 const en=buildBookingWhatsApp({phone:"201000000000",template,locale:"en",values:{trip_name:"Trip",date:"12 Nov",adults:1,children:0,total:"EGP 100",ref:"TWA-ABC234"}});assert.match(decodeURIComponent(en),/EGP 100/);
 assert.equal(buildBookingWhatsApp({phone:null,template,locale:"en",values:{}}),null);
 assert.equal(buildBookingWhatsApp({phone:"201000000000",template,locale:"en",values:{trip_name:"Trip"}}),null);
});
test("Turnstile is required with Supabase, missing config fails closed, and local bypass never works on production",()=>{
 const base={configured:true,nodeEnv:"development",vercelEnv:"development",bypass:undefined,secret:"secret",siteKey:"site"};
 assert.deepEqual(turnstilePolicy({...base,secret:undefined}),{ok:false,error:"service_not_configured"});
 assert.deepEqual(turnstilePolicy({...base,siteKey:undefined}),{ok:false,error:"service_not_configured"});
 assert.deepEqual(turnstilePolicy({...base,bypass:"1",secret:undefined}),{ok:true,mode:"bypass"});
 assert.deepEqual(turnstilePolicy({...base,bypass:"1",vercelEnv:"production",secret:undefined}),{ok:false,error:"service_not_configured"});
  assert.deepEqual(turnstilePolicy({...base,bypass:"1",nodeEnv:"production",vercelEnv:undefined,secret:undefined}),{ok:false,error:"service_not_configured"});
 assert.deepEqual(turnstilePolicy({...base,configured:false,secret:undefined}),{ok:true,mode:"skip"});
});
test("error codes fail closed to localized generic booking error key",()=>{
 assert.equal(bookingErrorKey("rate_limited"),"rate_limited");assert.equal(bookingErrorKey("detail: private data"),"booking_unavailable");
});
