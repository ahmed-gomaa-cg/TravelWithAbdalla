"use client";
import { useState } from "react";
import { DateField, Select, Text } from "@/components/admin/ui";
import { bookingStatuses, type Filters, type Trip } from "@/lib/admin/bookings/core";
import copy from "@/messages/admin/bookings.json";
export function BookingFilters({filters,trips}:{filters:Filters;trips:Trip[]}){
 const [expanded,setExpanded]=useState(false);
 return <><Text label={copy.search} name="q" defaultValue={filters.q}/><button type="button" className="min-h-11 rounded-md border border-line bg-white px-3 sm:hidden" aria-expanded={expanded} aria-controls="booking-filter-fields" onClick={()=>setExpanded(!expanded)}>{expanded?copy.lessFilters:copy.moreFilters}</button><div id="booking-filter-fields" className={`booking-filter-fields ${expanded?"flex":"hidden"} flex-wrap items-end gap-3 sm:flex`}>
 <Select name="status" label={copy.status} defaultValue={filters.status??""}><option value="">{copy.all}</option>{bookingStatuses.map(s=><option key={s} value={s}>{copy.statuses[s]}</option>)}</Select><Select name="trip" label={copy.trip} defaultValue={filters.trip??""}><option value="">{copy.all}</option>{trips.map(t=><option key={t.id} value={t.id}>{t.title_ar}</option>)}</Select><DateField label={copy.departure} name="departure" defaultValue={filters.departure}/><Select name="source" label={copy.source} defaultValue={filters.source??""}><option value="">{copy.all}</option>{Object.entries(copy.sources).map(([key,value])=><option key={key} value={key}>{value}</option>)}</Select>
 </div></>;
}
