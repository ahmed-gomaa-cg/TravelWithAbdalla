/**
 * Bounded owner overrides for routine UI copy, using the existing site_settings table.
 * Dictionary files stay the defaults; message keys, ICU syntax and component structure stay
 * developer-controlled. New components register their editable labels here and in the settings
 * registry once; changing an existing label never needs a code change or a new table.
 *
 * Pure, injectable foundation contract. Step 2 will supply public settings rows when loading
 * next-intl messages; the step-1 status page deliberately does not contact the database.
 */
import { pickText, type AppLocale } from "../i18n/localized.ts";
import type { SiteSettingRow } from "./settings.ts";
import registry from "./settings-registry.json" with { type: "json" };

export const uiCopyKeys = {
  "ui_copy.common.skip_to_content": ["Common", "skipToContent"],
  "ui_copy.common.main_navigation": ["Common", "mainNavigation"],
  "ui_copy.common.language_switch_label": ["Common", "languageSwitchLabel"],
  "ui_copy.common.back_home": ["Common", "backHome"],
  "ui_copy.not_found.title": ["NotFound", "title"],
  "ui_copy.not_found.body": ["NotFound", "body"],
  "ui_copy.error.title": ["Error", "title"],
  "ui_copy.error.body": ["Error", "body"],
  "ui_copy.error.retry": ["Error", "retry"],
  ...Object.fromEntries(registry.filter(row => row.key.startsWith("ui_copy.site.")).map(row => [row.key, ["Site", row.key.slice("ui_copy.site.".length).replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())]])),
} satisfies Record<string, readonly string[]>;

/** Current editable labels are plain text, not ICU templates or rich HTML. */
export function validUiCopyPart(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 500 && !/[<>{}]/.test(value);
}

export function resolveUiCopy<T extends Record<string, unknown>>(
  defaults: T,
  rows: readonly SiteSettingRow[],
  locale: AppLocale,
): { messages: T; translationMissingKeys: string[]; invalidKeys: string[] } {
  const messages = { ...defaults };
  const rowByKey = new Map(rows.map((row) => [row.key, row]));
  const translationMissingKeys: string[] = [];
  const invalidKeys: string[] = [];

  for (const [key, [namespace, field]] of Object.entries(uiCopyKeys)) {
    const row = rowByKey.get(key);
    if (!row) continue;
    const parts = [row.value_ar, row.value_en];
    if (parts.some((part) => part != null && part.trim() !== "" && !validUiCopyPart(part))) {
      invalidKeys.push(key);
      continue;
    }
    const text = pickText(row, "value", locale);
    if (!text.value) continue; // An empty override restores the dictionary, not an empty button.
    const group = messages[namespace];
    if (group === null || typeof group !== "object" || !(field in group)) continue;
    Object.assign(messages, { [namespace]: { ...group, [field]: text.value } });
    if (text.translationMissing) translationMissingKeys.push(key);
  }
  return { messages, translationMissingKeys, invalidKeys };
}
