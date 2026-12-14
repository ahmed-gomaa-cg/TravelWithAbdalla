/**
 * Pure helpers of the message-template editor. The placeholder allowlist always comes from
 * `templatePlaceholders` in code (the sender contract), never from the row's own metadata.
 */
import { renderTemplate, templatePlaceholders, validateMessageTemplate } from "../../content/templates.ts";

export const maxTemplateBody = 4000;

export function isKnownTemplateKey(key: string): boolean {
  return Object.hasOwn(templatePlaceholders, key);
}

export function placeholdersFor(key: string): readonly string[] {
  return isKnownTemplateKey(key) ? templatePlaceholders[key] : [];
}

export type TemplateIssue =
  | { kind: "required" }
  | { kind: "tooLong" }
  | { kind: "unknown"; names: string[] }
  | { kind: "unbalanced" };

/** Issues of one body. `required` is true for the Arabic body, false for the optional English one. */
export function checkTemplateBody(key: string, body: string, required: boolean): TemplateIssue[] {
  const issues: TemplateIssue[] = [];
  if (body.trim() === "") {
    if (required) issues.push({ kind: "required" });
    return issues;
  }
  if (body.length > maxTemplateBody) issues.push({ kind: "tooLong" });
  const result = validateMessageTemplate(key, body);
  if (!result.ok) {
    if (result.unknown.length) issues.push({ kind: "unknown", names: result.unknown });
    if (result.unbalanced) issues.push({ kind: "unbalanced" });
  }
  return issues;
}

/** Renders with fictional sample values; null when the body is invalid or a sample is missing. */
export function previewTemplate(key: string, body: string, samples: Record<string, string>): string | null {
  if (body.trim() === "" || checkTemplateBody(key, body, false).length) return null;
  try {
    return renderTemplate(body, samples);
  } catch {
    return null;
  }
}

/** Inserts a `{name}` token over the current selection and reports where the caret should land. */
export function insertPlaceholder(body: string, name: string, start: number, end: number): { body: string; caret: number } {
  const from = Math.max(0, Math.min(start, body.length));
  const to = Math.max(from, Math.min(end, body.length));
  const token = `{${name}}`;
  return { body: body.slice(0, from) + token + body.slice(to), caret: from + token.length };
}

export type TemplateSave = { key: string; body_ar: string; body_en: string | null; is_active: boolean };

/** Normalises form text for saving: trims the edges, and an empty English body is stored as null. */
export function normalizeTemplateSave(key: string, bodyAr: string, bodyEn: string, active: boolean): TemplateSave {
  const english = bodyEn.trim();
  return { key, body_ar: bodyAr.trim(), body_en: english === "" ? null : english, is_active: active };
}
