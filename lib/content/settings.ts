/**
 * Owner-editable site settings: typed registry + resolution helpers (pure module).
 *
 * - `settings-registry.json` describes every known setting: key, group, value type,
 *   constraints, whether it is public, its default and its bilingual admin label/help.
 *   The step-4 admin builds its mobile forms from this registry.
 * - The `site_settings` table stores the values. A missing row falls back to the default
 *   below, so the site works even before the seed has been applied.
 * - Secrets are NOT settings. API keys and service credentials stay in env (see .env.example).
 */
import { z } from "zod";
import { validUiCopyPart } from "./ui-copy.ts";
import registryJson from "./settings-registry.json" with { type: "json" };
import { isBlank, pickText, type AppLocale, type LocalizedText } from "../i18n/localized.ts";

export type SettingType = "text" | "localized_text" | "number" | "boolean" | "media";
export type TextFormat = "plain" | "phone" | "email" | "url";

export type SettingDefinition = {
  key: string;
  group: string;
  type: SettingType;
  format?: TextFormat;
  public: boolean;
  min?: number;
  max?: number;
  integer?: boolean;
  defaultValue: unknown;
  label: { ar: string; en: string };
  help: { ar: string; en: string };
};

export type LocalizedSettingValue = { ar: string | null; en: string | null };

/** One row of the `site_settings` table (only the value columns matter here). */
export type SiteSettingRow = {
  key: string;
  value_text?: string | null;
  value_ar?: string | null;
  value_en?: string | null;
  value_number?: number | string | null;
  value_boolean?: boolean | null;
  value_media_id?: string | null;
};

export const settingDefinitions: readonly SettingDefinition[] = registryJson as SettingDefinition[];

export const settingKeys: readonly string[] = settingDefinitions.map((definition) => definition.key);

const definitionByKey = new Map(settingDefinitions.map((definition) => [definition.key, definition]));

export function getSettingDefinition(key: string): SettingDefinition | undefined {
  return definitionByKey.get(key);
}

/** Phone numbers: digits with an optional leading + and spaces/dashes, 8-16 digits. */
const phonePattern = /^\+?[0-9][0-9 -]{6,18}[0-9]$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isHttpsUrlOrPath(value: string): boolean {
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function textSchema(format: TextFormat | undefined) {
  const base = z.string().trim().min(1).max(500);
  switch (format) {
    case "phone":
      return base.regex(phonePattern, "invalid phone number");
    case "email":
      return base.regex(emailPattern, "invalid email address");
    case "url":
      return base.refine(isHttpsUrlOrPath, "must be an https link or a site path starting with /");
    default:
      return base;
  }
}

/** Builds the zod validator used by admin forms and by tests for one definition. */
export function validatorFor(definition: SettingDefinition): z.ZodType {
  switch (definition.type) {
    case "text":
      return textSchema(definition.format).nullable();
    case "localized_text": {
      const text = z.string().trim().min(1).max(2000);
      const part = (definition.group === "ui_copy" ? text.refine(validUiCopyPart, "must be plain text without HTML or braces") : text).nullable();
      return z.object({ ar: part, en: part });
    }
    case "number": {
      let schema = z.number().finite();
      if (definition.integer) schema = schema.int();
      if (definition.min !== undefined) schema = schema.min(definition.min);
      if (definition.max !== undefined) schema = schema.max(definition.max);
      return schema;
    }
    case "boolean":
      return z.boolean();
    case "media":
      return z.uuid().nullable();
  }
}

export type SettingValidation = { ok: true; value: unknown } | { ok: false; error: string };

export function validateSettingValue(key: string, input: unknown): SettingValidation {
  const definition = getSettingDefinition(key);
  if (!definition) return { ok: false, error: `unknown setting key: ${key}` };
  const result = validatorFor(definition).safeParse(input);
  if (!result.success) return { ok: false, error: result.error.issues.map((issue) => issue.message).join("; ") };
  return { ok: true, value: result.data };
}

/** Converts a database row to the typed value described by the definition. */
export function rowToValue(definition: SettingDefinition, row: SiteSettingRow): unknown {
  switch (definition.type) {
    case "text":
      return isBlank(row.value_text) ? null : String(row.value_text);
    case "localized_text":
      return {
        ar: isBlank(row.value_ar) ? null : String(row.value_ar),
        en: isBlank(row.value_en) ? null : String(row.value_en),
      } satisfies LocalizedSettingValue;
    case "number":
      return row.value_number == null || String(row.value_number).trim() === "" ? null : Number(row.value_number);
    case "boolean":
      return row.value_boolean ?? null;
    case "media":
      return row.value_media_id ?? null;
  }
}

export type ResolvedSettings = {
  values: Record<string, unknown>;
  /** Per key: where the value came from. Lets the admin show "using the built-in default". */
  source: Record<string, "database" | "default">;
};

/**
 * Merges database rows over built-in defaults. Unknown keys are ignored. A row whose value
 * fails validation (for example a hand-edited out-of-range number) is rejected and the
 * default is used, so a bad edit can never break a public page.
 */
export function resolveSettings(rows: readonly SiteSettingRow[] = []): ResolvedSettings {
  const values: Record<string, unknown> = {};
  const source: Record<string, "database" | "default"> = {};
  const rowByKey = new Map(rows.map((row) => [row.key, row]));

  for (const definition of settingDefinitions) {
    const row = rowByKey.get(definition.key);
    if (row) {
      const candidate = rowToValue(definition, row);
      const valid = validatorFor(definition).safeParse(candidate).success;
      if (valid) {
        values[definition.key] = candidate;
        source[definition.key] = "database";
        continue;
      }
    }
    values[definition.key] = definition.defaultValue;
    source[definition.key] = "default";
  }
  return { values, source };
}

export function getNumberSetting(settings: ResolvedSettings, key: string): number {
  const value = settings.values[key];
  if (typeof value !== "number") throw new Error(`setting ${key} is not a number`);
  return value;
}

export function getBooleanSetting(settings: ResolvedSettings, key: string): boolean {
  const value = settings.values[key];
  if (typeof value !== "boolean") throw new Error(`setting ${key} is not a boolean`);
  return value;
}

export function getTextSetting(settings: ResolvedSettings, key: string): string | null {
  const value = settings.values[key];
  return typeof value === "string" ? value : null;
}

/** Localized setting with Arabic fallback and translation-missing metadata. */
export function getLocalizedSetting(settings: ResolvedSettings, key: string, locale: AppLocale): LocalizedText {
  const value = settings.values[key] as LocalizedSettingValue | undefined;
  return pickText({ v_ar: value?.ar, v_en: value?.en }, "v", locale);
}

/**
 * Deposit percentage for a trip: the trip's own override when set, otherwise the site default.
 * (Spec section 5: default suggested at 25%, changeable per trip.)
 */
export function effectiveDepositPercent(settings: ResolvedSettings, tripDepositPercent: number | null | undefined): number {
  if (tripDepositPercent !== null && tripDepositPercent !== undefined) return tripDepositPercent;
  return getNumberSetting(settings, "booking.deposit_percent");
}

/** Digits-only number for https://wa.me/<digits> links, or null when unset/invalid. */
export function toWhatsAppDigits(value: string | null): string | null {
  if (!value) return null;
  const digits = value.replace(/[^0-9]/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}
