import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
const db=new PGlite();
try {
 for(const sql of [
  `create role anon; create role authenticated; create role service_role; create schema auth; create schema storage; create schema extensions;`,
  `create table auth.users(id uuid primary key default gen_random_uuid(),email text); create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;`,
  `create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]); create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text); create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1,'/') $$; grant usage on schema storage to anon,authenticated,service_role; grant select,insert,update,delete on storage.objects to anon,authenticated,service_role; grant select on storage.buckets to anon,authenticated,service_role; alter table storage.objects enable row level security;`
 ]) await db.exec(sql);
 const migrations=(await readdir("supabase/migrations")).filter(f=>f.endsWith(".sql")).sort();
 for(const file of migrations){console.log(`APPLY ${file}`);await db.exec(await readFile(join("supabase/migrations",file),"utf8"));}
 await db.exec(await readFile("supabase/seed.sql","utf8"));
 for(const file of (await readdir("supabase/tests")).filter(f=>/^\d.*\.sql$/.test(f)).sort()){
  console.log(`TEST ${file}`);let sql=await readFile(join("supabase/tests",file),"utf8");
  for(const include of ["_helpers.sql","_fixtures.sql"]){const included=await readFile(join("supabase/tests",include),"utf8");sql=sql.split(`\\ir ${include}`).join(included);}
  sql=sql.split("\n").filter(line=>!line.startsWith("\\set ")).join("\n");
  await db.exec(sql);
 }
 console.log(`PGlite applied ${migrations.length} migrations, seed.sql, and SQL tests.`);
}catch(error){console.error(error);process.exitCode=1;}finally{await db.close();}
