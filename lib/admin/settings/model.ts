/**
 * Pure model of the owner settings screen (no server-only imports, safe for client bundles).
 *
 * The registry in lib/content decides which settings exist, their type and constraints. This
 * module adds what the admin form needs: grouping, form <-> value conversion, validation with a
 * stable error key (the UI translates the key), and the value-column mapping that matches the
 * `site_settings_value_matches_type` check constraint and the seed.
 */
import {
  rowToValue,
  settingDefinitions,
  validatorFor,
  type SettingDefinition,
  type SiteSettingRow,
} from "../../content/settings.ts";

export const adminSettingGroups = ["branding", "contact", "social", "booking", "payment", "notifications", "features", "seo", "ui_copy", "system"] as const;

/** `announcement.*` belongs to the content module (its own screen). */
export function isManagedSetting(definition: SettingDefinition): boolean {
  return definition.group !== "announcement" && !definition.key.startsWith("announcement.");
}

export const managedDefinitions: readonly SettingDefinition[] = settingDefinitions.filter(isManagedSetting);

export type SettingGroup = { group: string; definitions: SettingDefinition[] };

/** Managed definitions in the display order of `adminSettingGroups` (registry order inside a group). */
export function groupedDefinitions(definitions: readonly SettingDefinition[] = managedDefinitions): SettingGroup[] {
  const order = new Map<string, number>(adminSettingGroups.map((group, index) => [group, index]));
  const groups = new Map<string, SettingDefinition[]>();
  for (const definition of definitions) {
    const list = groups.get(definition.group) ?? [];
    list.push(definition);
    groups.set(definition.group, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (order.get(a) ?? 99) - (order.get(b) ?? 99))
    .map(([group, list]) => ({ group, definitions: list }));
}

export type LocalizedValue = { ar: string | null; en: string | null };
/** What the inputs hold: text and numbers as strings, localized as two strings, media as an id or "". */
export type FormValue = string | boolean | { ar: string; en: string };

export function toForm(definition: SettingDefinition, value: unknown): FormValue {
  switch (definition.type) {
    case "text":
      return typeof value === "string" ? value : "";
    case "localized_text": {
      const localized = (value ?? {}) as Partial<LocalizedValue>;
      return { ar: localized.ar ?? "", en: localized.en ?? "" };
    }
    case "number":
      return typeof value === "number" ? String(value) : "";
    case "boolean":
      return value === true;
    case "media":
      return typeof value === "string" ? value : "";
  }
}

/** Blank text becomes null (clears the value); a blank number stays invalid on purpose. */
export function fromForm(definition: SettingDefinition, form: FormValue): unknown {
  switch (definition.type) {
    case "text":
    case "media": {
      const text = typeof form === "string" ? form.trim() : "";
      return text === "" ? null : text;
    }
    case "localized_text": {
      const parts = (typeof form === "object" ? form : { ar: "", en: "" }) as { ar: string; en: string };
      const clean = (part: string) => (part.trim() === "" ? null : part.trim());
      return { ar: clean(parts.ar), en: clean(parts.en) } satisfies LocalizedValue;
    }
    case "number": {
      const text = typeof form === "string" ? form.trim() : "";
      return text === "" ? null : Number(text);
    }
    case "boolean":
      return form === true;
  }
}

export type SettingErrorKey = "required" | "phone" | "email" | "url" | "number" | "integer" | "range" | "plain" | "length" | "media" | "generic";
export type SettingCheck = { ok: true; value: unknown } | { ok: false; error: SettingErrorKey };

function hasArabicDefault(definition: SettingDefinition): boolean {
  const fallback = definition.defaultValue as Partial<LocalizedValue> | null;
  return typeof fallback?.ar === "string" && fallback.ar.trim() !== "";
}

function classify(definition: SettingDefinition, value: unknown): SettingErrorKey {
  switch (definition.type) {
    case "number": {
      if (value === null || value === undefined) return "required";
      if (typeof value !== "number" || !Number.isFinite(value)) return "number";
      if (definition.integer && !Number.isInteger(value)) return "integer";
      if ((definition.min !== undefined && value < definition.min) || (definition.max !== undefined && value > definition.max)) return "range";
      return "generic";
    }
    case "text": {
      if (typeof value === "string" && value.length > 500) return "length";
      if (definition.format === "phone") return "phone";
      if (definition.format === "email") return "email";
      if (definition.format === "url") return "url";
      return "generic";
    }
    case "localized_text": {
      const parts = (value ?? {}) as Partial<LocalizedValue>;
      if ([parts.ar, parts.en].some((part) => typeof part === "string" && part.length > 2000)) return "length";
      return definition.group === "ui_copy" ? "plain" : "generic";
    }
    case "media":
      return "media";
    case "boolean":
      return "generic";
  }
}

/**
 * The single validation used by the form (before saving) and by the server action. Beyond the
 * registry validator: a localized setting that ships with an Arabic default keeps an Arabic part,
 * so the owner cannot blank the site name or the default search title by accident.
 */
export function validateSave(definition: SettingDefinition, value: unknown): SettingCheck {
  const result = validatorFor(definition).safeParse(value);
  if (!result.success) return { ok: false, error: classify(definition, value) };
  if (definition.type === "localized_text" && definition.group !== "ui_copy" && hasArabicDefault(definition)) {
    const parts = result.data as LocalizedValue;
    if (parts.ar === null) return { ok: false, error: "required" };
  }
  return { ok: true, value: result.data };
}

export function sameValue(a: unknown, b: unknown): boolean {
  const normalize = (value: unknown): unknown => {
    if (value === undefined) return null;
    if (value && typeof value === "object") {
      const parts = value as Partial<LocalizedValue>;
      return { ar: parts.ar ?? null, en: parts.en ?? null };
    }
    return value;
  };
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}

export type SettingColumns = {
  value_text: string | null;
  value_ar: string | null;
  value_en: string | null;
  value_number: number | null;
  value_boolean: boolean | null;
  value_media_id: string | null;
};

/** Writes the one value column for the type and nulls the others (check constraint). */
export function settingColumns(definition: SettingDefinition, value: unknown): SettingColumns {
  const columns: SettingColumns = { value_text: null, value_ar: null, value_en: null, value_number: null, value_boolean: null, value_media_id: null };
  switch (definition.type) {
    case "text":
      columns.value_text = (value as string | null) ?? null;
      break;
    case "localized_text": {
      const parts = (value ?? {}) as Partial<LocalizedValue>;
      columns.value_ar = parts.ar ?? null;
      columns.value_en = parts.en ?? null;
      break;
    }
    case "number":
      columns.value_number = typeof value === "number" ? value : null;
      break;
    case "boolean":
      columns.value_boolean = typeof value === "boolean" ? value : null;
      break;
    case "media":
      columns.value_media_id = (value as string | null) ?? null;
      break;
  }
  return columns;
}

const sortOrderByKey = new Map(settingDefinitions.map((definition, index) => [definition.key, (index + 1) * 10]));

/** Full row for an upsert, shaped like the seed so a missing row can be created. */
export function settingRow(definition: SettingDefinition, value: unknown, updatedBy: string | null = null) {
  return {
    key: definition.key,
    group_key: definition.group,
    value_type: definition.type,
    ...settingColumns(definition, value),
    is_public: definition.public,
    label_ar: definition.label.ar,
    label_en: definition.label.en,
    help_ar: definition.help.ar,
    help_en: definition.help.en,
    sort_order: sortOrderByKey.get(definition.key) ?? 0,
    updated_by: updatedBy,
  };
}

export type SettingEntry = { value: unknown; saved: boolean };

/**
 * Current value of one setting and whether it differs from the built-in default. A missing or
 * invalid row resolves to the default (exactly what the public site does); a row equal to the
 * default is "default", not "saved".
 */
export function settingEntry(definition: SettingDefinition, row: SiteSettingRow | undefined): SettingEntry {
  if (!row) return { value: definition.defaultValue, saved: false };
  const candidate = rowToValue(definition, row);
  if (!validatorFor(definition).safeParse(candidate).success) return { value: definition.defaultValue, saved: false };
  return { value: candidate, saved: !sameValue(candidate, definition.defaultValue) };
}
