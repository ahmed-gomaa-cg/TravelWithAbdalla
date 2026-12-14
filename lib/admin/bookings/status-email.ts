import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import arMessages from "../../../messages/ar.json";
import enMessages from "../../../messages/en.json";
import { deliverEmail, isEmailConfigured, type EmailDeliveryDependencies } from "../../email/delivery";
import { formatNumber, formatTime } from "../../i18n/format";
import { renderTemplate, templateBodyFor, validateMessageTemplate, type MessageTemplate } from "../../content/templates";
import { bookingDateLabel } from "../../booking/whatsapp";
import type { BookingStatus } from "./core";

export const statusEmailTemplateKeys = {
  awaiting_payment: "email.booking_status_awaiting_payment",
  confirmed: "email.booking_status_confirmed",
  cancelled: "email.booking_status_cancelled",
} as const;

type NotifyingStatus = keyof typeof statusEmailTemplateKeys;
type StatusEmailEnvironment = EmailDeliveryDependencies["env"] & { NEXT_PUBLIC_SITE_URL?: string };
type StatusEmailDependencies = {
  env?: StatusEmailEnvironment;
  fetchImpl?: typeof fetch;
};
type LocalizedName = { title_ar?: string | null; title_en?: string | null; name_ar?: string | null; name_en?: string | null };
type BookingRow = {
  customer_name: string;
  customer_email: string | null;
  locale: "ar" | "en";
  ref_code: string;
  deposit_amount: number;
  trip_id: string;
  pickup_id: string | null;
  trips: LocalizedName | LocalizedName[] | null;
  trip_departures: { departure_date: string } | { departure_date: string }[] | null;
  pickup_points: LocalizedName | LocalizedName[] | null;
};
type SettingRow = { key: string; value_text: string | null; value_ar: string | null; value_en: string | null; value_number: number | null };

function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

export function bookingTrackingUrl(siteUrl: string | undefined, locale: "ar" | "en", ref: string) {
  if (!siteUrl?.trim()) return null;
  try {
    const url = new URL(siteUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.pathname = `${url.pathname.replace(/\/+$/, "")}${locale === "en" ? "/en" : ""}/booking/${encodeURIComponent(ref)}`;
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function isNotifyingStatus(status: BookingStatus): status is NotifyingStatus {
  return Object.hasOwn(statusEmailTemplateKeys, status);
}

function localizedName(row: LocalizedName | null, locale: "ar" | "en") {
  if (!row) return null;
  const arabic = row.title_ar ?? row.name_ar ?? null;
  const english = row.title_en ?? row.name_en ?? null;
  return locale === "en" ? english || arabic : arabic;
}

function pickupTimeLabel(value: string | null, locale: "ar" | "en") {
  if (!value) return (locale === "ar" ? arMessages.Site : enMessages.Site).emailBookingTimeNotSpecified;
  return formatTime(value, locale);
}

export async function sendBookingStatusEmail(
  db: SupabaseClient,
  bookingId: string,
  status: BookingStatus,
  dependencies: StatusEmailDependencies = {},
) {
  if (!isNotifyingStatus(status)) return;
  const env = dependencies.env ?? process.env;
  if (!isEmailConfigured(env)) return;
  try {
    const { data, error } = await db
      .from("bookings")
      .select("customer_name,customer_email,locale,ref_code,deposit_amount,trip_id,pickup_id,trips(title_ar,title_en),trip_departures(departure_date),pickup_points(name_ar,name_en)")
      .eq("id", bookingId)
      .maybeSingle();
    if (error) throw error;
    const booking = data as BookingRow | null;
    if (!booking?.customer_email) return;
    const trackingUrl = bookingTrackingUrl(env.NEXT_PUBLIC_SITE_URL, booking.locale, booking.ref_code);
    if (!trackingUrl) return;

    const templateKey = statusEmailTemplateKeys[status];
    const templateQuery = db.from("message_templates").select("key,channel,body_ar,body_en,placeholders").eq("key", templateKey).eq("channel", "email").eq("is_active", true).maybeSingle();
    const settingsQuery = status === "awaiting_payment"
      ? db.from("site_settings").select("key,value_text,value_ar,value_en,value_number").in("key", ["booking.seat_hold_hours", "payment.instapay_handle", "payment.wallet_number", "payment.account_holder_name", "payment.instructions"])
      : Promise.resolve({ data: [] as SettingRow[], error: null });
    const pickupTimeQuery = status === "confirmed" && booking.pickup_id
      ? db.from("trip_pickups").select("departure_time").eq("trip_id", booking.trip_id).eq("pickup_point_id", booking.pickup_id).maybeSingle()
      : Promise.resolve({ data: null, error: null });
    const [templateResult, settingsResult, pickupTimeResult] = await Promise.all([templateQuery, settingsQuery, pickupTimeQuery]);
    if (templateResult.error || settingsResult.error || pickupTimeResult.error) throw templateResult.error ?? settingsResult.error ?? pickupTimeResult.error;
    const template = templateResult.data as MessageTemplate | null;
    if (!template || template.channel !== "email" || !validateMessageTemplate(template.key, template.body_ar).ok || (template.body_en && !validateMessageTemplate(template.key, template.body_en).ok)) return;

    const trip = localizedName(one(booking.trips), booking.locale);
    const departure = one(booking.trip_departures);
    if (!trip || !departure?.departure_date) return;
    const messages = booking.locale === "ar" ? arMessages.Site : enMessages.Site;
    const settings = new Map((settingsResult.data ?? []).map((row: SettingRow) => [row.key, row]));
    const instructions = settings.get("payment.instructions");
    const paymentDetails = [
      settings.get("payment.instapay_handle")?.value_text,
      settings.get("payment.wallet_number")?.value_text,
      settings.get("payment.account_holder_name")?.value_text,
      booking.locale === "en" ? instructions?.value_en || instructions?.value_ar : instructions?.value_ar,
    ].filter((value): value is string => Boolean(value?.trim())).join("\n");
    if (status === "awaiting_payment" && !paymentDetails) return;
    const pickup = localizedName(one(booking.pickup_points), booking.locale) ?? messages.localPickup;
    const values = {
      customer_name: booking.customer_name,
      ref: booking.ref_code,
      trip_name: trip,
      date: bookingDateLabel(departure.departure_date, booking.locale),
      deposit_amount: formatNumber(Number(booking.deposit_amount), booking.locale),
      hold_hours: formatNumber(Number(settings.get("booking.seat_hold_hours")?.value_number ?? 24), booking.locale),
      payment_details: paymentDetails,
      pickup,
      pickup_time: pickupTimeLabel((pickupTimeResult.data as { departure_time?: string } | null)?.departure_time ?? null, booking.locale),
      tracking_url: trackingUrl,
    };
    const body = templateBodyFor(template, booking.locale).value;
    const subject = {
      awaiting_payment: messages.emailBookingAwaitingPaymentSubject,
      confirmed: messages.emailBookingConfirmedSubject,
      cancelled: messages.emailBookingCancelledSubject,
    }[status].replace("{ref}", booking.ref_code);
    await deliverEmail(booking.customer_email, subject, renderTemplate(body, values), {
      env,
      fetchImpl: dependencies.fetchImpl,
      failureLog: "booking_status_email_failed",
    });
  } catch {
    console.warn("booking_status_email_failed");
  }
}
