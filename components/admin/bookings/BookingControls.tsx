"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ConfirmButton, FormFeedback, Money, Select, Text, Textarea } from "@/components/admin/ui";
import { getBookingReceipt, recordBookingPayment, saveBookingNotes, setBookingStatus, updateBookingPayment } from "@/app/admin/(panel)/bookings/actions";
import { money, date, paymentTransitions, transitions, type Booking, type Payment } from "@/lib/admin/bookings/core";
import copy from "@/messages/admin/bookings.json";

const button="inline-flex min-h-11 items-center justify-center rounded-md border border-line bg-white px-4 py-2 text-navy disabled:opacity-50";
type Result<T=unknown>={ok:true;data:T}|{ok:false;error:string;code?:string};
type ReceiptFeedback={message:string;error:boolean};
const receiptTypes=["image/jpeg","image/png","image/webp","application/pdf"];

function message(result:Result) {
 if(result.ok)return copy.saved;
 if(result.code==="invalid_transition")return copy.invalidTransition;
 if(result.code==="not_enough_seats")return copy.notEnoughSeats;
 if(result.code==="missing_payment_receipt_migration")return copy.receiptMigrationMissing;
 return result.error;
}
function clientReceiptValid(file:File) {
 return file.size>0&&file.size<=5*1024*1024&&receiptTypes.includes(file.type);
}
export async function parseReceiptResponse<T>(response:Response):Promise<Result<T>> {
 try {
  const value=await response.json() as {ok?:unknown;data?:unknown;error?:unknown;code?:unknown};
  if(value?.ok===true&&response.ok)return {ok:true,data:value.data as T};
  if(value?.ok===false)return {ok:false,error:typeof value.error==="string"?value.error:copy.receiptFailed,code:typeof value.code==="string"?value.code:undefined};
 } catch {
  // Fall through to the localized generic message for proxies and non-JSON errors.
 }
 return {ok:false,error:copy.receiptFailed};
}

