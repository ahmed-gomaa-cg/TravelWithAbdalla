import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { verifyTurnstile } from "../lib/booking/turnstile.ts";
import { runReactBrowserTest, transpileBrowserModule } from "./react-browser-harness.mjs";

const base={token:"solved-token",secret:"dummy-secret",siteKey:"dummy-site-key"};
const response=(body,ok=true)=>({ok,json:async()=>body});

test("Turnstile verifier accepts a successful Siteverify response",async()=>{
 let request;
 const result=await verifyTurnstile({...base,remoteIp:"203.0.113.10",fetchImpl:async(input,init)=>{request={input,init};return response({success:true});}});
 assert.deepEqual(result,{ok:true});
 assert.equal(request.input,"https://challenges.cloudflare.com/turnstile/v0/siteverify");
 assert.equal(request.init.method,"POST");
 assert.equal(request.init.cache,"no-store");
 assert.ok(request.init.body instanceof URLSearchParams);
});

test("Turnstile verifier fails closed before fetch for missing token or configuration",async()=>{
 let calls=0;
 const fetchImpl=async()=>{calls++;return response({success:true});};
 assert.deepEqual(await verifyTurnstile({...base,token:"",fetchImpl}),{ok:false,error:"turnstile_failed",reason:"missing_token"});
 assert.deepEqual(await verifyTurnstile({...base,secret:undefined,fetchImpl}),{ok:false,error:"service_not_configured",reason:"missing_configuration"});
 assert.deepEqual(await verifyTurnstile({...base,siteKey:undefined,fetchImpl}),{ok:false,error:"service_not_configured",reason:"missing_configuration"});
 assert.equal(calls,0);
});

test("Turnstile verifier maps only documented Siteverify error codes to safe reasons",async()=>{
 const cases={
  "missing-input-secret":"siteverify_missing_input_secret",
  "invalid-input-secret":"siteverify_invalid_input_secret",
  "missing-input-response":"siteverify_missing_input_response",
  "invalid-input-response":"siteverify_invalid_input_response",
  "bad-request":"siteverify_bad_request",
  "timeout-or-duplicate":"siteverify_timeout_or_duplicate",
  "internal-error":"siteverify_internal_error",
 };
 for(const [code,reason] of Object.entries(cases)){
  const result=await verifyTurnstile({...base,fetchImpl:async()=>response({success:false,"error-codes":[code]})});
  assert.deepEqual(result,{ok:false,error:"turnstile_failed",reason});
 }
});

test("Turnstile verifier safely classifies network, HTTP, malformed, and unknown rejections",async()=>{
 assert.deepEqual(await verifyTurnstile({...base,fetchImpl:async()=>{throw new Error("private transport detail");}}),{ok:false,error:"turnstile_failed",reason:"siteverify_network_error"});
 assert.deepEqual(await verifyTurnstile({...base,fetchImpl:async()=>response({},false)}),{ok:false,error:"turnstile_failed",reason:"siteverify_http_error"});
 assert.deepEqual(await verifyTurnstile({...base,fetchImpl:async()=>({ok:true,json:async()=>{throw new Error("bad JSON");}})}),{ok:false,error:"turnstile_failed",reason:"siteverify_invalid_response"});
 assert.deepEqual(await verifyTurnstile({...base,fetchImpl:async()=>response({success:false,"error-codes":["future-private-detail"]})}),{ok:false,error:"turnstile_failed",reason:"siteverify_rejected"});
 assert.deepEqual(await verifyTurnstile({...base,fetchImpl:async()=>response({success:false})}),{ok:false,error:"turnstile_failed",reason:"siteverify_rejected"});
});

