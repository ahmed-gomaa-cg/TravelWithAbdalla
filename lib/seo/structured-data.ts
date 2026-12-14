import { getLocalizedSetting, getTextSetting, type ResolvedSettings } from "../content/settings.ts";
import { pickText, type AppLocale } from "../i18n/localized.ts";
import { displayPrice, safeUrl, upcoming, type Faq, type PublicCatalog, type Query } from "../public/catalog.ts";
import { localizedPath, routeIsAvailable, routePath, type PublicRoute } from "./metadata.ts";
import { absoluteSiteUrl, resolveSiteUrl } from "./site-url.ts";

function firstQueryValue(query: Query, key: string): string {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** Uses the same category, search and trip-type rules as the visible FAQ component. */
export function visibleFaqs(catalog: PublicCatalog, typeId: string | undefined, query: Query, locale: AppLocale): Faq[] {
  const category = catalog.faq_categories.find((row) => row.slug === firstQueryValue(query, "category"));
  const search = firstQueryValue(query, "q").trim().toLocaleLowerCase(locale).slice(0, 200);
  return catalog.faqs.filter((faq) =>
    (!typeId || !faq.trip_type_id || faq.trip_type_id === typeId) &&
    (!category || faq.category_id === category.id) &&
    (!search || `${pickText(faq, "question", locale).value} ${pickText(faq, "answer", locale).value}`.toLocaleLowerCase(locale).includes(search))
  );
}

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function travelAgency(catalog: PublicCatalog, settings: ResolvedSettings, locale: AppLocale, base: URL, mediaUrl?: (id: string | null) => string | null): Record<string, unknown> {
  const name = getLocalizedSetting(settings, "branding.site_name", locale).value;
  const description = getLocalizedSetting(settings, "branding.tagline", locale).value;
  const logoId = settings.values["branding.logo_wordmark"];
  const logo = typeof logoId === "string" ? mediaUrl?.(logoId) : null;
  const phone = getTextSetting(settings, "contact.phone");
  const email = getTextSetting(settings, "contact.email");
  const address = getLocalizedSetting(settings, "contact.address", locale).value;
  const sameAs = ["social.facebook_url", "social.instagram_url"].map((key) => safeUrl(getTextSetting(settings, key))).filter((value): value is string => Boolean(value));
  return {
    "@type": "TravelAgency",
    "@id": `${base.href}#organization`,
    name,
    url: base.href,
    ...(description ? { description } : {}),
    ...(logo ? { logo } : {}),
    ...(phone ? { telephone: phone } : {}),
    ...(email ? { email } : {}),
    ...(address ? { address } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
}

function tripSchema(catalog: PublicCatalog, locale: AppLocale, slug: string, base: URL): Record<string, unknown> | null {
  const trip = catalog.trips.find((row) => row.slug === slug);
  if (!trip) return null;
  const path = routePath("trip", slug)!;
  const url = absoluteSiteUrl(localizedPath(path, locale), base);
  const departures = upcoming(catalog, trip.id);
  const departure = departures[0];
  const price = departure ? displayPrice(catalog, trip, departure).adult : null;
  const reviews = catalog.source === "live" ? catalog.public_reviews.filter((review) => review.trip_id === trip.id) : [];
  const rating = reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : null;
  return {
    "@type": "TouristTrip",
    "@id": `${url}#trip`,
    name: pickText(trip, "title", locale).value,
    description: pickText(trip, "summary", locale).value,
    url,
    provider: { "@id": `${base.href}#organization` },
    ...(departure && price !== null ? {
      offers: {
        "@type": "Offer",
        url,
        price,
        priceCurrency: "EGP",
        availability: departure.status === "open" && departure.seats_reserved < departure.capacity ? "https://schema.org/InStock" : "https://schema.org/SoldOut",
      },
    } : {}),
    ...(rating !== null ? {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: Math.round(rating * 100) / 100,
        ratingCount: reviews.length,
        bestRating: 5,
        worstRating: 1,
      },
    } : {}),
  };
}

function faqSchema(catalog: PublicCatalog, locale: AppLocale, rows: Faq[]): Record<string, unknown> | null {
  if (!rows.length) return null;
  return {
    "@type": "FAQPage",
    mainEntity: rows.map((faq) => ({
      "@type": "Question",
      name: pickText(faq, "question", locale).value,
      acceptedAnswer: { "@type": "Answer", text: pickText(faq, "answer", locale).value },
    })),
  };
}

export function buildStructuredData({catalog,settings,locale,route,slug,query={},configuredUrl=process.env.NEXT_PUBLIC_SITE_URL,mediaUrl}:{catalog:PublicCatalog;settings:ResolvedSettings;locale:AppLocale;route:PublicRoute;slug?:string;query?:Query;configuredUrl?:string;mediaUrl?:(id:string|null)=>string|null}): Record<string, unknown> | null {
  if (catalog.source !== "live" || catalog.unavailable || route === "booking" || !routeIsAvailable(catalog, settings, route, slug)) return null;
  const base = resolveSiteUrl(configuredUrl);
  const graph: Record<string, unknown>[] = [travelAgency(catalog, settings, locale, base, mediaUrl)];
  if (route === "trip" && slug) {
    const schema = tripSchema(catalog, locale, slug, base);
    if (schema) graph.push(schema);
  }
  if (route === "faq") {
    const schema = faqSchema(catalog, locale, visibleFaqs(catalog, undefined, query, locale));
    if (schema) graph.push(schema);
  }
  if (route === "type" && slug) {
    const type = catalog.trip_types.find((row) => row.slug === slug);
    const schema = faqSchema(catalog, locale, visibleFaqs(catalog, type?.id, {}, locale));
    if (schema) graph.push(schema);
  }
  return { "@context": "https://schema.org", "@graph": graph };
}
