import { requireStaff } from "@/lib/admin/auth";
import { attachBookingPaymentReceipt, uploadBookingReceipt } from "../actions";
import copy from "@/messages/admin/bookings.json";

// A module-local multipart handler avoids the framework's 1 MiB Server Action
// request limit without changing shared Next configuration. The actual write
// still passes through the same adminAction/auth/schema/demo guard.
export async function POST(request:Request){
 await requireStaff();
 if(request.headers.get("origin")!==new URL(request.url).origin)return Response.json({ok:false,error:copy.receiptFailed},{status:403});
 const limit=5*1024*1024+65536;
 if(Number(request.headers.get("content-length")??0)>limit)return Response.json({ok:false,error:copy.receiptInvalid},{status:413});
 const reader=request.body?.getReader();if(!reader)return Response.json({ok:false,error:copy.receiptInvalid},{status:400});
 const chunks:Uint8Array[]=[];let size=0;
 while(true){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>limit){await reader.cancel();return Response.json({ok:false,error:copy.receiptInvalid},{status:413});}chunks.push(next.value);}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 try{
  const form=await new Response(bytes,{headers:{"Content-Type":request.headers.get("content-type")??""}}).formData();
  const result=form.has("paymentId")?await attachBookingPaymentReceipt(form):await uploadBookingReceipt(form);
  return Response.json(result,{headers:{"Cache-Control":"private, no-store"}});
 }catch{return Response.json({ok:false,error:copy.receiptInvalid},{status:400});}
}
