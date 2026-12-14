import "server-only";
import { getAdminSource, demoRows, type AdminSource } from "../source";
import { loadCatalog } from "../bookings/repository";
import { bookingFixtures } from "../demo/bookings";
import { cairoToday, idSchema, type Booking, type Catalog } from "../bookings/core";
import type { ManifestRow } from "../export/manifest";
import copy from "../../../messages/admin/manifest.json";
export function demoManifest(catalog:Catalog,bookings:Booking[],departureId:string):ManifestRow[] {return bookings.filter(b=>b.departure_id===departureId&&b.status!=="cancelled").map(b=>({ref:b.ref_code,customer_name:b.customer_name,phone:b.customer_phone,pickup_name:catalog.points.find(p=>p.id===b.pickup_id)?.name_ar??null,pickup_time:catalog.pickups.find(p=>p.trip_id===b.trip_id&&p.pickup_point_id===b.pickup_id)?.departure_time??null,adults:b.adults,children:b.children,free_children:b.free_children,total:Number(b.total),paid:Number(b.paid_amount),remaining:Number(b.total)-Number(b.paid_amount),status:b.status,notes:b.admin_notes||b.notes})).sort((a,b)=>(a.pickup_time??"").localeCompare(b.pickup_time??"")||a.customer_name.localeCompare(b.customer_name,"ar"));}
export function localizeManifest(rows:ManifestRow[]) {return rows.map(row=>({...row,status:copy.statuses[row.status as keyof typeof copy.statuses]??copy.unknown,pickup_name:row.pickup_name||copy.unknown}));}
export async function loadManifest(departureId?:string,providedSource?:AdminSource) {
 const source=providedSource??await getAdminSource();const catalog=await loadCatalog(source);
 const departures=catalog.departures.filter(d=>d.departure_date>=cairoToday()&&d.status!=="cancelled").sort((a,b)=>a.departure_date.localeCompare(b.departure_date));
 const selected=departureId?(idSchema.safeParse(departureId).success?departures.find(d=>d.id===departureId):undefined):departures[0];
 let rows:ManifestRow[]=[];
 if(selected){if(source.mode==="demo")rows=demoManifest(catalog,bookingFixtures(catalog,demoRows<Booking>(source,"bookings")).bookings,selected.id);else {const result=await source.db.rpc("admin_departure_manifest",{p_departure_id:selected.id});if(result.error)throw result.error;rows=(result.data??[]) as ManifestRow[];}}
 const metadata={tripName:catalog.trips.find(t=>t.id===selected?.trip_id)?.title_ar??copy.unknown,date:selected?.departure_date??"",departureId:selected?.id??"",generatedAt:new Date().toISOString()};
 return {catalog,departures,selected,rows:localizeManifest(rows),metadata};
}
