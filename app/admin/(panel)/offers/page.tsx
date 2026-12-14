import { PageHeader } from "@/components/admin/ui";
import { OffersManager } from "@/components/admin/offers/OffersManager";
import { requireOwner } from "@/lib/admin/auth";
import { demoOffers } from "@/lib/admin/demo/departures";
import { getAdminTranslations } from "@/lib/admin/messages";
import { demoRows, getAdminSource, liveQuery } from "@/lib/admin/source";

type Trip = { id: string; title_ar: string };
type Offer = { id: string; trip_id: string; label_ar: string; label_en: string | null; discount_percent: number; starts_at: string; ends_at: string; is_active: boolean };
export default async function OffersPage() {
  await requireOwner();
  const source = await getAdminSource();
  const t = await getAdminTranslations("Admin.offers");
  let trips: Trip[] = [];
  let offers: Offer[] = [];
  if (source.mode === "demo") {
    trips = [...demoRows<Trip>(source, "trips")];
    offers = [...demoOffers] as Offer[];
  } else {
    const [tripResult, offerResult] = await Promise.all([
      liveQuery(source, "trips").select("id,title_ar").order("title_ar"),
      liveQuery(source, "offers").select("*").order("starts_at"),
    ]);
    if (tripResult.error) throw tripResult.error;
    if (offerResult.error) throw offerResult.error;
    trips = (tripResult.data ?? []) as Trip[];
    offers = (offerResult.data ?? []) as Offer[];
  }
  const keys = ["add", "edit", "save", "cancel", "saved", "trip", "chooseTrip", "discount", "label_ar", "label_en", "startsAt", "endsAt", "is_active", "running", "upcoming", "expired", "inactive"];
  const copy = Object.fromEntries(keys.map((key) => [key, t(key)]));
  return <><PageHeader title={t("title")} description={t("cairoTime")} /><OffersManager trips={trips} offers={offers} copy={copy} now={new Date().toISOString()} /></>;
}
