import "server-only";
import { cookies } from "next/headers";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { checkBookingView } from "@/lib/booking/actions";
import { ManualPaymentProvider } from "@/lib/payments/manual";
import { seatHoldApplies } from "@/lib/booking/seat-hold";
import { pickText } from "@/lib/i18n/localized";
import { formatCairoDateTime, formatMoney, formatNumber } from "@/lib/i18n/format";
import { BookingLookup } from "./BookingLookup";

export async function BookingStatusView({bookingRef,locale,labels,demo=false}:{bookingRef:string;locale:"ar"|"en";labels:Record<string,string>;demo?:boolean}){
 const token=(await cookies()).get("twa_booking_view")?.value;const verified=token?await checkBookingView(token):null;
 if(!verified||verified.ref!==bookingRef)return <BookingLookup locale={locale} labels={labels} bookingRef={bookingRef} demo={demo}/>;
 let view:{b:{status:string;trip_id:string;departure_id:string;pickup_id:string|null;adults:number;children:number;free_children:number;total:number;deposit:number;paid:number;hold_expires_at:string|null;locale:"ar"|"en"};name:string;date:string;pickupName:string;payment:Awaited<ReturnType<ManualPaymentProvider["getInstructions"]>>|null}|null=null;
 try{
  const db=createServiceRoleClient();const {data,error}=await db.rpc("lookup_booking",{p_ref:bookingRef,p_phone:verified.phone});
  if(!error&&data){const b=data as {status:string;trip_id:string;departure_id:string;pickup_id:string|null;adults:number;children:number;free_children:number;total:number;deposit:number;paid:number;hold_expires_at:string|null;locale:"ar"|"en"};
   const [{data:trip},{data:departure},{data:pickup}]=await Promise.all([db.from("trips").select("title_ar,title_en").eq("id",b.trip_id).maybeSingle(),db.from("trip_departures").select("departure_date").eq("id",b.departure_id).maybeSingle(),b.pickup_id?db.from("pickup_points").select("name_ar,name_en").eq("id",b.pickup_id).maybeSingle():Promise.resolve({data:null})]);
   const name=trip?pickText(trip,"title",b.locale).value:labels.bookingStatus;const date=departure?new Intl.DateTimeFormat(locale==="ar"?"ar-EG-u-nu-latn":"en-GB",{dateStyle:"long",timeZone:"Africa/Cairo"}).format(new Date(`${departure.departure_date}T12:00:00+02:00`)):"";const pickupName=pickup?pickText(pickup,"name",locale).value:labels.localPickup;const payment=b.status==="awaiting_payment"?await new ManualPaymentProvider().getInstructions(locale):null;view={b,name,date,pickupName,payment};
  }
 }catch{view=null;}
 if(!view)return <BookingLookup locale={locale} labels={labels} bookingRef={bookingRef} demo={demo}/>;
 const {b,name,date,pickupName,payment}=view;const money=(n:number)=>formatMoney(n,locale,labels.currency);
 return <section className="booking-status"><h2>{labels.bookingStatus}</h2><p><strong>{labels.reference}:</strong> <bdi>{bookingRef}</bdi></p><p><strong>{labels.bookingStatus}:</strong> {labels[b.status]??b.status}</p><p><strong>{labels.tripLabel}:</strong> {name}</p><p><strong>{labels.date}:</strong> {date}</p><p><strong>{labels.pickup}:</strong> {pickupName}</p><p><strong>{labels.adults}:</strong> {formatNumber(b.adults,locale)} · <strong>{labels.child}:</strong> {formatNumber(b.children+b.free_children,locale)}</p><p><strong>{labels.totalAmount}:</strong> {money(b.total)}</p><p><strong>{labels.depositAmount}:</strong> {money(b.deposit)}</p><p><strong>{labels.paidAmount}:</strong> {money(b.paid)}</p>{seatHoldApplies(b.status,b.hold_expires_at)&&<p><strong>{labels.holdDeadline}:</strong> {formatCairoDateTime(b.hold_expires_at as string,locale)}</p>}
  {payment&&<section><h3>{labels.paymentInfo}</h3>{payment.instapayHandle&&<p><strong>{labels.instapay}:</strong> <bdi>{payment.instapayHandle}</bdi></p>}{payment.walletNumber&&<p><strong>{labels.wallet}:</strong> <bdi>{payment.walletNumber}</bdi></p>}{payment.accountHolderName&&<p><strong>{labels.accountHolder}:</strong> {payment.accountHolderName}</p>}{payment.instructions[locale]&&<p>{payment.instructions[locale]}</p>}</section>}</section>;
}
