"use server";
import "server-only";
import { z } from "zod";
import { createAdminSessionClient } from "../../supabase/admin-session";
import { adminAction } from "../action";
import { cairoLocalToIso } from "./time";
const schema=z.object({id:z.string().uuid().nullable(),trip_id:z.string().uuid(),label_ar:z.string().min(1),label_en:z.string().nullable(),discount_percent:z.number().min(1).max(90),starts_local:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),ends_local:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),is_active:z.boolean()});
export const saveOffer=adminAction({schema,role:"owner",paths:["/admin/offers"],publicPaths:["/offers","/trips"],handler:async(input)=>{const starts_at=cairoLocalToIso(input.starts_local),ends_at=cairoLocalToIso(input.ends_local);if(ends_at<=starts_at)throw {code:"invalid_request"};const {id,...rest}=input;const db=await createAdminSessionClient();const values={trip_id:rest.trip_id,label_ar:rest.label_ar,label_en:rest.label_en,discount_percent:rest.discount_percent,starts_at,ends_at,is_active:rest.is_active};const result=id?await db.from("offers").update(values).eq("id",id):await db.from("offers").insert(values);if(result.error)throw result.error;return true;}});