test("Turnstile token survives real React form rerenders and lifecycle events remain safe",async(t)=>{
 const result=await runReactBrowserTest({
  modules:{
   "./TurnstileWidget":transpileBrowserModule("components/site/TurnstileWidget.tsx"),
   "./BookingForm":transpileBrowserModule("components/site/BookingForm.tsx"),
   "next/script":`const React=require("react");function Script(){return null}exports.__esModule=true;exports.default=Script;`,
   "@/lib/booking/actions":`exports.submitBooking=async()=>({ok:false});`,
   "@/lib/i18n/format":`exports.formatMoney=(value)=>String(value);exports.formatNumber=(value)=>String(value);exports.formatTime=(value)=>String(value);`,
   "@/lib/analytics/events":`exports.trackAnalytics=()=>{};`,
  },
  testSource:`
   const React=require("react");
   const {createRoot}=require("react-dom/client");
   const {BookingForm}=require("./BookingForm");
   const {TurnstileWidget}=require("./TurnstileWidget");
   globalThis.IS_REACT_ACT_ENVIRONMENT=true;
   const renders=[];const resets=[];const removals=[];
   window.turnstile={
    render(element,options){const id="widget-"+(renders.length+1);renders.push({element,options,id});return id},
    reset(id){resets.push(id)},
    remove(id){removals.push(id)},
   };
   function expect(value,message){if(!value)throw new Error(message)}
   const props={tripId:"trip",tripSlug:"trip",locale:"en",currency:"EGP",departures:[
    {id:"d1",rawDate:"2026-01-01",date:"first",adult:100,child:50,discount:0,seats:3,status:"open"},
    {id:"d2",rawDate:"2026-01-02",date:"second",adult:200,child:100,discount:0,seats:3,status:"open"},
   ],pickups:[{id:"p1",name:"Pickup",time:null,extra:0}],extras:[],freeUnderAge:3,lowSeatsThreshold:2,whatsappEnabled:false,labels:{}};
   const bookingRoot=createRoot(document.getElementById("booking-root"));
   await React.act(async()=>{bookingRoot.render(React.createElement(BookingForm,props))});
   expect(renders.length===1,"booking widget did not render once");
   const bookingForm=document.querySelector("#booking-root form");
   const tokenInput=bookingForm.querySelector('input[name="turnstile_token"]');
   renders[0].options.callback("solved-token");
   expect(tokenInput.value==="solved-token","widget callback did not store the solved token");
   const date=bookingForm.querySelector('select[name="departure_id"]');
   await React.act(async()=>{date.value="d2";date.dispatchEvent(new Event("change",{bubbles:true}))});
   expect(tokenInput.value==="solved-token","date form rerender erased the solved token");
   const adults=bookingForm.querySelector('input[name="adults"]');
   await React.act(async()=>{adults.value="2";adults.dispatchEvent(new Event("change",{bubbles:true}))});
   expect(tokenInput.value==="solved-token","traveller form rerender erased the solved token");
   expect(new FormData(bookingForm).get("turnstile_token")==="solved-token","submitted FormData omitted the solved token");
   expect(new FormData(bookingForm).getAll("turnstile_token").length===1,"form contains duplicate turnstile_token fields");
   expect(renders[0].options["response-field"]===false,"implicit cf-turnstile-response field was not deliberately disabled");
   renders[0].options["expired-callback"]();
   expect(tokenInput.value==="","expiry did not clear the token");
   renders[0].options.callback("error-token");
   renders[0].options["error-callback"]();
   expect(tokenInput.value==="","widget error did not clear the token");
   await React.act(async()=>{bookingRoot.unmount()});
   expect(removals.includes("widget-1"),"booking widget was not removed on unmount");

   let failAction;
   function FailedActionHarness(){
    const [resetSignal,setResetSignal]=React.useState(null);
    failAction=()=>setResetSignal({error:"turnstile_failed"});
    return React.createElement("form",null,React.createElement(TurnstileWidget,{resetSignal}));
   }
   const widgetRoot=createRoot(document.getElementById("widget-root"));
   await React.act(async()=>{widgetRoot.render(React.createElement(FailedActionHarness))});
   expect(renders.length===2,"reset harness widget did not render once");
   const resetInput=document.querySelector('#widget-root input[name="turnstile_token"]');
   renders[1].options.callback("one-shot-token");
   expect(resetInput.value==="one-shot-token","reset harness did not store token");
   await React.act(async()=>{failAction()});
   expect(resetInput.value==="","failed action reset did not clear token");
   expect(resets.length===1&&resets[0]==="widget-2","failed action did not invoke turnstile.reset for the widget");
   await React.act(async()=>{widgetRoot.unmount()});
   expect(removals.includes("widget-2"),"reset harness widget was not removed on unmount");
  `,
 });
 if(result.skipped)t.skip(result.reason);
});

test("Turnstile widget clears and resets one-shot tokens after a failed action",async()=>{
 const [widget,booking,inquiry]=await Promise.all([
  readFile(new URL("../components/site/TurnstileWidget.tsx",import.meta.url),"utf8"),
  readFile(new URL("../components/site/BookingForm.tsx",import.meta.url),"utf8"),
  readFile(new URL("../components/site/RealInquiryForm.tsx",import.meta.url),"utf8"),
 ]);
 assert.match(widget,/"error-callback":\(\)=>setToken\(""\)/);
 assert.match(widget,/window\.turnstile\.reset\(widget\.current\)/);
 assert.match(widget,/window\.turnstile\.remove\(widget\.current\)/);
 assert.match(booking,/TurnstileWidget resetSignal=\{state\.error\?state:null\}/);
 assert.match(inquiry,/TurnstileWidget resetSignal=\{state\.error\?state:null\}/);
});
