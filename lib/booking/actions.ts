"use server";
import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServiceRoleClient, SupabaseNotConfiguredError } from "@/lib/supabase/server";
import { hasAnySupabaseConfig, readPublicSupabaseConfig } from "@/lib/env/schema";
import { resolveSettings, getTextSetting } from "@/lib/content/settings";
import { renderTemplate, templateBodyFor, validateMessageTemplate, type MessageTemplate } from "@/lib/content/templates";
import { bookingInputSchema, bookingErrorKey, bookingSuccessPath, inquiryInputSchema, sanitizeUtm } from "./core";
import { turnstilePolicy, verifyTurnstile } from "./turnstile";
import { notifyAllBestEffort, returnAfterBestEffort } from "./notifications";
import { ManualPaymentProvider } from "@/lib/payments/manual";
import { bookingDateLabel, buildBookingWhatsApp } from "./whatsapp";
import { formatNumber } from "@/lib/i18n/format";
import { deliverEmail } from "@/lib/email/delivery";
import arMessages from "@/messages/ar.json";
import enMessages from "@/messages/en.json";

async function verifyRequestTurnstile(token:string|undefined,ip:string|null){
 const policy=turnstilePolicy({configured:hasAnySupabaseConfig(process.env),nodeEnv:process.env.NODE_ENV,vercelEnv:process.env.VERCEL_ENV,bypass:process.env.TURNSTILE_BYPASS_FOR_LOCAL_TESTING,secret:process.env.TURNSTILE_SECRET_KEY,siteKey:process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY});
 if(!policy.ok){console.warn("turnstile_verification_failed","missing_configuration");return policy;}
 if(policy.mode!=="verify")return {ok:true as const};
 const result=await verifyTurnstile({token,secret:process.env.TURNSTILE_SECRET_KEY,siteKey:process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,remoteIp:ip});
 if(!result.ok)console.warn("turnstile_verification_failed",result.reason);
 return result;
}
export async function submitBooking(_previous:{ok?:boolean;ref?:string;error?:string;whatsapp?:string|null},form:FormData):Promise<{ok:boolean;ref?:string;whatsapp?:string|null;error?:string}>{
 const raw=Object.fromEntries(form.entries());const parsed=bookingInputSchema.safeParse({...raw,extra_ids:form.getAll("extra_ids")});
 if(!parsed.success)return {ok:false,error:"invalid_request"};
 const input=parsed.data;const head=await headers();const ts=await verifyRequestTurnstile(input.turnstile_token,head.get("x-forwarded-for")?.split(",")[0]??null);if(!ts.ok)return {ok:false,error:ts.error};
 try{
  const db=createServiceRoleClient();const {data,error}=await db.rpc("create_booking",{p_trip_id:input.trip_id,p_departure_id:input.departure_id,p_pickup_id:input.pickup_id||null,p_adults:input.adults,p_children:input.children,p_free_children:input.free_children,p_extra_ids:input.extra_ids,p_customer_name:input.customer_name,p_customer_phone:input.customer_phone,p_customer_email:input.customer_email||null,p_notes:input.notes||null,p_source:input.source,p_locale:input.locale,p_utm:sanitizeUtm(Object.fromEntries(new URLSearchParams(head.get("referer")?.split("?")[1]??"")))});
  if(error||!data)return {ok:false,error:bookingErrorKey(error?.message?.split("\n")[0]??"booking_unavailable")};
  const booking=data as {ref:string;total:number;deposit:number};await grantBookingView(booking.ref,input.customer_phone);
  const whatsapp=input.source==="whatsapp"?await whatsappLink(input,booking):null;
  
  const result=await returnAfterBestEffort({ok:true,ref:booking.ref,whatsapp},[()=>sendBookingEmails(db,input,booking)]);const successPath=bookingSuccessPath(input.source,input.locale,booking.ref);if(successPath)redirect(successPath);return result;
 }catch(e){if(e instanceof Error&&e.message.includes("NEXT_REDIRECT"))throw e;return {ok:false,error:e instanceof SupabaseNotConfiguredError?"service_not_connected":"booking_unavailable"};}
}
async function grantBookingView(ref:string,phone:string){const key=process.env.BOOKING_VIEW_SECRET;if(!key)return;const value=`${ref}.${phone}.${Date.now()+10*60*1000}`;const sig=createHmac("sha256",key).update(value).digest("hex");(await cookies()).set("twa_booking_view",`${value}.${sig}`,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:600});}
export async function checkBookingView(cookie:string){const key=process.env.BOOKING_VIEW_SECRET;if(!key)return null;const parts=cookie.split(".");if(parts.length!==4)return null;const [ref,phone,expiry,sig]=parts;const data=`${ref}.${phone}.${expiry}`;const expected=createHmac("sha256",key).update(data).digest("hex");if(!/^TWA-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(ref)||!/^01[0125]\d{8}$/.test(phone)||Number(expiry)<Date.now()||sig.length!==expected.length||!timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))return null;return {ref,phone};}
export async function submitBookingLookup(_previous:{ok?:boolean;error?:string;booking?:Record<string,unknown>},form:FormData):Promise<{ok:boolean;error?:string;booking?:Record<string,unknown>}>{
 const ref=String(form.get("ref")??"").trim().toUpperCase(),phone=String(form.get("phone")??"").trim(),locale=form.get("locale")==="en"?"en":"ar";
 if(!/^TWA-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(ref)||!/^01[0125]\d{8}$/.test(phone))return {ok:false,error:"bookingNotFound"};
 if(!readPublicSupabaseConfig(process.env).configured)return {ok:false,error:"service_not_connected"};
 try{const db=createServiceRoleClient();const {data,error}=await db.rpc("lookup_booking",{p_ref:ref,p_phone:phone});if(error||!data)return {ok:false,error:"bookingNotFound"};await grantBookingView(ref,phone);if(process.env.BOOKING_VIEW_SECRET)redirect(`${locale==="en"?"/en":""}/booking/${ref}`);const b=data as {status:string;trip_id:string;departure_id:string;pickup_id:string|null;adults:number;children:number;free_children:number;total:number;deposit:number;paid:number;hold_expires_at:string|null};const [{data:trip},{data:departure},{data:pickup}]=await Promise.all([db.from("trips").select("title_ar,title_en").eq("id",b.trip_id).maybeSingle(),db.from("trip_departures").select("departure_date").eq("id",b.departure_id).maybeSingle(),b.pickup_id?db.from("pickup_points").select("name_ar,name_en").eq("id",b.pickup_id).maybeSingle():Promise.resolve({data:null})]);const tripName=trip?((locale==="en"?trip.title_en:trip.title_ar)||trip.title_ar):"";const pickupName=pickup?((locale==="en"?pickup.name_en:pickup.name_ar)||pickup.name_ar):(locale==="en"?enMessages.Site.localPickup:arMessages.Site.localPickup);const date=departure?bookingDateLabel(departure.departure_date,locale):"";const payment=b.status==="awaiting_payment"?await new ManualPaymentProvider().getInstructions(locale):null;return {ok:true,booking:{ref,status:b.status,adults:b.adults,children:b.children,free_children:b.free_children,total:b.total,deposit:b.deposit,paid:b.paid,hold_expires_at:b.hold_expires_at,tripName,date,pickupName,payment}};}catch(e){if(e instanceof Error&&e.message.includes("NEXT_REDIRECT"))throw e;return {ok:false,error:"bookingNotFound"};}
}
export async function submitInquiry(_previous:{ok?:boolean;error?:string;id?:string},form:FormData):Promise<{ok:boolean;error?:string;id?:string}>{
 const parsed=inquiryInputSchema.safeParse(Object.fromEntries(form.entries()));if(!parsed.success)return {ok:false,error:"invalid_request"};const h=await headers();const ts=await verifyRequestTurnstile(parsed.data.turnstile_token,h.get("x-forwarded-for")?.split(",")[0]??null);if(!ts.ok)return {ok:false,error:ts.error};
 try{const db=createServiceRoleClient();const v=parsed.data;const {data,error}=await db.rpc("create_inquiry",{p_kind:v.kind,p_name:v.name,p_phone:v.phone??null,p_email:v.email||null,p_organization:v.organization??null,p_people:v.people??null,p_date:v.date||null,p_trip:null,p_message:v.message,p_locale:v.locale});if(error)return {ok:false,error:bookingErrorKey(error.message.split("\n")[0])};return returnAfterBestEffort({ok:true,id:data},[()=>sendInquiryEmail(db,v)]);}catch{return {ok:false,error:"service_not_connected"};}
}
async function whatsappLink(i:ReturnType<typeof bookingInputSchema.parse>,booking:{ref:string;total:number;deposit:number}){
 try{
  const db=createServiceRoleClient();const [{data:settings},{data:row},{data:trip},{data:dep},{data:pickup}] = await Promise.all([
   db.from("site_settings").select("key,value_type,value_text,value_ar,value_en,value_number,value_boolean,value_media_id,is_public,label_ar,label_en,help_ar,help_en,group_key,sort_order").eq("key","contact.whatsapp_number"),
   db.from("message_templates").select("key,channel,body_ar,body_en,placeholders").eq("key","whatsapp.booking_request").eq("is_active",true).maybeSingle(),
   db.from("trips").select("title_ar,title_en").eq("id",i.trip_id).single(),db.from("trip_departures").select("departure_date").eq("id",i.departure_id).single(),i.pickup_id?db.from("pickup_points").select("name_ar,name_en").eq("id",i.pickup_id).single():Promise.resolve({data:null})
  ]);
  if(!row||!trip||!dep)return null;const phone=getTextSetting(resolveSettings(settings??[]),"contact.whatsapp_number");
  const template=row as MessageTemplate;const date=bookingDateLabel(dep.departure_date,i.locale);const tripName=(i.locale==="en"?trip.title_en:trip.title_ar)||trip.title_ar;const pickupName=pickup?((i.locale==="en"?pickup.name_en:pickup.name_ar)||pickup.name_ar):(i.locale==="en"?enMessages.Site.localPickup:arMessages.Site.localPickup);
  return buildBookingWhatsApp({phone,template,locale:i.locale,values:{trip_name:tripName,date,pickup:pickupName,adults:formatNumber(i.adults,i.locale),children:formatNumber(i.children+i.free_children,i.locale),total:formatNumber(booking.total,i.locale),ref:booking.ref}});
 }catch{return null;}
}
async function template(db:ReturnType<typeof createServiceRoleClient>,key:string):Promise<MessageTemplate|null>{const {data}=await db.from("message_templates").select("key,channel,body_ar,body_en,placeholders").eq("key",key).eq("is_active",true).maybeSingle();if(!data)return null;const t=data as MessageTemplate;if(!validateMessageTemplate(key,t.body_ar).ok||t.body_en&&!validateMessageTemplate(key,t.body_en).ok)return null;return t;}
async function sendBookingEmails(db:ReturnType<typeof createServiceRoleClient>,i:ReturnType<typeof bookingInputSchema.parse>,b:{ref:string;total:number;deposit:number}){
 try{const [{data:settings},{data:trip},{data:dep},{data:pickup},adminTemplate,customerTemplate]=await Promise.all([db.from("site_settings").select("key,value_type,value_text,value_ar,value_en,value_number,value_boolean,value_media_id,is_public,label_ar,label_en,help_ar,help_en,group_key,sort_order").in("key",["notifications.admin_email"]),db.from("trips").select("title_ar,title_en").eq("id",i.trip_id).single(),db.from("trip_departures").select("departure_date").eq("id",i.departure_id).single(),i.pickup_id?db.from("pickup_points").select("name_ar,name_en").eq("id",i.pickup_id).single():Promise.resolve({data:null}),template(db,"email.booking_new_admin"),i.customer_email?template(db,"email.booking_received_customer"):Promise.resolve(null)]);
  const to=getTextSetting(resolveSettings(settings??[]),"notifications.admin_email");const date=dep?bookingDateLabel(dep.departure_date,i.locale):"";const name=(i.locale==="en"?trip?.title_en:trip?.title_ar)||trip?.title_ar||"";const pickupName=(i.locale==="en"?pickup?.name_en:pickup?.name_ar)||pickup?.name_ar||"";const values={ref:b.ref,trip_name:name,date,pickup:pickupName,customer_name:i.customer_name,phone:i.customer_phone,email:i.customer_email||"",adults:formatNumber(i.adults,i.locale),children:formatNumber(i.children,i.locale),free_children:formatNumber(i.free_children,i.locale),total:formatNumber(b.total,i.locale),deposit:formatNumber(b.deposit,i.locale),source:i.source};
  const messages=i.locale==="ar"?arMessages.Site:enMessages.Site;const tasks:Array<()=>Promise<unknown>>=[];const customerEmail=i.customer_email;if(to&&adminTemplate)tasks.push(()=>deliverEmail(to,messages.emailBookingAdminSubject.replace("{ref}",b.ref),renderTemplate(templateBodyFor(adminTemplate,i.locale).value,values)));if(customerEmail&&customerTemplate)tasks.push(()=>deliverEmail(customerEmail,messages.emailBookingCustomerSubject.replace("{ref}",b.ref),renderTemplate(templateBodyFor(customerTemplate,i.locale).value,values)));await notifyAllBestEffort(tasks);
 }catch{console.warn("booking_email_failed");}
}
async function sendInquiryEmail(db:ReturnType<typeof createServiceRoleClient>,v:ReturnType<typeof inquiryInputSchema.parse>){try{const [{data:settings},t]=await Promise.all([db.from("site_settings").select("key,value_type,value_text,value_ar,value_en,value_number,value_boolean,value_media_id,is_public,label_ar,label_en,help_ar,help_en,group_key,sort_order").eq("key","notifications.admin_email"),template(db,"email.inquiry_new_admin")]);const to=getTextSetting(resolveSettings(settings??[]),"notifications.admin_email");if(to&&t){const messages=v.locale==="ar"?arMessages.Site:enMessages.Site;await notifyAllBestEffort([()=>deliverEmail(to,messages.emailInquirySubject,renderTemplate(templateBodyFor(t,v.locale).value,{kind:v.kind,name:v.name,phone:v.phone||"",email:v.email||"",organization:v.organization||"",people:v.people===undefined?"":formatNumber(v.people,v.locale),date:v.date||"",message:v.message}))]);}}catch{console.warn("inquiry_email_failed");}}