export function BookingControls({booking,payments}:{booking:Booking;payments:Payment[]}) {
 const router=useRouter();
 const [pending,start]=useTransition();
 const [feedback,setFeedback]=useState<Result>();
 const [receiptLinks,setReceiptLinks]=useState<Record<string,string>>({});
 const [receiptPending,setReceiptPending]=useState<string|null>(null);
 const [receiptFeedback,setReceiptFeedback]=useState<Record<string,ReceiptFeedback>>({});
 const controlsPending=pending||receiptPending!==null;

 function run(task:()=>Promise<Result>){start(async()=>{const result=await task();setFeedback(result);if(result.ok)router.refresh();});}
 function clearReceiptLink(paymentId:string){setReceiptLinks(current=>{if(!(paymentId in current))return current;const next={...current};delete next[paymentId];return next;});}
 async function submitExistingReceipt(payment:Payment,formElement:HTMLFormElement){
  const form=new FormData(formElement);
  const file=form.get("file");
  if(!(file instanceof File)||!clientReceiptValid(file)){
   setReceiptFeedback(current=>({...current,[payment.id]:{message:copy.receiptInvalid,error:true}}));
   return;
  }
  setReceiptPending(payment.id);
  setReceiptFeedback(current=>{const next={...current};delete next[payment.id];return next;});
  try {
   const upload=new FormData();upload.set("paymentId",payment.id);upload.set("file",file);
   const response=await fetch("/admin/bookings/receipts",{method:"POST",body:upload});
   const result=await parseReceiptResponse<null>(response);
   if(!result.ok){setReceiptFeedback(current=>({...current,[payment.id]:{message:message(result),error:true}}));return;}
   clearReceiptLink(payment.id);
   setReceiptFeedback(current=>({...current,[payment.id]:{message:payment.receipt_path?copy.receiptReplaced:copy.receiptAttached,error:false}}));
   formElement.reset();
   router.refresh();
  } catch {
   setReceiptFeedback(current=>({...current,[payment.id]:{message:copy.receiptFailed,error:true}}));
  } finally {
   setReceiptPending(null);
  }
 }

 return <div className="grid min-w-0 gap-6">
  <section className="rounded-xl border border-line bg-white p-4"><h2 className="mb-3 font-semibold">{copy.adminNotes}</h2><form key={booking.admin_notes??""} onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);run(()=>saveBookingNotes({id:booking.id,note:form.get("note")}));}} className="grid gap-3"><Textarea name="note" label={copy.adminNotes} defaultValue={booking.admin_notes??""} maxLength={2000}/><button className={button} disabled={controlsPending}>{copy.saveNotes}</button></form></section>
  <section className="rounded-xl border border-line bg-white p-4"><h2 className="mb-3 font-semibold">{copy.changeStatus}</h2><form onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);const submitter=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;run(()=>setBookingStatus({id:booking.id,status:submitter.value,note:form.get("note")}));}} className="grid gap-3"><Textarea name="note" label={copy.optionalNote} maxLength={2000}/><div className="flex flex-wrap gap-2">{transitions[booking.status].map(status=>status==="cancelled"?<ConfirmButton key={status} type="submit" name="status" value={status} className={`${button} text-rose-800`} disabled={controlsPending} confirmLabel={copy.cancelConfirm}>{copy.statuses[status]}</ConfirmButton>:<button key={status} type="submit" name="status" value={status} className={button} disabled={controlsPending}>{copy.statuses[status]}</button>)}</div></form></section>
  <section className="rounded-xl border border-line bg-white p-4"><h2 className="mb-3 font-semibold">{copy.payments}</h2><div className="grid gap-4">{payments.map(payment=><article key={payment.id} className="grid gap-2 rounded-md border border-line p-3">
   <p>{money(payment.amount)}</p><p>{`${copy.methods[payment.method]} · ${copy.paymentStatuses[payment.status]}`}</p><p>{date(payment.created_at,true)}</p>{payment.provider_ref&&<p className="break-words">{payment.provider_ref}</p>}{payment.note&&<p className="break-words">{payment.note}</p>}
   {payment.receipt_path&&<button className={button} type="button" disabled={controlsPending} onClick={()=>start(async()=>{const result=await getBookingReceipt({id:payment.id});setFeedback(result);if(result.ok){setReceiptLinks(current=>({...current,[payment.id]:result.data}));setTimeout(()=>clearReceiptLink(payment.id),55000);}})}>{copy.viewReceipt}</button>}
   {receiptLinks[payment.id]&&<a className={button} href={receiptLinks[payment.id]} target="_blank" rel="noopener noreferrer">{copy.viewReceipt}</a>}
   <form data-receipt-payment={payment.id} className="grid gap-2" onSubmit={event=>{event.preventDefault();void submitExistingReceipt(payment,event.currentTarget);}}>
    <Text label={copy.receipt} name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"/>
    <button className={button} disabled={controlsPending}>{receiptPending===payment.id?copy.receiptUploading:payment.receipt_path?copy.replaceReceipt:copy.attachReceipt}</button>
    <FormFeedback message={receiptFeedback[payment.id]?.message} error={receiptFeedback[payment.id]?.error}/>
   </form>
   {paymentTransitions[payment.status]?.length>0&&<form onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);run(()=>updateBookingPayment({id:payment.id,status:form.get("status"),note:form.get("note")}));}} className="grid gap-2"><Select label={copy.paymentStatus} name="status">{paymentTransitions[payment.status].map(status=><option key={status} value={status}>{copy.paymentStatuses[status as keyof typeof copy.paymentStatuses]}</option>)}</Select><Textarea label={copy.optionalNote} name="note" maxLength={2000}/><ConfirmButton className={button} type="submit" disabled={controlsPending} confirmLabel={copy.paymentConfirm}>{copy.updatePayment}</ConfirmButton></form>}
  </article>)}</div></section>
  <section className="rounded-xl border border-line bg-white p-4"><h2 className="mb-3 font-semibold">{copy.recordPayment}</h2><form className="grid gap-3" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);run(async()=>{let receiptPath:string|null=null;const file=form.get("file");if(file instanceof File&&file.size){if(!clientReceiptValid(file))return {ok:false,error:copy.receiptInvalid};const upload=new FormData();upload.set("bookingId",booking.id);upload.set("file",file);try{const response=await fetch("/admin/bookings/receipts",{method:"POST",body:upload});const uploaded=await parseReceiptResponse<string>(response);if(!uploaded.ok)return uploaded;if(typeof uploaded.data!=="string")return {ok:false,error:copy.receiptFailed};receiptPath=uploaded.data;}catch{return {ok:false,error:copy.receiptFailed};}}return recordBookingPayment({id:booking.id,amount:form.get("amount"),method:form.get("method"),status:form.get("status"),reference:form.get("reference"),note:form.get("note"),receiptPath});});}}>
   <Money label={copy.amount} name="amount" required min="0.01"/><Select label={copy.method} name="method">{(["instapay","wallet","cash"] as const).map(method=><option key={method} value={method}>{copy.methods[method]}</option>)}</Select><Select label={copy.paymentStatus} name="status" defaultValue="confirmed">{Object.entries(copy.paymentStatuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}</Select><Text label={copy.reference} name="reference" maxLength={200}/><Textarea label={copy.paymentNote} name="note" maxLength={2000}/><Text label={copy.receipt} name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"/><button className={button} disabled={controlsPending}>{copy.recordPayment}</button>
  </form></section>
  <div aria-live="polite">{pending&&<p>{copy.busy}</p>}<FormFeedback message={feedback?message(feedback):undefined} error={feedback?!feedback.ok:false}/></div>
 </div>;
}
