const LOCAL_FALLBACK = "http://localhost:3000";

function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/**
 * Canonical URLs are configuration-only. Request headers are deliberately never consulted.
 * Invalid or unsafe values fall back to localhost, which is always treated as non-indexable.
 */
export function resolveSiteUrl(value: string | undefined = process.env.NEXT_PUBLIC_SITE_URL): URL {
  const raw = value?.trim();
  if (!raw) return new URL(LOCAL_FALLBACK);
  try {
    const url = new URL(raw);
    const localHttp = url.protocol === "http:" && isLocalHostname(url.hostname);
    if ((url.protocol !== "https:" && !localHttp) || url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
      return new URL(LOCAL_FALLBACK);
    }
    url.pathname = "/";
    return url;
  } catch {
    return new URL(LOCAL_FALLBACK);
  }
}

export function isPublicProductionUrl(url: URL): boolean {
  return url.protocol === "https:" && !isLocalHostname(url.hostname);
}

export function absoluteSiteUrl(path: string, base = resolveSiteUrl()): string {
  return new URL(path.startsWith("/") ? path : `/${path}`, base).href;
}
