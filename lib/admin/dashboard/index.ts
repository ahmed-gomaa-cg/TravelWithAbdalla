import "server-only";
import { demoRows, getAdminSource } from "@/lib/admin/source";
import { engagementInquiries } from "@/lib/admin/demo/engagement";

export type DashboardDeparture = { id: string; trip_id: string; departure_date: string; capacity: number; seats_reserved: number; seats_remaining: number; status: string; trip_name: string };
export type DashboardHold = { id: string; ref_code: string; customer_name: string; hold_expires_at: string; total: number; status: string };
export type DashboardSummary = { pending_bookings: number; new_inquiries: number; today_departures: DashboardDeparture[]; tomorrow_departures: DashboardDeparture[]; low_seat_departures: DashboardDeparture[]; expiring_holds: DashboardHold[] };
type DemoTrip = { id: string; title_ar: string };
type DemoDeparture = { id: string; trip_id: string; departure_date: string; capacity: number; seats_reserved?: number; status: string };
type DemoBooking = { id: string; ref_code: string; customer_name: string; status: string; total: number; hold_expires_at?: string };

function cairoDate(offset = 0) { const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()); const value = `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`; const date = new Date(`${value}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + offset); return date.toISOString().slice(0, 10); }
function demoSummary(source: Extract<Awaited<ReturnType<typeof getAdminSource>>, { mode: "demo" }>): DashboardSummary {
  const trips = demoRows<DemoTrip>(source, "trips");
  const departures = demoRows<DemoDeparture>(source, "trip_departures").map((row, index) => ({ ...row, departure_date: index === 0 ? cairoDate() : index === 1 ? cairoDate(1) : row.departure_date, seats_reserved: index < 3 ? row.capacity - index - 1 : row.seats_reserved ?? 0 }));
  const render = (row: DemoDeparture) => ({ id: row.id, trip_id: row.trip_id, departure_date: row.departure_date, capacity: row.capacity, seats_reserved: row.seats_reserved ?? 0, seats_remaining: row.capacity - (row.seats_reserved ?? 0), status: row.status, trip_name: trips.find((trip) => trip.id === row.trip_id)?.title_ar ?? "" });
  const bookings = demoRows<DemoBooking>(source, "bookings");
  return { pending_bookings: bookings.filter((row) => row.status === "pending").length, new_inquiries: engagementInquiries.filter((row) => row.status === "new").length, today_departures: departures.filter((row) => row.departure_date === cairoDate()).map(render), tomorrow_departures: departures.filter((row) => row.departure_date === cairoDate(1)).map(render), low_seat_departures: departures.filter((row) => row.departure_date >= cairoDate() && row.departure_date < cairoDate(14) && row.capacity - (row.seats_reserved ?? 0) <= 5).map(render), expiring_holds: bookings.filter((row) => row.status === "pending" || row.status === "awaiting_payment").slice(0, 2).map((row, index) => ({ id: row.id, ref_code: row.ref_code, customer_name: row.customer_name, hold_expires_at: new Date(Date.now() + (index + 1) * 60 * 60 * 1000).toISOString(), total: row.total, status: row.status })) };
}
export async function getDashboardSummary(): Promise<{ summary: DashboardSummary; role: "staff" | "owner" }> { const source = await getAdminSource(); if (source.mode === "demo") return { summary: demoSummary(source), role: source.role }; const { data, error } = await source.db.rpc("admin_dashboard_summary"); if (error) throw error; return { summary: data as DashboardSummary, role: source.role }; }
