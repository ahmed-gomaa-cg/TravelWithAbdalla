"use client";

import { useEffect, type ReactNode } from "react";
import { trackAnalytics } from "@/lib/analytics/events";
import type { AppLocale } from "@/lib/i18n/localized";

export function TripViewEvent({ tripSlug, locale }: { tripSlug: string; locale: AppLocale }) {
  useEffect(() => {
    trackAnalytics({ name: "view_trip", params: { trip_slug: tripSlug, locale } });
  }, [tripSlug, locale]);
  return null;
}

export function TrackedWhatsAppLink({ href, locale, source, tripSlug, className, ariaLabel, children }:{href:string;locale:AppLocale;source:"floating"|"contact"|"booking_success";tripSlug?:string;className?:string;ariaLabel?:string;children:ReactNode}) {
  return <a className={className} href={href} target="_blank" rel="noopener noreferrer" aria-label={ariaLabel} onClick={() => trackAnalytics({ name: "whatsapp_click", params: { locale, source, ...(tripSlug ? { trip_slug: tripSlug } : {}) } })}>{children}</a>;
}
