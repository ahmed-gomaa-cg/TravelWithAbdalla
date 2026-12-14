import { getLocalizedSetting, type ResolvedSettings } from "../content/settings.ts";
import { pickText, type AppLocale } from "../i18n/localized.ts";
import { safeUrl, type PublicCatalog, type TextRow } from "../public/catalog.ts";
import { absoluteSiteUrl, isPublicProductionUrl, resolveSiteUrl } from "./site-url.ts";

export type PublicRoute = "home" | "trips" | "trip" | "type" | "destinations" | "destination" | "offers" | "blog" | "post" | "about" | "groups" | "contact" | "faq" | "policy" | "booking";

const TYPE_ALIASES = new Set(["day-use", "yachts", "packages", "sightseeing"]);
const CONTENT_PAGE_KEYS: Partial<Record<PublicRoute, string>> = {
  home: "home",
  about: "about",
  groups: "groups",
  contact: "contact",
};

function compact(value: string, max: number): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

function localized(row: TextRow | undefined, field: string, locale: AppLocale): string {
  return row ? compact(pickText(row, field, locale).value, field.includes("description") || field === "summary" || field === "excerpt" || field === "intro" || field === "body" ? 320 : 180) : "";
}

export function canonicalTypePath(slug: string): string {
  const encoded = encodeURIComponent(slug);
  return TYPE_ALIASES.has(slug) ? `/${encoded}` : `/trip-types/${encoded}`;
}

export function routePath(route: PublicRoute, slug?: string): string | null {
  const encoded = slug ? encodeURIComponent(slug) : "";
  switch (route) {
    case "home": return "/";
    case "trips": return "/trips";
    case "trip": return slug ? `/trips/${encoded}` : null;
    case "type": return slug ? canonicalTypePath(slug) : null;
    case "destinations": return "/destinations";
    case "destination": return slug ? `/destinations/${encoded}` : null;
    case "offers": return "/offers";
    case "blog": return "/blog";
    case "post": return slug ? `/blog/${encoded}` : null;
    case "about": return "/about";
    case "groups": return "/groups";
    case "contact": return "/contact";
    case "faq": return "/faq";
    case "policy": return slug ? `/policies/${encoded}` : null;
    case "booking": return null;
  }
}

export function localizedPath(path: string, locale: AppLocale): string {
  if (locale === "ar") return path;
  return path === "/" ? "/en" : `/en${path}`;
}

function contentPageKey(route: PublicRoute, slug?: string): string | undefined {
  return route === "policy" && slug ? `policy-${slug}` : CONTENT_PAGE_KEYS[route];
}

function feature(settings: ResolvedSettings, key: string): boolean {
  return settings.values[`features.${key}`] === true;
}

export function routeIsAvailable(catalog: PublicCatalog, settings: ResolvedSettings, route: PublicRoute, slug?: string): boolean {
  if (catalog.unavailable || route === "booking") return false;
  const pageKey = contentPageKey(route, slug);
  if (pageKey && !catalog.content_pages.some((page) => page.page_key === pageKey)) return false;
  switch (route) {
    case "trip": return catalog.trips.some((trip) => trip.slug === slug);
    case "type": return catalog.trip_types.some((type) => type.slug === slug);
    case "destination": return catalog.destinations.some((destination) => destination.slug === slug);
    case "post": return feature(settings, "show_blog") && catalog.blog_posts.some((post) => post.slug === slug);
    case "blog": return feature(settings, "show_blog");
    case "offers": return feature(settings, "show_offers");
    case "groups": return feature(settings, "show_group_inquiries");
    case "policy": return ["cancellation", "privacy", "terms"].includes(slug ?? "");
    default: return true;
  }
}

function routeRow(catalog: PublicCatalog, route: PublicRoute, slug?: string): TextRow | undefined {
  if (route === "trip") return catalog.trips.find((row) => row.slug === slug);
  if (route === "type") return catalog.trip_types.find((row) => row.slug === slug);
  if (route === "destination") return catalog.destinations.find((row) => row.slug === slug);
  if (route === "post") return catalog.blog_posts.find((row) => row.slug === slug);
  const pageKey = contentPageKey(route, slug);
  return pageKey ? catalog.content_pages.find((row) => row.page_key === pageKey) : undefined;
}

