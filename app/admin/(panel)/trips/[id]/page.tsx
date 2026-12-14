import { notFound } from "next/navigation";
import { PageHeader } from "@/components/admin/ui";
import { TripEditor } from "@/components/admin/trips/TripEditor";
import { getAdminTranslations } from "@/lib/admin/messages";
import { getAdminSource } from "@/lib/admin/source";
import { readTripEditor } from "@/lib/admin/trips/repository";

type Params = Promise<{ id: string }>;

export default async function EditTripPage({ params }: { params: Params }) {
  const [{ id }, source, t] = await Promise.all([
    params,
    getAdminSource(),
    getAdminTranslations("Admin.trips"),
  ]);
  const data = await readTripEditor(source, id);
  if (!data.trip) notFound();
  return (
    <div className="grid gap-6">
      <PageHeader title={t("editTrip")} description={data.trip.title_ar} />
      <TripEditor data={data} copy={t.raw("editor") as Record<string, string>} demo={source.mode === "demo"} />
    </div>
  );
}
