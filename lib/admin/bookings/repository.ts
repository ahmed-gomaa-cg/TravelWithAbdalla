import "server-only";
import { demoRows, getAdminSource, type AdminSource } from "../source";
import { bookingFixtures } from "../demo/bookings";
import type { Booking, BookingEvent, Catalog, Departure, Extra, Payment, Pickup, Point, Trip } from "./core";

export async function rows<T>(source:AdminSource,table:string):Promise<T[]> {
 if(source.mode==="demo")return [...demoRows<T>(source,table)];
 // Supabase caps individual requests; page explicitly rather than silently dropping records.
 const output:T[]=[];
 for(let offset=0;;offset+=1000){const {data,error}=await source.db.from(table).select("*").order(table==="site_settings"?"key":"id").range(offset,offset+999);if(error)throw error;output.push(...(data??[]) as T[]);if((data?.length??0)<1000)break;}
 return output;
}
export async function loadCatalog(source:AdminSource):Promise<Catalog> {
 const [trips,departures,pickups,points,extras]=await Promise.all([rows<Trip>(source,"trips"),rows<Departure>(source,"trip_departures"),rows<Pickup>(source,"trip_pickups"),rows<Point>(source,"pickup_points"),rows<Extra>(source,"trip_extras")]);
 return {trips,departures,pickups,points,extras};
}
export async function loadBookings(source?:AdminSource) {
 const current=source??await getAdminSource(); const catalog=await loadCatalog(current);
 const bookings=current.mode==="demo"?bookingFixtures(catalog,demoRows<Booking>(current,"bookings")).bookings:await rows<Booking>(current,"bookings");
 return {source:current,catalog,bookings};
}
export async function loadBooking(id:string,source?:AdminSource) {
 const current=source??await getAdminSource();const catalog=await loadCatalog(current);
 if(current.mode==="demo"){const fixtures=bookingFixtures(catalog,demoRows<Booking>(current,"bookings"));return {source:current,catalog,booking:fixtures.bookings.find(b=>b.id===id),payments:fixtures.payments.filter(p=>p.booking_id===id),events:fixtures.events.filter(e=>e.booking_id===id),actors:new Map([["demo-staff",(await import("../../../messages/admin/bookings.json")).default.demoActor]])};}
 const [b,p,e,profiles]=await Promise.all([current.db.from("bookings").select("*").eq("id",id).maybeSingle(),current.db.from("payments").select("*").eq("booking_id",id).order("created_at"),current.db.from("booking_events").select("*").eq("booking_id",id).order("created_at"),current.db.from("profiles").select("id,display_name")]);
 for(const result of [b,p,e,profiles])if(result.error)throw result.error;
 return {source:current,catalog,booking:b.data as Booking|null,payments:(p.data??[]) as Payment[],events:(e.data??[]) as BookingEvent[],actors:new Map<string,string>((profiles.data??[]).map(v=>[v.id,v.display_name??""]))};
}
