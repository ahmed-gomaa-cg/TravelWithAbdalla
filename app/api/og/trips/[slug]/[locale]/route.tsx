import { getLocalizedSetting, resolveSettings } from "@/lib/content/settings";
import { pickText, type AppLocale } from "@/lib/i18n/localized";
import { displayPrice, upcoming } from "@/lib/public/catalog";
import { getPublicCatalog } from "@/lib/public/repository";
import { renderOgImage } from "@/lib/seo/og-image";
import { fetchBoundedOgImage } from "@/lib/seo/og-security";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string; locale: string }> }) {
  const { slug, locale } = await params;
  if ((locale !== "ar" && locale !== "en") || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 160) {
    return new Response("Not found", { status: 404 });
  }
  const catalog = await getPublicCatalog();
  const trip = catalog.unavailable ? undefined : catalog.trips.find((row) => row.slug === slug);
  if (!trip) return new Response("Not found", { status: 404 });
  const settings = resolveSettings(catalog.site_settings);
  const appLocale = locale as AppLocale;
  const departure = upcoming(catalog, trip.id)[0];
  const imageRow = catalog.trip_images.find((row) => row.trip_id === trip.id && row.is_cover) ?? catalog.trip_images.find((row) => row.trip_id === trip.id);
  const image = await fetchBoundedOgImage(imageRow?.url);
  return renderOgImage({
    assetUrl: request.url,
    locale: appLocale,
    title: pickText(trip, "title", appLocale).value,
    brand: getLocalizedSetting(settings, "branding.site_name", appLocale).value,
    price: displayPrice(catalog, trip, departure).adult,
    image,
  });
}
