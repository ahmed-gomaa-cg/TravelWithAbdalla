import { z } from "zod";
import { formatCairoDateTime, formatMoney, formatNumber, formatTime } from "../../i18n/format";
import copy from "../../../messages/admin/bookings.json";

export const bookingStatuses = ["pending", "awaiting_payment", "confirmed", "completed", "cancelled"] as const;
export type BookingStatus = typeof bookingStatuses[number];
export const transitions: Record<BookingStatus, readonly BookingStatus[]> = {
 pending: ["awaiting_payment", "confirmed", "cancelled"], awaiting_payment: ["confirmed", "cancelled", "pending"], confirmed: ["completed", "cancelled"], cancelled: ["pending"], completed: [],
};
export const paymentTransitions: Record<string, readonly string[]> = { pending: ["confirmed", "failed"], confirmed: ["refunded"], failed: ["pending"], refunded: [] };
export type Trip = { id:string; slug:string; title_ar:string; title_en:string|null; price_adult:number; price_child:number; is_active:boolean };
export type Departure = { id:string; trip_id:string; departure_date:string; status:string; capacity:number; seats_reserved:number; price_adult_override:number|null; price_child_override:number|null };
export type Pickup = { trip_id:string; pickup_point_id:string; departure_time:string; extra_price:number };
export type Point = { id:string; name_ar:string; name_en:string|null };
export type Extra = { id:string; trip_id:string; name_ar:string; name_en:string|null; price:number; per_person:boolean; is_active:boolean };
export type Booking = { id:string; ref_code:string; trip_id:string; departure_id:string; pickup_id:string|null; customer_name:string; customer_phone:string; customer_email:string|null; adults:number; children:number; free_children:number; extras:Partial<Extra>[]; subtotal:number; discount:number; total:number; deposit_amount:number; paid_amount:number; status:BookingStatus; source:"phone"|"website"|"whatsapp"|"facebook"; locale:"ar"|"en"; notes:string|null; admin_notes:string|null; utm:Record<string,unknown>; hold_expires_at:string|null; created_at:string };
export type Payment = { id:string; booking_id:string; amount:number; method:keyof typeof copy.methods; status:keyof typeof copy.paymentStatuses; provider_ref:string|null; receipt_path:string|null; note:string|null; created_at:string; recorded_by:string|null };
export type BookingEvent = { id:string; booking_id:string; event_type:string; from_status:BookingStatus|null; to_status:BookingStatus|null; note:string|null; actor_id:string|null; created_at:string };
export type Catalog = { trips:Trip[]; departures:Departure[]; pickups:Pickup[]; points:Point[]; extras:Extra[] };
export const idSchema = z.string().uuid();
const note = z.string().trim().max(2000).optional().default("");
export const statusSchema = z.object({ id:idSchema, status:z.enum(bookingStatuses), note });
export const notesSchema = z.object({ id:idSchema, note });
export const paymentSchema = z.object({ id:idSchema, amount:z.coerce.number().positive().max(99999999), method:z.enum(["instapay","wallet","cash"]), status:z.enum(["pending","confirmed","failed","refunded"]), reference:z.string().trim().max(200).optional().default(""), note, receiptPath:z.string().max(500).nullable().optional() });
export const paymentStatusSchema = z.object({ id:idSchema, status:z.enum(["pending","confirmed","failed","refunded"]), note });
export const paymentReceiptSchema = z.instanceof(FormData);
export const createSchema = z.object({ trip_id:idSchema, departure_id:idSchema, pickup_id:idSchema.nullable(), adults:z.coerce.number().int().min(0).max(100), children:z.coerce.number().int().min(0).max(100), free_children:z.coerce.number().int().min(0).max(100), extra_ids:z.array(idSchema).max(50), customer_name:z.string().trim().min(2).max(120), customer_phone:z.string().regex(/^01[0125][0-9]{8}$/), customer_email:z.union([z.email(),z.literal("")]).optional(), notes:note, source:z.enum(["phone","facebook","whatsapp","website"]), locale:z.enum(["ar","en"]) }).refine(v=>v.adults+v.children+v.free_children>0);
export function eventNote(note:string|null) { if(note==="booking created")return copy.events.booking_created;if(note==="Automatically cancelled: booking hold expired")return copy.autoExpired;if(note==="Automatically completed: trip end date passed")return copy.autoCompleted;return note; }
export function money(value:number) { return formatMoney(Number(value),"ar",copy.currency); }
export function number(value:number) { return formatNumber(Number(value),"ar"); }
export function date(value:string|null, time=false) { if(!value) return copy.unknown; const input=new Date(value.length===10?`${value}T12:00:00Z`:value); return time?formatCairoDateTime(input,"ar"):new Intl.DateTimeFormat("ar-EG-u-nu-latn",{timeZone:"Africa/Cairo",dateStyle:"medium"}).format(input); }
export function clock(value:string|null) { return value?formatTime(value,"ar"):copy.unknown; }
export function cairoToday(now=new Date()) { return new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"}).format(now); }
export function expiring(booking:Booking, now=Date.now()) { return ["pending","awaiting_payment"].includes(booking.status) && !!booking.hold_expires_at && new Date(booking.hold_expires_at).getTime()<=now+6*3600000; }
export type Filters = { q?:string; status?:string; trip?:string; departure?:string; source?:string; page?:string };
export function filterBookings(rows:Booking[], catalog:Catalog, filters:Filters) {
 const query=(filters.q??"").trim().toLocaleLowerCase();
 const base=rows.filter(b=>(!query||[b.ref_code,b.customer_name,b.customer_phone].some(v=>v.toLocaleLowerCase().includes(query)))&&(!filters.trip||b.trip_id===filters.trip)&&(!filters.source||b.source===filters.source)&&(!filters.departure||catalog.departures.find(d=>d.id===b.departure_id)?.departure_date===filters.departure));
 const counts=Object.fromEntries(bookingStatuses.map(s=>[s,base.filter(b=>b.status===s).length])) as Record<BookingStatus,number>;
 const filtered=base.filter(b=>!filters.status||b.status===filters.status).sort((a,b)=>b.created_at.localeCompare(a.created_at));
 const pages=Math.max(1,Math.ceil(filtered.length/10)); const page=Math.min(pages,Math.max(1,Math.floor(Number(filters.page)||1)));
 return {rows:filtered.slice((page-1)*10,page*10),counts,page,pages,total:filtered.length};
}
export function pageHref(filters:Filters,page:number) { const params=new URLSearchParams(); for(const [key,value] of Object.entries({...filters,page:String(page)})) if(value) params.set(key,value); return `?${params}`; }
export function estimatePrice(trip:Trip|undefined,departure:Departure|undefined,pickup:Pickup|undefined,extras:Extra[],adults:number,children:number,free:number) { const count=adults+children+free; return (departure?.price_adult_override??trip?.price_adult??0)*adults+(departure?.price_child_override??trip?.price_child??0)*children+Number(pickup?.extra_price??0)*count+extras.reduce((sum,e)=>sum+Number(e.price)*(e.per_person?count:1),0); }
export function validReceipt(bytes:Uint8Array,mime:string) { if(mime==="application/pdf")return String.fromCharCode(...bytes.slice(0,5))==="%PDF-"; if(mime==="image/jpeg")return bytes[0]===255&&bytes[1]===216&&bytes[2]===255; if(mime==="image/png")return bytes.slice(0,8).join(",")==="137,80,78,71,13,10,26,10"; if(mime==="image/webp")return String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP"; return false; }
