import "server-only";
import { z } from "zod";
import { after } from "next/server";
import { adminAction, type AdminActionDependencies } from "../action";
import { createAdminSessionClient } from "../../supabase/admin-session";
import { createSchema, idSchema, notesSchema, paymentReceiptSchema, paymentSchema, paymentStatusSchema, statusSchema, validReceipt } from "./core";
import { sendBookingStatusEmail } from "./status-email";

const paths=["/admin/bookings","/admin/manifest","/admin/departures","/admin/trips","/admin/reports"];
const publicPaths=["/","/trips","/booking","/en","/en/trips","/en/booking"];
const receiptTypes:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","application/pdf":"pdf"};
const receiptLimit=5*1024*1024;

function sqlError(error:{code?:string;message?:string}) {
 const code=["invalid_transition","not_enough_seats"].find(value=>error.message?.includes(value));
 throw code?{...error,code}:error;
}
function receiptRpcError(error:{code?:string;message?:string}) {
 const message=error.message??"";
 if(error.code==="PGRST202"||(/admin_set_payment_receipt/.test(message)&&/schema cache|not find|does not exist/i.test(message))) {
  throw {...error,code:"missing_payment_receipt_migration"};
 }
 sqlError(error);
}
async function receiptFile(form:FormData) {
 const file=form.get("file");
 if(!(file instanceof File)||file.size<1||file.size>receiptLimit||!receiptTypes[file.type])throw {code:"invalid_request"};
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(!validReceipt(bytes,file.type))throw {code:"invalid_request"};
 return {file,bytes};
}

