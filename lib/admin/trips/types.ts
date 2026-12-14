export type TripRecord = {
  id: string;
  slug: string;
  type_id: string;
  destination_id: string;
  title_ar: string;
  title_en: string | null;
  summary_ar: string | null;
  summary_en: string | null;
  description_ar: string | null;
  description_en: string | null;
  duration_days: number;
  duration_label_ar: string | null;
  duration_label_en: string | null;
  price_adult: number;
  price_child: number;
  child_free_under_age: number;
  deposit_percent: number | null;
  includes_ar: string[];
  includes_en: string[];
  excludes_ar: string[];
  excludes_en: string[];
  what_to_bring_ar: string[];
  what_to_bring_en: string[];
  cancellation_note_ar: string | null;
  cancellation_note_en: string | null;
  seo_title_ar: string | null;
  seo_title_en: string | null;
  seo_description_ar: string | null;
  seo_description_en: string | null;
  is_featured: boolean;
  is_active: boolean;
};

export type TripTypeOption = { id: string; slug: string; name_ar: string; is_active: boolean };
export type DestinationOption = { id: string; slug: string; name_ar: string; is_active: boolean };
export type PickupPointOption = { id: string; name_ar: string; city_ar: string; is_active: boolean };

export type TripImageRecord = {
  id: string;
  trip_id: string;
  url: string;
  alt_ar: string;
  alt_en: string | null;
  is_illustrative: boolean;
  credit: string | null;
  sort_order: number;
  is_cover: boolean;
};

export type ItineraryRecord = {
  id: string;
  trip_id: string;
  day_number: number;
  start_time: string | null;
  title_ar: string;
  title_en: string | null;
  description_ar: string | null;
  description_en: string | null;
  sort_order: number;
};

export type TripPickupRecord = {
  id: string;
  trip_id: string;
  pickup_point_id: string;
  departure_time: string | null;
  extra_price: number;
  sort_order: number;
};

export type TripExtraRecord = {
  id: string;
  trip_id: string;
  name_ar: string;
  name_en: string | null;
  price: number;
  per_person: boolean;
  sort_order: number;
  is_active: boolean;
};

export type DepartureSummary = {
  trip_id: string;
  departure_date: string;
  capacity: number;
  seats_reserved: number;
  status: string;
};

export type TripOverviewRow = TripRecord & {
  type_name: string;
  destination_name: string;
  type_slug: string;
  destination_slug: string;
  missing_translations: string[];
  next_departure: string | null;
  next_capacity: number | null;
  next_reserved: number | null;
};

export type TripEditorData = {
  trip: TripRecord | null;
  types: TripTypeOption[];
  destinations: DestinationOption[];
  pickupPoints: PickupPointOption[];
  images: TripImageRecord[];
  itinerary: ItineraryRecord[];
  pickups: TripPickupRecord[];
  extras: TripExtraRecord[];
};

export type TripFilters = {
  query?: string;
  type?: string;
  destination?: string;
  active?: "active" | "inactive" | "all";
};

export type TripPayload = Omit<TripRecord, "id"> & { id?: string };
export type ItineraryInput = Omit<ItineraryRecord, "trip_id" | "sort_order"> & { id?: string };
export type TripPickupInput = Omit<TripPickupRecord, "trip_id" | "sort_order"> & { id?: string };
export type TripExtraInput = Omit<TripExtraRecord, "trip_id" | "sort_order"> & { id?: string };
export type TripImageInput = Omit<TripImageRecord, "trip_id" | "credit">;
