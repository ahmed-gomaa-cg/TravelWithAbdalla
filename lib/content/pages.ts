/**
 * Owner-editable page content (pure module): content_pages -> content_sections -> content_items.
 *
 * This is a deliberately small structure, NOT a page builder. Each section has a `kind`
 * that tells the code which fixed component renders it (a developer-level choice); the owner
 * edits the bilingual text, links, images and ordering. Text is plain text (blank line =
 * new paragraph): no HTML, scripts or CSS are stored or executed.
 */
import { pickText, findMissingTranslations, type AppLocale } from "../i18n/localized.ts";

export type ContentItemRow = {
  id: string;
  section_id: string;
  icon_key: string | null;
  title_ar: string;
  title_en: string | null;
  body_ar: string | null;
  body_en: string | null;
  url: string | null;
  sort_order: number;
  is_visible: boolean;
};

export type ContentSectionRow = {
  id: string;
  page_id: string;
  section_key: string;
  kind: string;
  eyebrow_ar: string | null;
  eyebrow_en: string | null;
  title_ar: string | null;
  title_en: string | null;
  body_ar: string | null;
  body_en: string | null;
  cta_label_ar: string | null;
  cta_label_en: string | null;
  cta_url: string | null;
  media_id: string | null;
  sort_order: number;
  is_visible: boolean;
};

export type LocalizedContentSection = {
  key: string;
  kind: string;
  eyebrow: string;
  title: string;
  /** Paragraphs split on blank lines; render as escaped text, never as HTML. */
  paragraphs: string[];
  ctaLabel: string;
  ctaUrl: string | null;
  mediaId: string | null;
  fieldLocales: { eyebrow: AppLocale; title: AppLocale; body: AppLocale; ctaLabel: AppLocale };
  items: { id: string; icon: string | null; title: string; body: string; url: string | null; fieldLocales: { title: AppLocale; body: AppLocale } }[];
  /** Field paths (including item IDs) whose English text is empty. */
  missingTranslations: string[];
};

export function splitParagraphs(text: string): string[] {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

export function localizeSection(
  section: ContentSectionRow,
  items: readonly ContentItemRow[],
  locale: AppLocale,
): LocalizedContentSection {
  const missing = new Set(findMissingTranslations(section));
  const visibleItems = items
    .filter((item) => item.section_id === section.id && item.is_visible)
    .sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));
  for (const item of visibleItems) {
    for (const field of findMissingTranslations(item)) missing.add(`items.${item.id}.${field}`);
  }

  return {
    key: section.section_key,
    kind: section.kind,
    eyebrow: pickText(section, "eyebrow", locale).value,
    title: pickText(section, "title", locale).value,
    paragraphs: splitParagraphs(pickText(section, "body", locale).value),
    ctaLabel: pickText(section, "cta_label", locale).value,
    fieldLocales: {
      eyebrow: pickText(section, "eyebrow", locale).locale,
      title: pickText(section, "title", locale).locale,
      body: pickText(section, "body", locale).locale,
      ctaLabel: pickText(section, "cta_label", locale).locale,
    },
    ctaUrl: section.cta_url,
    mediaId: section.media_id,
    items: visibleItems.map((item) => ({
      id: item.id,
      icon: item.icon_key,
      title: pickText(item, "title", locale).value,
      body: pickText(item, "body", locale).value,
      url: item.url,
      fieldLocales: { title: pickText(item, "title", locale).locale, body: pickText(item, "body", locale).locale },
    })),
    missingTranslations: [...missing],
  };
}