function primaryField(route: PublicRoute): string {
  return route === "type" || route === "destination" ? "name" : "title";
}

function fallbackDescription(catalog: PublicCatalog, route: PublicRoute, row: TextRow | undefined, locale: AppLocale, labels: Record<string, string>): string {
  const field = route === "trip" ? "summary" : route === "destination" ? "description" : route === "type" ? "intro" : route === "post" ? "excerpt" : "";
  if (field) {
    const value = localized(row, field, locale);
    if (value) return value;
  }
  const page = row && "page_key" in row ? row : undefined;
  if (page) {
    const section = catalog.content_sections.find((candidate) => candidate.page_id === page.id && (localized(candidate as TextRow, "body", locale) || localized(candidate as TextRow, "title", locale)));
    const value = localized(section as TextRow | undefined, "body", locale) || localized(section as TextRow | undefined, "title", locale);
    if (value) return value;
  }
  const home = catalog.content_pages.find((candidate) => candidate.page_key === "home");
  return localized(home, "seo_description", locale) || compact(labels.footerAbout ?? labels[route] ?? "", 320);
}

export type ResolvedPageSeo = {
  title: string;
  description: string;
  canonical: string | null;
  languages: Record<"ar" | "en" | "x-default", string> | null;
  noIndex: boolean;
  siteName: string;
  ogImage: string | null;
  ogMediaId: string | null;
};

export function resolvePageSeo({ catalog, settings, labels, locale, route, slug, configuredUrl = process.env.NEXT_PUBLIC_SITE_URL }:{catalog:PublicCatalog;settings:ResolvedSettings;labels:Record<string,string>;locale:AppLocale;route:PublicRoute;slug?:string;configuredUrl?:string}): ResolvedPageSeo {
  const base = resolveSiteUrl(configuredUrl);
  const row = routeRow(catalog, route, slug);
  const brand = compact(getLocalizedSetting(settings, "branding.site_name", locale).value, 120);
  const ownerTitle = localized(row, "seo_title", locale);
  const fallbackTitle = localized(row, primaryField(route), locale) || compact(labels[route === "booking" ? "bookingStatus" : route] ?? labels.trips ?? brand, 180);
  const title = ownerTitle || (fallbackTitle === brand ? brand : `${fallbackTitle} | ${brand}`);
  const description = localized(row, "seo_description", locale) || fallbackDescription(catalog, route, row, locale, labels);
  const path = routePath(route, slug);
  const available = routeIsAvailable(catalog, settings, route, slug);
  const noIndex = !available || catalog.source !== "live" || !isPublicProductionUrl(base);
  const canonical = path && route !== "booking" ? absoluteSiteUrl(localizedPath(path, locale), base) : null;
  const languages = path && route !== "booking" ? {
    ar: absoluteSiteUrl(localizedPath(path, "ar"), base),
    en: absoluteSiteUrl(localizedPath(path, "en"), base),
    "x-default": absoluteSiteUrl(localizedPath(path, "ar"), base),
  } : null;
  let ogImage: string | null = null;
  let ogMediaId: string | null = null;
  if (route === "trip" && slug && available) ogImage = absoluteSiteUrl(`/api/og/trips/${encodeURIComponent(slug)}/${locale}`, base);
  else if (route === "post" && row) ogImage = safeUrl(row.cover_image_url) ?? null;
  else if (route === "destination" && row) ogImage = safeUrl(row.cover_image_url) ?? null;
  else if (row && "og_media_id" in row && typeof row.og_media_id === "string") ogMediaId = row.og_media_id;
  if (!ogImage && !ogMediaId && route !== "booking" && typeof settings.values["branding.default_share_image"] === "string") ogMediaId = settings.values["branding.default_share_image"];
  if (!ogImage && !ogMediaId && route !== "booking") ogImage = absoluteSiteUrl(`/api/og/${locale}`, base);
  return { title, description, canonical, languages, noIndex, siteName: brand, ogImage, ogMediaId };
}
