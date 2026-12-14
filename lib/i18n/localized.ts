/**
 * Bilingual database content helpers (spec section 3).
 *
 * Database text columns come in pairs: `title_ar` / `title_en`. Arabic is the source
 * language. When the English value is empty the Arabic value is shown and the result is
 * flagged `translationMissing` so the future admin can show the "translation incomplete"
 * warning. Pure module (node:test imports it directly).
 */
export type AppLocale = "ar" | "en";

export type LocalizedText = {
  /** The text to display ("" only if the record has no text in either language). */
  value: string;
  /** Locale of the value actually returned (may differ from the requested locale). */
  locale: AppLocale;
  /** True when the requested locale was empty and another locale was used instead. */
  translationMissing: boolean;
};

export type LocalizedList = {
  value: string[];
  locale: AppLocale;
  translationMissing: boolean;
};

type FieldBag = Record<string, unknown>;

export function isBlank(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.every((item) => isBlank(item));
  return false;
}

const other = (locale: AppLocale): AppLocale => (locale === "ar" ? "en" : "ar");

/** Pick `${field}_${locale}` with fallback to the other language. */
export function pickText(record: FieldBag, field: string, locale: AppLocale): LocalizedText {
  const wanted = record[`${field}_${locale}`];
  if (!isBlank(wanted)) {
    return { value: String(wanted), locale, translationMissing: false };
  }
  const fallbackLocale = other(locale);
  const fallback = record[`${field}_${fallbackLocale}`];
  if (!isBlank(fallback)) {
    return { value: String(fallback), locale: fallbackLocale, translationMissing: true };
  }
  return { value: "", locale, translationMissing: false };
}

/** Same as pickText for text[] columns such as includes_ar / includes_en. */
export function pickList(record: FieldBag, field: string, locale: AppLocale): LocalizedList {
  const read = (l: AppLocale): string[] => {
    const raw = record[`${field}_${l}`];
    return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string" && item.trim() !== "") : [];
  };
  const wanted = read(locale);
  if (wanted.length > 0) return { value: wanted, locale, translationMissing: false };
  const fallbackLocale = other(locale);
  const fallback = read(fallbackLocale);
  if (fallback.length > 0) return { value: fallback, locale: fallbackLocale, translationMissing: true };
  return { value: [], locale, translationMissing: false };
}

/**
 * Lists every `_ar` field that has Arabic content but no English counterpart. This is the
 * metadata the admin trip list uses for the "translation incomplete" marker (step 4).
 * Returns base field names, e.g. ["title", "summary"].
 */
export function findMissingTranslations(record: FieldBag): string[] {
  const missing: string[] = [];
  for (const key of Object.keys(record)) {
    if (!key.endsWith("_ar")) continue;
    const base = key.slice(0, -3);
    if (!isBlank(record[key]) && isBlank(record[`${base}_en`])) missing.push(base);
  }
  return missing;
}

/** Resolves a whole record's localized fields at once. */
export function localizeRecord<T extends FieldBag>(
  record: T,
  fields: readonly string[],
  locale: AppLocale,
): { values: Record<string, string>; missingTranslations: string[] } {
  const values: Record<string, string> = {};
  const missingTranslations: string[] = [];
  for (const field of fields) {
    const picked = pickText(record, field, locale);
    values[field] = picked.value;
    if (picked.translationMissing) missingTranslations.push(field);
  }
  return { values, missingTranslations };
}
