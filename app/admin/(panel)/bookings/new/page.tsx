import Link from "next/link";
import { PageHeader } from "@/components/admin/ui";
import { ManualBooking } from "@/components/admin/bookings/ManualBooking";
import { requireStaff } from "@/lib/admin/auth";
import { getAdminSource } from "@/lib/admin/source";
import { loadCatalog } from "@/lib/admin/bookings/repository";
import copy from "@/messages/admin/bookings.json";
export default async function NewBookingPage(){await requireStaff();const catalog=await loadCatalog(await getAdminSource());return <><PageHeader title={copy.newBooking} action={<Link href="/admin/bookings" className="inline-flex min-h-11 items-center text-teal underline">{copy.back}</Link>}/><ManualBooking catalog={catalog}/></>;}