export function makeBookingMutations(getDb=createAdminSessionClient,dependencies?:AdminActionDependencies,notifyStatusChange=sendBookingStatusEmail,scheduleNotification:(task:()=>Promise<void>)=>void=task=>after(task)) {
 const base={role:"staff" as const,paths,publicPaths};
 const receiptBase={role:"staff" as const,paths:["/admin/bookings"]};
 async function invalidateBooking(db:Awaited<ReturnType<typeof getDb>>,id:string){
  const {data,error}=await db.from("bookings").select("ref_code,trips(slug)").eq("id",id).maybeSingle();if(error)throw error;
  // The action wrapper handles shared paths; specific public booking/trip pages are refreshed here.
  if(data){const {revalidatePath}=await import("next/cache");revalidatePath(`/admin/bookings/${id}`);const trip=data.trips as unknown as {slug:string}|null;for(const locale of ["","/en"]){revalidatePath(`${locale}/booking/${data.ref_code}`);if(trip?.slug)revalidatePath(`${locale}/trips/${trip.slug}`);} }
 }
 async function invalidateReceipt(bookingId:string){
  const {revalidatePath}=await import("next/cache");
  revalidatePath(`/admin/bookings/${bookingId}`);
 }
 async function uploadReceiptObject(db:Awaited<ReturnType<typeof getDb>>,bookingId:string,file:File,bytes:Uint8Array) {
  const path=`${bookingId}/${crypto.randomUUID()}.${receiptTypes[file.type]}`;
  const {error}=await db.storage.from("payment-receipts").upload(path,bytes,{contentType:file.type,upsert:false});
  if(error)throw error;
  return path;
 }
 return {
  setStatus:adminAction({...base,schema:statusSchema,handler:async v=>{const db=await getDb();const {error}=await db.rpc("admin_set_booking_status",{p_booking_id:v.id,p_to_status:v.status,p_note:v.note||null});if(error)sqlError(error);try{scheduleNotification(async()=>{try{await notifyStatusChange(db,v.id,v.status);}catch{console.warn("booking_status_email_failed");}});}catch{console.warn("booking_status_email_failed");}await invalidateBooking(db,v.id);return null;}},dependencies),
  saveNotes:adminAction({...base,schema:notesSchema,handler:async v=>{const db=await getDb();const {error}=await db.from("bookings").update({admin_notes:v.note||null}).eq("id",v.id).select("id").single();if(error)throw error;const {revalidatePath}=await import("next/cache");revalidatePath(`/admin/bookings/${v.id}`);return null;}},dependencies),
  recordPayment:adminAction({...base,schema:paymentSchema,handler:async v=>{if(v.receiptPath&&!new RegExp(`^${v.id}/[a-f0-9-]+\\.(?:jpg|png|webp|pdf)$`).test(v.receiptPath))throw {code:"invalid_request"};const db=await getDb();const {data,error}=await db.rpc("admin_record_payment",{p_booking_id:v.id,p_amount:v.amount,p_method:v.method,p_status:v.status,p_provider_ref:v.reference||null,p_receipt_path:v.receiptPath??null,p_note:v.note||null});if(error)sqlError(error);await invalidateBooking(db,v.id);return data as string;}},dependencies),
  updatePayment:adminAction({...base,schema:paymentStatusSchema,handler:async v=>{const db=await getDb();const {error}=await db.rpc("admin_update_payment_status",{p_payment_id:v.id,p_status:v.status,p_note:v.note||null});if(error)sqlError(error);const {data,error:lookupError}=await db.from("payments").select("booking_id").eq("id",v.id).single();if(lookupError)throw lookupError;await invalidateBooking(db,data.booking_id);return null;}},dependencies),
  createBooking:adminAction({...base,schema:createSchema,handler:async v=>{const db=await getDb();const {data,error}=await db.rpc("admin_create_booking",{p_trip_id:v.trip_id,p_departure_id:v.departure_id,p_pickup_id:v.pickup_id,p_adults:v.adults,p_children:v.children,p_free_children:v.free_children,p_extra_ids:v.extra_ids,p_customer_name:v.customer_name,p_customer_phone:v.customer_phone,p_customer_email:v.customer_email||null,p_notes:v.notes||null,p_source:v.source,p_locale:v.locale,p_utm:{}});if(error)sqlError(error);const result=data as {id:string;ref:string;status:string;total:number;deposit:number;hold_expires_at:string};await invalidateBooking(db,result.id);return result;}},dependencies),
  uploadReceipt:adminAction({...base,schema:paymentReceiptSchema,handler:async form=>{if(form.has("paymentId"))throw {code:"invalid_request"};const bookingId=idSchema.parse(form.get("bookingId"));const {file,bytes}=await receiptFile(form);const db=await getDb();const {data:booking,error:bookingError}=await db.from("bookings").select("id").eq("id",bookingId).single();if(bookingError||!booking)throw bookingError??{code:"invalid_request"};return uploadReceiptObject(db,bookingId,file,bytes);}},dependencies),
  attachReceipt:adminAction({...receiptBase,schema:paymentReceiptSchema,handler:async form=>{
   if(form.has("bookingId"))throw {code:"invalid_request"};
   const paymentId=idSchema.parse(form.get("paymentId"));
   const {file,bytes}=await receiptFile(form);
   const db=await getDb();
   const {data:payment,error:paymentError}=await db.from("payments").select("booking_id").eq("id",paymentId).single();
   if(paymentError||!payment)throw paymentError??{code:"invalid_request"};
   const receiptPath=await uploadReceiptObject(db,payment.booking_id,file,bytes);
   const {error:rpcError}=await db.rpc("admin_set_payment_receipt",{p_payment_id:paymentId,p_receipt_path:receiptPath});
   if(rpcError)receiptRpcError(rpcError);
   await invalidateReceipt(payment.booking_id);
   return null;
  }},dependencies),
  receiptUrl:adminAction({...receiptBase,schema:z.object({id:idSchema}),handler:async v=>{const db=await getDb();const {data,error}=await db.from("payments").select("booking_id,receipt_path").eq("id",v.id).single();if(error)throw error;if(!data.receipt_path?.startsWith(`${data.booking_id}/`))throw {code:"invalid_request"};const signed=await db.storage.from("payment-receipts").createSignedUrl(data.receipt_path,60);if(signed.error)throw signed.error;return signed.data.signedUrl;}},dependencies),
 };
}
