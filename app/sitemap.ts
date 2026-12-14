import type { MetadataRoute } from "next";
import { resolveSettings } from "@/lib/content/settings";
import { getPublicCatalog } from "@/lib/public/repository";
import { buildSitemapEntries } from "@/lib/seo/sitemap";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const catalog = await getPublicCatalog();
  const settings = resolveSettings(catalog.site_settings);
  return buildSitemapEntries(catalog, settings);
}
