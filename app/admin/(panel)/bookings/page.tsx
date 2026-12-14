import Link from "next/link";
import { DataTable, EmptyState, FilterBar, PageHeader, StatusBadge } from "@/components/admin/ui";
import { BookingFilters } from "@/components/admin/bookings/BookingFilters";
import { requireStaff } from "@/lib/admin/auth";
import { loadBookings } from "@/lib/admin/bookings/repository";
import { bookingStatuses, date, filterBookings, money, number, pageHref, type Booking, type Filters } from "@/lib/admin/bookings/core";
import copy from "@/messages/admin/bookings.json";
export default async function BookingsPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
 await requireStaff();const input=await searchParams;const filters=Object.fromEntries(Object.entries(input).map(([k,v])=>[k,Array.isArray(v)?v[0]:v])) as Filters;
 const {catalog,bookings}=await loadBookings();const result=filterBookings(bookings,catalog,filters);
 return <><PageHeader title={copy.title} description={copy.description} action={<Link className="inline-flex min-h-11 items-center rounded-md bg-teal px-4 py-2 text-white" href="/admin/bookings/new">{copy.newBooking}</Link>}/>
 <div className="mb-5 grid grid-cols-3 gap-2 lg:grid-cols-5">{bookingStatuses.map(status=><Link key={status} href={pageHref({...filters,status},1)} className="grid min-h-11 gap-2 rounded-lg border border-line bg-white p-3"><span className="booking-count-label">{copy.statuses[status]}</span><strong className="text-xl text-navy">{number(result.counts[status])}</strong></Link>)}</div>
 <FilterBar action="/admin/bookings"><BookingFilters filters={filters} trips={catalog.trips}/><button className="min-h-11 rounded-md bg-navy px-4 py-2 text-white">{copy.filter}</button></FilterBar>
 {result.rows.length?<DataTable<Booking> rows={result.rows} getKey={b=>b.id} columns={[
 {key:"ref",label:copy.ref,render:b=><Link className="inline-flex min-h-11 items-center text-teal underline" href={`/admin/bookings/${b.id}`}>{b.ref_code}</Link>},
 {key:"customer",label:copy.customer,render:b=><span className="break-words">{b.customer_name}<span dir="ltr" className="block">{b.customer_phone}</span></span>},
 {key:"trip",label:copy.trip,render:b=><span>{catalog.trips.find(t=>t.id===b.trip_id)?.title_ar??copy.unknown}<span className="block text-sm text-muted">{date(catalog.departures.find(d=>d.id===b.departure_id)?.departure_date??null)}</span></span>},
 {key:"status",label:copy.status,render:b=><StatusBadge label={copy.statuses[b.status]} tone={b.status==="cancelled"?"danger":b.status==="confirmed"?"success":"neutral"}/>},
 {key:"total",label:copy.total,render:b=>money(b.total)}, {key:"remaining",label:copy.remaining,render:b=>money(b.total-b.paid_amount)},
 ]}/>:<EmptyState title={copy.empty} body={copy.emptyBody}/>}
 <nav aria-label={copy.page} className="mt-4 flex flex-wrap items-center justify-between gap-3"><Link aria-disabled={result.page===1} className="inline-flex min-h-11 items-center rounded border px-4" href={pageHref(filters,Math.max(1,result.page-1))}>{copy.previous}</Link><span>{`${copy.page} ${number(result.page)} ${copy.of} ${number(result.pages)}`}</span><Link aria-disabled={result.page===result.pages} className="inline-flex min-h-11 items-center rounded border px-4" href={pageHref(filters,Math.min(result.pages,result.page+1))}>{copy.next}</Link></nav>
 </>;
}
