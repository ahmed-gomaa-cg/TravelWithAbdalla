import type { MetadataRoute } from "next";
import { getPublicCatalog } from "@/lib/public/repository";
import { absoluteSiteUrl, isPublicProductionUrl, resolveSiteUrl } from "@/lib/seo/site-url";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = resolveSiteUrl();
  const catalog = await getPublicCatalog();
  const publicProduction = isPublicProductionUrl(base) && catalog.source === "live" && !catalog.unavailable;
  if (!publicProduction) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/booking", "/en/booking"],
    },
    sitemap: absoluteSiteUrl("/sitemap.xml", base),
  };
}
