import "server-only";
import { cache } from "react";
import { createPublicServerClient } from "../supabase/server";
import { emptyTables, loadPublicCatalog, type PublicCatalog, type PublicTables } from "./catalog";

/** Explicit public projections: never query customer, transaction or account tables. */
export const projections: Record<keyof PublicTables,string> = {
 destinations:"id,slug,name_ar,name_en,description_ar,description_en,best_time_ar,best_time_en,cover_image_url,cover_image_alt_ar,cover_image_alt_en,seo_title_ar,seo_title_en,seo_description_ar,seo_description_en,sort_order,is_active",
 trip_types:"id,slug,name_ar,name_en,intro_ar,intro_en,icon,seo_title_ar,seo_title_en,seo_description_ar,seo_description_en,sort_order,is_active",
 pickup_points:"id,name_ar,name_en,city_ar,city_en,address_note_ar,address_note_en,map_url,sort_order,is_active",
 trips:"id,slug,title_ar,title_en,type_id,destination_id,summary_ar,summary_en,description_ar,description_en,duration_days,duration_label_ar,duration_label_en,price_adult,price_child,child_free_under_age,includes_ar,includes_en,excludes_ar,excludes_en,what_to_bring_ar,what_to_bring_en,cancellation_note_ar,cancellation_note_en,seo_title_ar,seo_title_en,seo_description_ar,seo_description_en,is_featured,is_active",
 trip_images:"id,trip_id,url,alt_ar,alt_en,is_illustrative,sort_order,is_cover",
 trip_departures:"id,trip_id,departure_date,end_date,capacity,seats_reserved,price_adult_override,price_child_override,status",
 trip_pickups:"id,trip_id,pickup_point_id,departure_time,extra_price,sort_order",
 trip_itinerary_items:"id,trip_id,day_number,start_time,title_ar,title_en,description_ar,description_en,sort_order",
 trip_extras:"id,trip_id,name_ar,name_en,price,per_person,is_active,sort_order",
 faq_categories:"id,slug,name_ar,name_en,sort_order,is_active",
 faqs:"id,category_id,trip_type_id,question_ar,question_en,answer_ar,answer_en,sort_order,is_active",
 blog_posts:"id,slug,title_ar,title_en,excerpt_ar,excerpt_en,body_ar,body_en,cover_image_url,cover_image_alt_ar,cover_image_alt_en,destination_id,trip_id,seo_title_ar,seo_title_en,seo_description_ar,seo_description_en,is_published,published_at",
 offers:"id,trip_id,label_ar,label_en,discount_percent,starts_at,ends_at,is_active",
 public_reviews:"id,trip_id,name,rating,comment_source_locale,comment_ar,comment_en,photos",
 content_pages:"id,page_key,title_ar,title_en,seo_title_ar,seo_title_en,seo_description_ar,seo_description_en,og_media_id,is_published",
 content_sections:"id,page_id,section_key,kind,eyebrow_ar,eyebrow_en,title_ar,title_en,body_ar,body_en,cta_label_ar,cta_label_en,cta_url,media_id,sort_order,is_visible",
 content_items:"id,section_id,icon_key,title_ar,title_en,body_ar,body_en,url,sort_order,is_visible",
 navigation_items:"id,placement,parent_id,label_ar,label_en,href,sort_order,is_visible,open_in_new_tab",
 site_settings:"key,value_text,value_ar,value_en,value_number,value_boolean,value_media_id,is_public",
 media_assets:"id,external_url,storage_bucket,storage_path,alt_ar,alt_en,is_public",
};

// One parallel read per table per request, shared by request messages, layouts and pages.
// Configured failures never fall back to sample business data, including partially failed reads.
export const getPublicCatalog = cache(async (): Promise<PublicCatalog> => {
 const client=createPublicServerClient();
 const configured=!!(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim());
 return loadPublicCatalog({configured,preview:async()=>{
  const {seedTables}=await import("../../supabase/seed/demo-data.mjs");const data=emptyTables();
  for(const table of seedTables)if(table.table in data)Object.assign(data,{[table.table]:table.rows});return data;
 },read:async(name)=>{
  if(!client)throw new Error("Public source unavailable");
  const rows: unknown[]=[];
  // Supabase caps responses: paginate rather than silently hide owner-added rows after 1000.
  for(let offset=0;;offset+=1000){const {data,error}=await client.from(name).select(projections[name]).order(name==="site_settings"?"key":"id").range(offset,offset+999);if(error)throw error;rows.push(...(data??[]));if((data?.length??0)<1000)break;}
  return rows;
 }});
});
