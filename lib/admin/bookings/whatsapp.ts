import "server-only";
import type { PaymentInstructions, PaymentProvider } from "../../payments/manual";
import { renderTemplate, templateBodyFor, validateMessageTemplate, type MessageTemplate } from "../../content/templates";
import { formatNumber, formatTime } from "../../i18n/format";
import type { AdminSource } from "../source";
import { rows } from "./repository";
import type { Booking, Catalog } from "./core";

type Setting={key:string;value_text:string|null;value_ar:string|null;value_en:string|null;value_number:number|null};
// Same manual PaymentProvider contract, but admin reads must stay on the user session.
export class AdminManualPaymentProvider implements PaymentProvider {
 private settings:Setting[];
 constructor(settings:Setting[]){this.settings=settings;}
 async getInstructions(locale:"ar"|"en"):Promise<PaymentInstructions>{const map=new Map(this.settings.map(s=>[s.key,s]));const instructions=map.get("payment.instructions");return {instapayHandle:map.get("payment.instapay_handle")?.value_text??null,walletNumber:map.get("payment.wallet_number")?.value_text??null,accountHolderName:map.get("payment.account_holder_name")?.value_text??null,instructions:{ar:instructions?.value_ar??null,en:instructions?.value_en??(locale==="en"?instructions?.value_ar??null:null)}};}
}
export function whatsappKeys(status:Booking["status"]) { return ({pending:["payment_instructions"],awaiting_payment:["payment_instructions"],confirmed:["booking_confirmed","trip_reminder"],completed:["review_request"],cancelled:["booking_cancelled"]} as const)[status]; }
export function whatsappLink(phone:string,template:MessageTemplate,locale:"ar"|"en",values:Record<string,string|number|null|undefined>) {
 if(!/^01[0125][0-9]{8}$/.test(phone))return null;
 const body=templateBodyFor(template,locale).value;if(!body.trim()||!validateMessageTemplate(template.key,body).ok)return null;
 try { const message=renderTemplate(body,Object.fromEntries(Object.entries(values).map(([key,value])=>[key,typeof value==="string"&&!value.trim()?null:value])));return `https://wa.me/20${phone.slice(1)}?text=${encodeURIComponent(message)}`; }catch{return null;}
}
export async function bookingWhatsapp(source:AdminSource,booking:Booking,catalog:Catalog) {
 const [templates,settings]=await Promise.all([rows<MessageTemplate>(source,"message_templates"),rows<Setting>(source,"site_settings")]);
 const provider=new AdminManualPaymentProvider(settings);const instructions=await provider.getInstructions(booking.locale);
 const paymentDetails=[instructions.instapayHandle,instructions.walletNumber,instructions.accountHolderName,instructions.instructions[booking.locale]].filter(Boolean).join("\n");
 const trip=catalog.trips.find(t=>t.id===booking.trip_id);const departure=catalog.departures.find(d=>d.id===booking.departure_id);const pickup=catalog.points.find(p=>p.id===booking.pickup_id);const time=catalog.pickups.find(p=>p.trip_id===booking.trip_id&&p.pickup_point_id===booking.pickup_id)?.departure_time;
 const values={customer_name:booking.customer_name,trip_name:booking.locale==="en"?(trip?.title_en||trip?.title_ar):trip?.title_ar,date:departure?new Intl.DateTimeFormat(booking.locale==="ar"?"ar-EG-u-nu-latn":"en-GB",{timeZone:"Africa/Cairo",dateStyle:"long"}).format(new Date(`${departure.departure_date}T12:00:00Z`)):null,ref:booking.ref_code,deposit_amount:formatNumber(Number(booking.deposit_amount),booking.locale),hold_hours:formatNumber(Number(settings.find(s=>s.key==="booking.seat_hold_hours")?.value_number??24),booking.locale),payment_details:paymentDetails||null,pickup:booking.locale==="en"?(pickup?.name_en||pickup?.name_ar):pickup?.name_ar,pickup_time:time?formatTime(time,booking.locale):null};
 return whatsappKeys(booking.status).map(key=>{const template=templates.find(t=>t.key===`whatsapp.${key}`&&(t as MessageTemplate&{is_active?:boolean}).is_active!==false);return {key,href:template?whatsappLink(booking.customer_phone,template,booking.locale,values):null};});
}
