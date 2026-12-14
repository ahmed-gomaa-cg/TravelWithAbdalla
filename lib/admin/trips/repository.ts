import "server-only";
import { demoRows, liveQuery, type AdminSource } from "../source";
import { buildTripOverview } from "./model";
import type {
  DepartureSummary,
  DestinationOption,
  ItineraryRecord,
  PickupPointOption,
  TripEditorData,
  TripExtraRecord,
  TripFilters,
  TripImageRecord,
  TripPickupRecord,
  TripRecord,
  TripTypeOption,
} from "./types";

const tripFields = "id,slug,type_id,destination_id,title_ar,title_en,summary_ar,summary_en,description_ar,description_en,duration_days,duration_label_ar,duration_label_en,price_adult,price_child,child_free_under_age,deposit_percent,includes_ar,includes_en,excludes_ar,excludes_en,what_to_bring_ar,what_to_bring_en,cancellation_note_ar,cancellation_note_en,seo_title_ar,seo_title_en,seo_description_ar,seo_description_en,is_featured,is_active";
const typeFields = "id,slug,name_ar,is_active";
const destinationFields = "id,slug,name_ar,is_active";
const pickupFields = "id,name_ar,city_ar,is_active";

function resultData<T>(result: { data: unknown; error: unknown }): T[] {
  if (result.error) throw result.error;
  return (result.data ?? []) as T[];
}

function todayInCairo(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function readTripOverview(source: AdminSource, filters: TripFilters) {
  let trips: TripRecord[];
  let types: TripTypeOption[];
  let destinations: DestinationOption[];
  let departures: DepartureSummary[];

  if (source.mode === "demo") {
    trips = [...demoRows<TripRecord>(source, "trips")];
    types = [...demoRows<TripTypeOption>(source, "trip_types")];
    destinations = [...demoRows<DestinationOption>(source, "destinations")];
    departures = [...demoRows<DepartureSummary>(source, "trip_departures")];
  } else {
    const [tripResult, typeResult, destinationResult, departureResult] = await Promise.all([
      liveQuery(source, "trips").select(tripFields),
      liveQuery(source, "trip_types").select(typeFields).order("sort_order"),
      liveQuery(source, "destinations").select(destinationFields).order("sort_order"),
      liveQuery(source, "trip_departures").select("trip_id,departure_date,capacity,seats_reserved,status").gte("departure_date", todayInCairo()).order("departure_date"),
    ]);
    trips = resultData<TripRecord>(tripResult);
    types = resultData<TripTypeOption>(typeResult);
    destinations = resultData<DestinationOption>(destinationResult);
    departures = resultData<DepartureSummary>(departureResult);
  }

  return {
    rows: buildTripOverview(trips, types, destinations, departures, filters, todayInCairo()),
    types,
    destinations,
  };
}

export async function readTripEditor(source: AdminSource, id?: string): Promise<TripEditorData> {
  if (source.mode === "demo") {
    const byTrip = <T extends { trip_id: string }>(table: string) => id ? [...demoRows<T>(source, table)].filter((row) => row.trip_id === id) : [];
    return {
      trip: id ? [...demoRows<TripRecord>(source, "trips")].find((row) => row.id === id) ?? null : null,
      types: [...demoRows<TripTypeOption>(source, "trip_types")].filter((row) => row.is_active),
      destinations: [...demoRows<DestinationOption>(source, "destinations")].filter((row) => row.is_active),
      pickupPoints: [...demoRows<PickupPointOption>(source, "pickup_points")].filter((row) => row.is_active),
      images: byTrip<TripImageRecord>("trip_images").sort((a, b) => a.sort_order - b.sort_order),
      itinerary: byTrip<ItineraryRecord>("trip_itinerary_items").sort((a, b) => a.sort_order - b.sort_order),
      pickups: byTrip<TripPickupRecord>("trip_pickups").sort((a, b) => a.sort_order - b.sort_order),
      extras: byTrip<TripExtraRecord>("trip_extras").sort((a, b) => a.sort_order - b.sort_order),
    };
  }

  const tripQuery = id
    ? liveQuery(source, "trips").select(tripFields).eq("id", id).maybeSingle()
    : Promise.resolve({ data: null, error: null });
  const relation = <T,>(table: string, fields: string) => id
    ? liveQuery(source, table).select(fields).eq("trip_id", id).order("sort_order")
    : Promise.resolve({ data: [] as T[], error: null });
  const [tripResult, typeResult, destinationResult, pickupPointResult, imageResult, itineraryResult, tripPickupResult, extraResult] = await Promise.all([
    tripQuery,
    liveQuery(source, "trip_types").select(typeFields).eq("is_active", true).order("sort_order"),
    liveQuery(source, "destinations").select(destinationFields).eq("is_active", true).order("sort_order"),
    liveQuery(source, "pickup_points").select(pickupFields).eq("is_active", true).order("sort_order"),
    relation<TripImageRecord>("trip_images", "id,trip_id,url,alt_ar,alt_en,is_illustrative,credit,sort_order,is_cover"),
    relation<ItineraryRecord>("trip_itinerary_items", "id,trip_id,day_number,start_time,title_ar,title_en,description_ar,description_en,sort_order"),
    relation<TripPickupRecord>("trip_pickups", "id,trip_id,pickup_point_id,departure_time,extra_price,sort_order"),
    relation<TripExtraRecord>("trip_extras", "id,trip_id,name_ar,name_en,price,per_person,sort_order,is_active"),
  ]);

  if (tripResult.error) throw tripResult.error;
  return {
    trip: (tripResult.data as TripRecord | null) ?? null,
    types: resultData<TripTypeOption>(typeResult),
    destinations: resultData<DestinationOption>(destinationResult),
    pickupPoints: resultData<PickupPointOption>(pickupPointResult),
    images: resultData<TripImageRecord>(imageResult),
    itinerary: resultData<ItineraryRecord>(itineraryResult),
    pickups: resultData<TripPickupRecord>(tripPickupResult),
    extras: resultData<TripExtraRecord>(extraResult),
  };
}
