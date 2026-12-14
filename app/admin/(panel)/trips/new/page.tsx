import { PageHeader } from "@/components/admin/ui";
import { TripEditor } from "@/components/admin/trips/TripEditor";
import { getAdminTranslations } from "@/lib/admin/messages";
import { getAdminSource } from "@/lib/admin/source";
import { readTripEditor } from "@/lib/admin/trips/repository";

export default async function NewTripPage() {
  const [source, t] = await Promise.all([
    getAdminSource(),
    getAdminTranslations("Admin.trips"),
  ]);
  const data = await readTripEditor(source);
  return (
    <div className="grid gap-6">
      <PageHeader title={t("newTrip")} description={t("editor.introNew")} />
      <TripEditor data={data} copy={t.raw("editor") as Record<string, string>} demo={source.mode === "demo"} />
    </div>
  );
}
