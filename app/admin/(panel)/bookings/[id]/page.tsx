import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, StatusBadge } from "@/components/admin/ui";
import { BookingControls } from "@/components/admin/bookings/BookingControls";
import { requireStaff } from "@/lib/admin/auth";
import { loadBooking } from "@/lib/admin/bookings/repository";
import { bookingWhatsapp } from "@/lib/admin/bookings/whatsapp";
import { clock, date, eventNote, expiring, idSchema, money, number } from "@/lib/admin/bookings/core";
import { seatHoldApplies } from "@/lib/booking/seat-hold";
import copy from "@/messages/admin/bookings.json";
export default async function BookingPage({params}:{params:Promise<{id:string}>}){
 await requireStaff();const {id}=await params;if(!idSchema.safeParse(id).success)notFound();const {source,catalog,booking,payments,events,actors}=await loadBooking(id);if(!booking)notFound();
 const trip=catalog.trips.find(t=>t.id===booking.trip_id);const departure=catalog.departures.find(d=>d.id===booking.departure_id);const pickup=catalog.points.find(p=>p.id===booking.pickup_id);const pickupTime=catalog.pickups.find(p=>p.trip_id===booking.trip_id&&p.pickup_point_id===booking.pickup_id)?.departure_time;
 const whatsapp=await bookingWhatsapp(source,booking,catalog);
 const fields:[[string,string],...[string,string][]]=[
 [copy.customer,booking.customer_name],[copy.phone,booking.customer_phone],[copy.email,booking.customer_email??copy.none],[copy.trip,trip?.title_ar??copy.unknown],[copy.departure,date(departure?.departure_date??null)],[copy.pickup,pickup?.name_ar??copy.unknown],[copy.pickupTime,clock(pickupTime??null)],
 [copy.adults,number(booking.adults)],[copy.children,number(booking.children)],[copy.freeChildren,number(booking.free_children)],
 [copy.subtotal,money(booking.subtotal)],[copy.discount,money(booking.discount)],[copy.total,money(booking.total)],[copy.deposit,money(booking.deposit_amount)],[copy.paid,money(booking.paid_amount)],[copy.remaining,money(booking.total-booking.paid_amount)],
 [copy.hold,seatHoldApplies(booking.status,booking.hold_expires_at)?date(booking.hold_expires_at,true):copy.none],[copy.source,copy.sources[booking.source]],[copy.locale,booking.locale==="ar"?copy.ar:copy.en],[copy.notes,booking.notes??copy.none],
 ];
 return <><PageHeader title={`${copy.detail} · ${booking.ref_code}`} action={<Link href="/admin/bookings" className="inline-flex min-h-11 items-center text-teal underline">{copy.back}</Link>}/><div className="mb-4"><StatusBadge label={copy.statuses[booking.status]}/></div>{expiring(booking)&&<p role="status" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950">{copy.expiring}</p>}
 <div className="grid min-w-0 gap-6 xl:grid-cols-2"><div className="grid min-w-0 content-start gap-6"><dl className="grid grid-cols-1 gap-4 rounded-xl border border-line bg-white p-4 sm:grid-cols-2">{fields.map(([label,value])=><div key={label} className="min-w-0"><dt className="text-sm text-muted">{label}</dt><dd className="mt-1 break-words whitespace-pre-wrap">{value}</dd></div>)}</dl>
 <section className="rounded-xl border border-line bg-white p-4"><h2 className="mb-3 font-semibold">{copy.extras}</h2>{booking.extras.length?<ul className="grid gap-2">{booking.extras.map((extra,i)=><li key={extra.id??i}>{extra.name_ar??copy.unknown}{money(Number(extra.price??0))}{extra.per_person?copy.perPerson:copy.once}</li>)}</ul>:<p>{copy.none}</p>}</section>
 <section className="rounded-xl border border-line bg-white p-4"><h2 className="mb-3 font-semibold">{copy.utm}</h2>{Object.keys(booking.utm??{}).length?<dl className="grid gap-2">{Object.entries(booking.utm).map(([key,value])=><div key={key} className="min-w-0 break-words"><dt dir="ltr">{key}</dt><dd>{String(value)}</dd></div>)}</dl>:<p>{copy.none}</p>}</section>
 <section className="rounded-xl border border-line bg-white p-4"><h2 className="mb-3 font-semibold">{copy.whatsapp}</h2><div className="grid gap-2">{whatsapp.map(item=>item.href?<a key={item.key} className="inline-flex min-h-11 items-center justify-center rounded-md bg-teal px-4 py-2 text-white" href={item.href} target="_blank" rel="noopener noreferrer">{copy.whatsappLabels[item.key]}</a>:<p key={item.key} className="text-muted">{copy.templateUnavailable}</p>)}</div></section>
 <section className="rounded-xl border border-line bg-white p-4"><h2 className="mb-3 font-semibold">{copy.timeline}</h2><ol className="grid gap-4">{events.map(event=><li key={event.id} className="border-s-2 border-line ps-3"><strong>{copy.events[event.event_type as keyof typeof copy.events]??copy.unknown}</strong><p>{date(event.created_at,true)}</p><p>{copy.actor}{event.actor_id?(actors.get(event.actor_id)||copy.staff):copy.system}</p>{event.from_status&&<p>{copy.statuses[event.from_status]}</p>}{event.to_status&&<p>{copy.statuses[event.to_status]}</p>}{event.note&&<p className="break-words whitespace-pre-wrap">{eventNote(event.note)}</p>}</li>)}</ol></section></div>
 <BookingControls booking={booking} payments={payments}/></div></>;
}
