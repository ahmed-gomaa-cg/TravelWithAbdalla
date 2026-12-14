import type { Booking, BookingEvent, Catalog, Payment } from "../bookings/core";
import copy from "../../../messages/admin/bookings.json";
import { formatNumber } from "../../i18n/format";

export function bookingFixtures(catalog:Catalog, shared:readonly Partial<Booking>[]) {
 const trip=catalog.trips[0];
 const departure=catalog.departures.find(d=>d.trip_id===trip?.id);
 if(!trip||!departure) return {bookings:[] as Booking[],payments:[] as Payment[],events:[] as BookingEvent[]};
 const points=catalog.pickups.filter(p=>p.trip_id===trip.id);
 const statuses=["pending","awaiting_payment","confirmed","completed","cancelled"] as const;
 const bookings:Booking[]=Array.from({length:16},(_,i)=>({
  id:`b0000000-0000-4000-8000-${String(i+1).padStart(12,"0")}`,ref_code:shared[i]?.ref_code??`TWA-DEMO${String(i+1).padStart(2,"0")}`,
  trip_id:trip.id,departure_id:departure.id,pickup_id:points[i%Math.max(1,points.length)]?.pickup_point_id??null,
  customer_name:`${copy.demoCustomer} ${formatNumber(i+1,"ar")}`,customer_phone:`0100000000${i%10}`,customer_email:null,
  adults:2,children:i%2,free_children:i%3===0?1:0,extras:[{name_ar:copy.demoExtra,price:100,per_person:false}],subtotal:1500+i*100,discount:100,total:1400+i*100,deposit_amount:350+i*25,paid_amount:i%5===2?650:0,
  status:statuses[i%5],source:(["phone","facebook","whatsapp","website"] as const)[i%4],locale:i%3===1?"en":"ar",notes:copy.demoNotes,admin_notes:i%2?copy.demoAdminNotes:null,
  utm:{utm_source:i%2?"facebook":"demo",utm_campaign:"preview"},hold_expires_at:new Date(Date.now()+2*3600000).toISOString(),created_at:new Date(Date.UTC(2026,9,24,12,0,16-i)).toISOString(),
 }));
 const payments:Payment[]=bookings.filter(b=>b.paid_amount>0).map((b,i)=>({id:`c0000000-0000-4000-8000-${String(i+1).padStart(12,"0")}`,booking_id:b.id,amount:b.paid_amount,method:"instapay",status:"confirmed",provider_ref:`DEMO-${i+1}`,receipt_path:null,note:copy.demoNotes,created_at:b.created_at,recorded_by:"demo-staff"}));
 payments.push({id:"c0000000-0000-4000-8000-000000000099",booking_id:bookings[0].id,amount:100,method:"cash",status:"pending",provider_ref:null,receipt_path:null,note:null,created_at:bookings[0].created_at,recorded_by:"demo-staff"});
 const events:BookingEvent[]=bookings.flatMap(b=>[{id:`${b.id}-created`,booking_id:b.id,event_type:"booking_created",from_status:null,to_status:"pending",note:null,actor_id:null,created_at:b.created_at},...b.status!=="pending"?[{id:`${b.id}-status`,booking_id:b.id,event_type:"status_change",from_status:"pending",to_status:b.status,note:copy.demoNotes,actor_id:"demo-staff",created_at:b.created_at}]:[]] as BookingEvent[]);
 for(const payment of payments)events.push({id:`${payment.id}-event`,booking_id:payment.booking_id,event_type:"payment_recorded",from_status:null,to_status:null,note:copy.demoNotes,actor_id:"demo-staff",created_at:payment.created_at});
 return {bookings,payments,events};
}
