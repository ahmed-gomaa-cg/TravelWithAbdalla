import { resolveSettings, getLocalizedSetting } from "@/lib/content/settings";
import type { AppLocale } from "@/lib/i18n/localized";
import { getPublicCatalog } from "@/lib/public/repository";
import { renderOgImage } from "@/lib/seo/og-image";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (locale !== "ar" && locale !== "en") return new Response("Not found", { status: 404 });
  const catalog = await getPublicCatalog();
  const settings = resolveSettings(catalog.site_settings);
  const appLocale = locale as AppLocale;
  return renderOgImage({
    assetUrl: request.url,
    locale: appLocale,
    title: getLocalizedSetting(settings, "branding.tagline", appLocale).value || getLocalizedSetting(settings, "branding.site_name", appLocale).value,
    brand: getLocalizedSetting(settings, "branding.site_name", appLocale).value,
  });
}
