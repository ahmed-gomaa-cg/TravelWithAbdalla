import { z } from "zod";

export const egyptianPhone = /^01[0125]\d{8}$/;
export const bookingInputSchema = z.object({
  trip_id: z.string().uuid(), departure_id: z.string().uuid(), pickup_id: z.union([z.string().uuid(),z.literal("")]),
  adults: z.coerce.number().int().min(0).max(30), children: z.coerce.number().int().min(0).max(30), free_children: z.coerce.number().int().min(0).max(30),
  extra_ids: z.array(z.string().uuid()).max(30).default([]),
  customer_name: z.string().trim().min(2).max(120), customer_phone: z.string().trim().regex(egyptianPhone),
  customer_email: z.union([z.literal(""), z.string().trim().email().max(254)]).optional(), notes: z.string().max(2000).optional(),
  source: z.enum(["website", "whatsapp"]), locale: z.enum(["ar", "en"]), turnstile_token: z.string().optional(),
}).refine((v) => v.adults + v.children + v.free_children > 0, { path: ["adults"], message: "travellers_required" });
export type BookingInput = z.infer<typeof bookingInputSchema>;
export function bookingSuccessPath(source:BookingInput["source"],locale:BookingInput["locale"],ref:string){return source==="website"?`${locale==="en"?"/en":""}/booking/${ref}`:null;}
export const inquiryInputSchema = z.object({ kind:z.enum(["contact","group","private_yacht"]), name:z.string().trim().min(2).max(120), phone:z.union([z.literal(""),z.string().regex(egyptianPhone)]).optional(), email:z.union([z.literal(""),z.string().email().max(254)]).optional(), organization:z.string().max(200).optional(), people:z.preprocess(v=>v===""?undefined:v,z.coerce.number().int().min(1).max(10000).optional()), date:z.union([z.literal(""),z.string().date()]).optional(), message:z.string().trim().min(5).max(3000), locale:z.enum(["ar","en"]), turnstile_token:z.string().optional() }).refine(v=>!!v.phone||!!v.email,{path:["phone"],message:"contact_required"});
export function sanitizeUtm(input: unknown): Record<string,string> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const allowed = new Set(["utm_source","utm_medium","utm_campaign","utm_term","utm_content"]);
  const result:Record<string,string>={};
  for(const [key,value] of Object.entries(input as Record<string,unknown>)) if(allowed.has(key)&&typeof value==="string") { const clean=value.replace(/[<>\u0000-\u001f]/g,"").trim().slice(0,120); if(clean) result[key]=clean; }
  return result;
}
export type PriceInput={adultPrice:number;childPrice:number;adults:number;children:number;freeChildren:number;pickupExtra:number;extras:{price:number;perPerson:boolean}[];discountPercent:number;depositPercent:number};
export function estimatePrice(p:PriceInput){const travellers=p.adults+p.children+p.freeChildren;const subtotal=p.adults*p.adultPrice+p.children*p.childPrice+p.pickupExtra*travellers+p.extras.reduce((s,e)=>s+e.price*(e.perPerson?travellers:1),0);const discount=Math.round(subtotal*p.discountPercent/100*100)/100;const total=Math.round((subtotal-discount)*100)/100;return {subtotal,discount,total,deposit:Math.round(total*p.depositPercent)/100};}
export function bookingErrorKey(error:string){const known=["not_enough_seats","rate_limited","departure_closed","invalid_pickup","invalid_extra","invalid_phone","turnstile_failed","service_not_configured","booking_unavailable"];return known.includes(error)?error:"booking_unavailable";}
