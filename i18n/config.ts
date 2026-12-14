/**
 * Locale constants shared by routing, the layout and tests.
 * Pure module (no framework imports) so node:test can import it directly.
 */
export const locales = ["ar", "en"] as const;
export type Locale = (typeof locales)[number];

/** Arabic is the default locale: served at the root with no URL prefix. */
export const defaultLocale: Locale = "ar";

/** Cookie that remembers the visitor's explicit language choice (next-intl default name). */
export const localeCookieName = "NEXT_LOCALE";

export const localeDirection: Record<Locale, "rtl" | "ltr"> = {
  ar: "rtl",
  en: "ltr",
};

/**
 * Language names are deliberately written in their own language (endonyms).
 * They are the one place where non-message literals are allowed.
 */
export const localeLabels: Record<Locale, string> = {
  ar: "العربية",
  en: "English",
};

export const localeShortLabels: Record<Locale, string> = {
  ar: "AR",
  en: "EN",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}

export function otherLocale(locale: Locale): Locale {
  return locale === "ar" ? "en" : "ar";
}
