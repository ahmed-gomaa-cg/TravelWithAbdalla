import type { ResolvedSettings } from "../content/settings.ts";
import type { PublicCatalog } from "../public/catalog.ts";
import { canonicalTypePath, localizedPath, routeIsAvailable, routePath, type PublicRoute } from "./metadata.ts";
import { absoluteSiteUrl, isPublicProductionUrl, resolveSiteUrl } from "./site-url.ts";

export type SitemapEntry = { url: string; alternates: { languages: Record<"ar" | "en", string> } };

type RouteEntry = { route: PublicRoute; slug?: string; path?: string };

function routeEntries(catalog: PublicCatalog, settings: ResolvedSettings): RouteEntry[] {
  const rows: RouteEntry[] = [
    { route: "home" },
    { route: "trips" },
    { route: "destinations" },
    { route: "faq" },
    { route: "about" },
    { route: "contact" },
    { route: "groups" },
    { route: "offers" },
    { route: "blog" },
  ];
  rows.push(...catalog.trips.map(({ slug }) => ({ route: "trip" as const, slug })));
  rows.push(...catalog.destinations.map(({ slug }) => ({ route: "destination" as const, slug })));
  rows.push(...catalog.trip_types.map(({ slug }) => ({ route: "type" as const, slug, path: canonicalTypePath(slug) })));
  rows.push(...catalog.blog_posts.map(({ slug }) => ({ route: "post" as const, slug })));
  rows.push(...["cancellation", "privacy", "terms"].map((slug) => ({ route: "policy" as const, slug })));
  return rows.filter(({ route, slug }) => routeIsAvailable(catalog, settings, route, slug));
}

export function buildSitemapEntries(catalog: PublicCatalog, settings: ResolvedSettings, configuredUrl = process.env.NEXT_PUBLIC_SITE_URL): SitemapEntry[] {
  const base = resolveSiteUrl(configuredUrl);
  if (catalog.source !== "live" || catalog.unavailable || !isPublicProductionUrl(base)) return [];
  const entries: SitemapEntry[] = [];
  const seen = new Set<string>();
  for (const item of routeEntries(catalog, settings)) {
    const path = item.path ?? routePath(item.route, item.slug);
    if (!path || seen.has(path)) continue;
    seen.add(path);
    for (const locale of ["ar", "en"] as const) {
      entries.push({
        url: absoluteSiteUrl(localizedPath(path, locale), base),
        alternates: {
          languages: {
            ar: absoluteSiteUrl(localizedPath(path, "ar"), base),
            en: absoluteSiteUrl(localizedPath(path, "en"), base),
          },
        },
      });
    }
  }
  return entries;
}
