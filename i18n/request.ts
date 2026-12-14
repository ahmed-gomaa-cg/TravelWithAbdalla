import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { headers } from "next/headers";
import { routing } from "./routing";
import { getPublicCatalog } from "../lib/public/repository";
import { resolveUiCopy } from "../lib/content/ui-copy";

export const adminMessageModules = ["shell", "common", "dashboard", "bookings", "manifest", "trips", "departures", "catalog", "offers", "reviews", "inquiries", "content", "reports", "settings", "users", "demo"] as const;
export function mergeAdminMessages(base: Record<string, unknown>, modules: Record<string, unknown>) {
  return { ...base, Admin: { ...(base.Admin as Record<string, unknown> ?? {}), ...modules } };
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const messageSet = (await import(`../messages/${locale}.json`)).default as Record<string, unknown>;
  const requestHeaders = await headers();
  if (requestHeaders.get("x-twa-admin") === "1" || requestHeaders.get("x-pathname")?.startsWith("/admin")) {
    const modules = Object.fromEntries(await Promise.all(adminMessageModules.map(async (name) => [name, (await import(`../messages/admin/${name}.json`)).default])));
    return { locale: "ar", messages: mergeAdminMessages(messageSet, modules) };
  }
  const catalog = await getPublicCatalog();
  return { locale, messages: resolveUiCopy(messageSet, catalog.site_settings, locale).messages };
});
