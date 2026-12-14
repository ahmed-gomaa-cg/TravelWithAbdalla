import type { ContentItemRow, ContentSectionRow } from "../content/pages.ts";
import type { NavigationItemRow } from "../content/navigation.ts";
import type { SiteSettingRow } from "../content/settings.ts";
export type TextRow = { [key: string]: unknown; id: string };
export type SeoFields = { seo_title_ar: string | null; seo_title_en: string | null; seo_description_ar: string | null; seo_description_en: string | null };
export type Destination = TextRow & SeoFields & { slug: string; name_ar: string; name_en: string | null; description_ar: string; description_en: string | null; best_time_ar: string | null; best_time_en: string | null; cover_image_url: string | null; cover_image_alt_ar: string | null; cover_image_alt_en: string | null; sort_order: number; is_active: boolean };
export type TripType = TextRow & SeoFields & { slug: string; name_ar: string; name_en: string | null; intro_ar: string | null; intro_en: string | null; icon: string | null; sort_order: number; is_active: boolean };
export type Pickup = TextRow & { name_ar: string; name_en: string | null; city_ar: string; city_en: string | null; map_url: string | null; sort_order: number; is_active: boolean };
export type Trip = TextRow & SeoFields & { slug: string; title_ar: string; title_en: string | null; type_id: string; destination_id: string; summary_ar: string; summary_en: string | null; description_ar: string; description_en: string | null; duration_days: number; duration_label_ar: string; duration_label_en: string | null; price_adult: number; price_child: number; child_free_under_age: number; is_featured: boolean; is_active: boolean };
export type TripImage = TextRow & { trip_id: string; url: string; alt_ar: string; alt_en: string | null; is_illustrative: boolean; sort_order: number; is_cover: boolean };
export type Departure = TextRow & { trip_id: string; departure_date: string; end_date: string | null; capacity: number; seats_reserved: number; price_adult_override: number | null; price_child_override: number | null; status: string };
export type TripPickup = TextRow & { trip_id: string; pickup_point_id: string; departure_time: string; extra_price: number; sort_order: number };
export type Itinerary = TextRow & { trip_id: string; day_number: number; start_time: string | null; title_ar: string; title_en: string | null; description_ar: string | null; description_en: string | null; sort_order: number };
export type Extra = TextRow & { trip_id: string; name_ar: string; name_en: string | null; price: number; per_person: boolean; is_active: boolean; sort_order: number };
export type Faq = TextRow & { category_id: string | null; trip_type_id: string | null; question_ar: string; question_en: string | null; answer_ar: string; answer_en: string | null; sort_order: number; is_active: boolean };
export type Category = TextRow & { slug: string; name_ar: string; name_en: string | null; sort_order: number; is_active: boolean };
export type Post = TextRow & SeoFields & { slug: string; title_ar: string; title_en: string | null; excerpt_ar: string | null; excerpt_en: string | null; body_ar: string; body_en: string | null; cover_image_url: string | null; cover_image_alt_ar: string | null; cover_image_alt_en: string | null; destination_id: string | null; trip_id: string | null; is_published: boolean; published_at: string | null };
export type Offer = TextRow & { trip_id: string; label_ar: string; label_en: string | null; discount_percent: number; starts_at: string; ends_at: string; is_active: boolean };
export type Review = TextRow & { trip_id: string; name: string; rating: number; comment_source_locale: "ar" | "en"; comment_ar: string | null; comment_en: string | null; photos: string[] };
export type Page = TextRow & SeoFields & { page_key: string; title_ar: string; title_en: string | null; og_media_id: string | null; is_published: boolean };
export type Media = TextRow & { external_url: string | null; storage_bucket: string | null; storage_path: string | null; alt_ar: string | null; alt_en: string | null; is_public: boolean };
export type PublicTables = { destinations: Destination[]; trip_types: TripType[]; pickup_points: Pickup[]; trips: Trip[]; trip_images: TripImage[]; trip_departures: Departure[]; trip_pickups: TripPickup[]; trip_itinerary_items: Itinerary[]; trip_extras: Extra[]; faq_categories: Category[]; faqs: Faq[]; blog_posts: Post[]; offers: Offer[]; public_reviews: Review[]; content_pages: Page[]; content_sections: ContentSectionRow[]; content_items: ContentItemRow[]; navigation_items: NavigationItemRow[]; site_settings: (SiteSettingRow & { is_public?: boolean })[]; media_assets: Media[] };
export type PublicCatalog = PublicTables & { source: "demo" | "live"; unavailable: boolean; now: string };
export const tableNames: (keyof PublicTables)[] = ["destinations", "trip_types", "pickup_points", "trips", "trip_images", "trip_departures", "trip_pickups", "trip_itinerary_items", "trip_extras", "faq_categories", "faqs", "blog_posts", "offers", "public_reviews", "content_pages", "content_sections", "content_items", "navigation_items", "site_settings", "media_assets"];
export function emptyTables(): PublicTables { return Object.fromEntries(tableNames.map(name => [name, []])) as unknown as PublicTables; }
const ordered = <T extends { sort_order: number }>(rows: T[]): T[] => [...rows].sort((a,b) => a.sort_order-b.sort_order);
/** Defence in depth: deterministic preview follows the same parent/publication rules as RLS. */
export function publicCatalog(input: PublicTables, source: "demo" | "live", now = new Date().toISOString()): PublicCatalog {
 const d = { ...input };
 d.destinations = ordered(d.destinations.filter(r=>r.is_active)); d.trip_types=ordered(d.trip_types.filter(r=>r.is_active)); d.pickup_points=ordered(d.pickup_points.filter(r=>r.is_active));
 const destinations=new Set(d.destinations.map(r=>r.id)), types=new Set(d.trip_types.map(r=>r.id)), pickups=new Set(d.pickup_points.map(r=>r.id));
 d.trips=d.trips.filter(r=>r.is_active && destinations.has(r.destination_id) && types.has(r.type_id)); const trips=new Set(d.trips.map(r=>r.id));
 d.trip_images=ordered(d.trip_images.filter(r=>trips.has(r.trip_id))); d.trip_itinerary_items=ordered(d.trip_itinerary_items.filter(r=>trips.has(r.trip_id))); d.trip_pickups=ordered(d.trip_pickups.filter(r=>trips.has(r.trip_id)&&pickups.has(r.pickup_point_id))); d.trip_extras=ordered(d.trip_extras.filter(r=>r.is_active&&trips.has(r.trip_id))); d.trip_departures=d.trip_departures.filter(r=>trips.has(r.trip_id)&&["open","full"].includes(r.status)).sort((a,b)=>a.departure_date.localeCompare(b.departure_date));
 d.offers=d.offers.filter(r=>r.is_active&&trips.has(r.trip_id)&&Date.parse(r.starts_at)<=Date.parse(now)&&Date.parse(r.ends_at)>Date.parse(now));
 d.public_reviews=d.public_reviews.filter(r=>trips.has(r.trip_id));
 d.faq_categories=ordered(d.faq_categories.filter(r=>r.is_active)); const categories=new Set(d.faq_categories.map(r=>r.id)); d.faqs=ordered(d.faqs.filter(r=>r.is_active&&(!r.category_id||categories.has(r.category_id))&&(!r.trip_type_id||types.has(r.trip_type_id))));
 d.blog_posts=d.blog_posts.filter(r=>r.is_published&&r.published_at&&Date.parse(r.published_at)<=Date.parse(now)).sort((a,b)=>(b.published_at??"").localeCompare(a.published_at??""));
 d.content_pages=d.content_pages.filter(r=>r.is_published); const pages=new Set(d.content_pages.map(r=>r.id)); d.content_sections=ordered(d.content_sections.filter(r=>r.is_visible&&pages.has(r.page_id))); const sections=new Set(d.content_sections.map(r=>r.id)); d.content_items=ordered(d.content_items.filter(r=>r.is_visible&&sections.has(r.section_id)));
 const byId=new Map(d.navigation_items.map(r=>[r.id,r])); d.navigation_items=ordered(d.navigation_items.filter(row=>{ let r: typeof row | undefined=row; const seen=new Set<string>(); while(r){if(!r.is_visible||seen.has(r.id)||r.placement!==row.placement)return false;seen.add(r.id);if(!r.parent_id)return true;r=byId.get(r.parent_id);}return false;}));
 d.site_settings=d.site_settings.filter(r=>r.is_public!==false); d.media_assets=d.media_assets.filter(r=>r.is_public);
 return {...d,source,unavailable:false,now};
}
/** Internal paths or credential-free HTTPS only; reject browser-normalised redirect tricks. */
export async function loadPublicCatalog({configured,read,preview,now=new Date().toISOString()}:{configured:boolean;read:(name:keyof PublicTables)=>Promise<unknown[]>;preview:()=>Promise<PublicTables>;now?:string}):Promise<PublicCatalog>{
 if(!configured)return publicCatalog(await preview(),"demo",now);
 try {const rows=await Promise.all(tableNames.map(async name=>[name,await read(name)]));return publicCatalog(Object.fromEntries(rows) as PublicTables,"live",now);}
 catch {return {...publicCatalog(emptyTables(),"live",now),unavailable:true};}
}
export function safeUrl(value: unknown): string | null {
 if(typeof value!=="string"||!value||/[\\\u0000-\u0020\u007f]/.test(value)||/%(?:0[0-9a-f]|1[0-9a-f]|5c)/i.test(value)) return null;
 if(value.startsWith("/")&&!value.startsWith("//"))return value;
 try {const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
export function localizedUrl(path: string, locale: "ar"|"en"): string { const url=safeUrl(path); if(!url)return "/"; if(!url.startsWith("/"))return url; return `${locale==="en"?"/en":""}${url==="/"?"/":url}`; }
export function typeUrl(slug: string): string {return ["day-use","yachts","packages","sightseeing"].includes(slug)?`/${slug}`:`/trip-types/${encodeURIComponent(slug)}`;}
export function cairoDate(now: string): string {const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(now));return ["year","month","day"].map(k=>parts.find(p=>p.type===k)?.value).join("-");}
export function upcoming(c: PublicCatalog, tripId: string): Departure[]{return c.trip_departures.filter(d=>d.trip_id===tripId&&d.departure_date>=cairoDate(c.now));}
export function displayPrice(c: PublicCatalog,t: Trip,d?: Departure): {adult:number;child:number;discount:number} {
 const discount=Math.max(0,...c.offers.filter(o=>o.trip_id===t.id).map(o=>Number(o.discount_percent)));
 return {adult: Math.round(Number(d?.price_adult_override??t.price_adult)*(1-discount/100)*100)/100,child:Math.round(Number(d?.price_child_override??t.price_child)*(1-discount/100)*100)/100,discount};
}
export type Query = Record<string,string|string[]|undefined>;
export function filterTrips(c: PublicCatalog,q: Query): {trip: Trip;departure?: Departure;price:number}[] {
 const one=(k:string)=>Array.isArray(q[k])?q[k]?.[0]??"":q[k]??"";
 const dest=c.destinations.find(d=>d.slug===one("destination")), type=c.trip_types.find(t=>t.slug===one("type")), pickup=c.pickup_points.find(p=>p.id===one("pickup"));
 const date=/^\d{4}-\d{2}-\d{2}$/.test(one("date"))&&!Number.isNaN(Date.parse(one("date")))?one("date"):"";
 const max=Number(one("price")),duration=Number(one("duration"));
 const result=c.trips.flatMap(trip=>{if(dest&&trip.destination_id!==dest.id||type&&trip.type_id!==type.id||pickup&&!c.trip_pickups.some(p=>p.trip_id===trip.id&&p.pickup_point_id===pickup.id)||duration>0&&trip.duration_days!==duration)return [];
 const dates=upcoming(c,trip.id),departure=date?dates.find(d=>d.departure_date===date):dates[0];if(date&&!departure)return [];const price=displayPrice(c,trip,departure).adult;if(max>0&&price>max)return [];return [{trip,departure,price}];});
 return result.sort((a,b)=>one("sort")==="price-asc"?a.price-b.price:one("sort")==="price-desc"?b.price-a.price:(a.departure?.departure_date??"9999").localeCompare(b.departure?.departure_date??"9999"));
}
