import { findMissingTranslations } from "../../i18n/localized";
import type {
  DepartureSummary,
  DestinationOption,
  TripFilters,
  TripOverviewRow,
  TripRecord,
  TripTypeOption,
} from "./types";

export function slugifyEnglish(value: string): string {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

export function buildTripOverview(
  trips: readonly TripRecord[],
  types: readonly TripTypeOption[],
  destinations: readonly DestinationOption[],
  departures: readonly DepartureSummary[],
  filters: TripFilters,
  today: string,
): TripOverviewRow[] {
  const typeMap = new Map(types.map((row) => [row.id, row]));
  const destinationMap = new Map(destinations.map((row) => [row.id, row]));
  const query = filters.query?.trim().toLocaleLowerCase("ar") ?? "";

  return trips
    .filter((trip) => !filters.type || trip.type_id === filters.type)
    .filter((trip) => !filters.destination || trip.destination_id === filters.destination)
    .filter((trip) => filters.active === "all" || !filters.active || (filters.active === "active" ? trip.is_active : !trip.is_active))
    .filter((trip) => {
      if (!query) return true;
      return [trip.title_ar, trip.title_en, trip.slug].some((value) => value?.toLocaleLowerCase("ar").includes(query));
    })
    .map((trip) => {
      const type = typeMap.get(trip.type_id);
      const destination = destinationMap.get(trip.destination_id);
      const next = departures
        .filter((departure) => departure.trip_id === trip.id && departure.departure_date >= today && ["open", "full"].includes(departure.status))
        .sort((a, b) => a.departure_date.localeCompare(b.departure_date))[0];
      return {
        ...trip,
        type_name: type?.name_ar ?? "",
        destination_name: destination?.name_ar ?? "",
        type_slug: type?.slug ?? "",
        destination_slug: destination?.slug ?? "",
        missing_translations: findMissingTranslations(trip),
        next_departure: next?.departure_date ?? null,
        next_capacity: next?.capacity ?? null,
        next_reserved: next?.seats_reserved ?? null,
      };
    })
    .sort((a, b) => a.title_ar.localeCompare(b.title_ar, "ar"));
}

export function publicPathsForTrip(
  slug: string,
  typeSlug?: string,
  destinationSlug?: string,
): string[] {
  const paths = ["/", "/trips", "/en/trips", `/trips/${slug}`, `/en/trips/${slug}`];
  if (typeSlug) paths.push(`/${typeSlug}`, `/en/${typeSlug}`);
  if (destinationSlug) paths.push(`/destinations/${destinationSlug}`, `/en/destinations/${destinationSlug}`);
  return paths;
}
