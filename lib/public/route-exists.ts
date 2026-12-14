import "server-only";
import { createPublicServerClient } from "../supabase/server";
import { emptyTables, publicCatalog, type PublicTables } from "./catalog";
/** Next 16 data-notFound loses the document shell. Route missing data through global 404.
 * A single anon existence projection here adds no private reads; page reads remain request-deduped.
 * null means unavailable: let the page show the localized source error, never pretend missing.
 */
export async function publicRouteExists(kind: string, slug: string): Promise<boolean|null> {
 const table: keyof PublicTables|undefined=({trips:"trips",destinations:"destinations","trip-types":"trip_types",blog:"blog_posts"} as Record<string,keyof PublicTables>)[kind];
 if(kind==="policies")return ["cancellation","privacy","terms"].includes(slug);
 if(!table)return null;
 const client=createPublicServerClient();
 if(client){try {const {data,error}=await client.from(table).select("id").eq("slug",slug).limit(1);return error?null:!!data?.length;}catch{return null;}}
 if(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim())return null;
 const {seedTables}=await import("../../supabase/seed/demo-data.mjs");const tables=emptyTables();for(const t of seedTables)if(t.table in tables)Object.assign(tables,{[t.table]:t.rows});
 return (publicCatalog(tables,"demo")[table] as {slug?:string}[]).some(row=>row.slug===slug);
}
