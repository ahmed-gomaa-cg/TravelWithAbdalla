import { FilterBar, PageHeader, Select } from "@/components/admin/ui";
import { InquiryManager } from "@/components/admin/inquiries/inquiry-manager";
import { requireOwner } from "@/lib/admin/auth";
import { getInquiries } from "@/lib/admin/inquiries";
import copy from "@/messages/admin/inquiries.json";

type Search = Promise<{ kind?: string; status?: string }>;

export default async function InquiriesPage({ searchParams }: { searchParams: Search }) {
  await requireOwner();
  const filters = await searchParams;
  const { inquiries } = await getInquiries(filters);
  return <><PageHeader title={copy.title} description={copy.description} /><FilterBar action="/admin/inquiries"><Select label={copy.kind} name="kind" defaultValue={filters.kind ?? ""}><option value="">{copy.all}</option><option value="group">{copy.group}</option><option value="private_yacht">{copy.private_yacht}</option><option value="contact">{copy.contact}</option></Select><Select label={copy.status} name="status" defaultValue={filters.status ?? ""}><option value="">{copy.all}</option><option value="new">{copy.new}</option><option value="contacted">{copy.contacted}</option><option value="closed">{copy.closed}</option></Select><button className="min-h-11 rounded bg-navy px-4 text-white">{copy.filter}</button></FilterBar><InquiryManager inquiries={inquiries} /></>;
}
