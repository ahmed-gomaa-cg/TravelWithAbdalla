import { FilterBar, PageHeader, Select } from "@/components/admin/ui";
import { ReviewManager } from "@/components/admin/reviews/review-manager";
import { requireStaff } from "@/lib/admin/auth";
import { getReviews } from "@/lib/admin/reviews";
import copy from "@/messages/admin/reviews.json";

type Search = Promise<{ status?: string; trip?: string }>;

export default async function ReviewsPage({ searchParams }: { searchParams: Search }) {
  await requireStaff();
  const filters = await searchParams;
  const { reviews, trips } = await getReviews(filters);
  return <><PageHeader title={copy.title} description={copy.description} /><FilterBar action="/admin/reviews"><Select label={copy.approved} name="status" defaultValue={filters.status ?? ""}><option value="">{copy.all}</option><option value="approved">{copy.approved}</option><option value="pending">{copy.pending}</option></Select><Select label={copy.trip} name="trip" defaultValue={filters.trip ?? ""}><option value="">{copy.all}</option>{trips.map((trip) => <option key={trip.id} value={trip.id}>{trip.title_ar}</option>)}</Select><button className="min-h-11 rounded bg-navy px-4 text-white">{copy.filter}</button></FilterBar><ReviewManager reviews={reviews} trips={trips} /></>;
}
