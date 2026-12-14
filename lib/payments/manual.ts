import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/server";

export type PaymentInstructions = { instapayHandle:string|null; walletNumber:string|null; accountHolderName:string|null; instructions:{ar:string|null;en:string|null} };
export interface PaymentProvider { getInstructions(locale:"ar"|"en"):Promise<PaymentInstructions>; }
export class ManualPaymentProvider implements PaymentProvider {
 async getInstructions(locale:"ar"|"en"):Promise<PaymentInstructions>{
  const db=createServiceRoleClient();const keys=["payment.instapay_handle","payment.wallet_number","payment.account_holder_name","payment.instructions"];
  const {data,error}=await db.from("site_settings").select("key,value_text,value_ar,value_en").in("key",keys);if(error)throw new Error("payment_instructions_unavailable");
  const rows=new Map((data??[]).map(r=>[r.key,r]));const localized=rows.get("payment.instructions");return {instapayHandle:rows.get(keys[0])?.value_text??null,walletNumber:rows.get(keys[1])?.value_text??null,accountHolderName:rows.get(keys[2])?.value_text??null,instructions:{ar:localized?.value_ar??null,en:localized?.value_en??(locale==="en"?localized?.value_ar??null:null)}};
 }
}
