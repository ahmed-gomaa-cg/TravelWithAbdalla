/**
 * Message templates (WhatsApp now, email later) are owner-editable rows in the
 * `message_templates` table with a bilingual body. This module is the typed contract the
 * admin editor and the booking step use. Pure module.
 *
 * Placeholders use {snake_case}. The allowlist belongs to the sender contract in code,
 * not mutable row metadata. Owners edit wording; they cannot add new sender capabilities.
 */
import { pickText, type AppLocale } from "../i18n/localized.ts";

export type MessageTemplate = {
  key: string;
  channel: "whatsapp" | "email";
  body_ar: string;
  body_en: string | null;
  placeholders: string[];
};

export const templatePlaceholders: Readonly<Record<string, readonly string[]>> = {
  "whatsapp.booking_request": ["trip_name", "date", "pickup", "adults", "children", "total", "ref"],
  "whatsapp.booking_confirmed": ["customer_name", "trip_name", "date", "ref"],
  "whatsapp.payment_instructions": ["customer_name", "trip_name", "date", "deposit_amount", "hold_hours", "payment_details", "ref"],
  "whatsapp.trip_reminder": ["customer_name", "trip_name", "date", "pickup", "pickup_time", "ref"],
  "whatsapp.review_request": ["customer_name", "trip_name"],
  "whatsapp.booking_cancelled": ["customer_name", "trip_name", "date", "ref"],
  "email.booking_received_customer": ["customer_name", "ref", "trip_name", "date", "total", "deposit"],
  "email.booking_status_awaiting_payment": ["customer_name", "ref", "trip_name", "date", "deposit_amount", "hold_hours", "payment_details", "tracking_url"],
  "email.booking_status_confirmed": ["customer_name", "ref", "trip_name", "date", "pickup", "pickup_time", "tracking_url"],
  "email.booking_status_cancelled": ["customer_name", "ref", "trip_name", "date", "tracking_url"],
  "email.booking_new_admin": ["ref", "trip_name", "date", "pickup", "customer_name", "phone", "email", "adults", "children", "free_children", "total", "source"],
  "email.inquiry_new_admin": ["kind", "name", "phone", "email", "organization", "people", "date", "message"],
};

const placeholderPattern = /\{([a-z][a-z0-9_]*)\}/g;

export function findPlaceholders(body: string): string[] {
  const found = new Set<string>();
  for (const match of body.matchAll(placeholderPattern)) found.add(match[1]);
  return [...found];
}

export type TemplateValidation = { ok: true } | { ok: false; unknown: string[]; unbalanced: boolean };

/** Rejects unknown placeholders and stray braces; used by the admin form before saving. */
export function validateTemplateBody(body: string, allowed: readonly string[]): TemplateValidation {
  const unknown = findPlaceholders(body).filter((name) => !allowed.includes(name));
  const stripped = body.replace(placeholderPattern, "");
  const unbalanced = /[{}]/.test(stripped);
  return unknown.length === 0 && !unbalanced ? { ok: true } : { ok: false, unknown, unbalanced };
}

/** Use this key-bound validator in the future owner editor and sender; never trust row.placeholders. */
export function validateMessageTemplate(key: string, body: string): TemplateValidation {
  const allowed = Object.hasOwn(templatePlaceholders, key) ? templatePlaceholders[key] : undefined;
  if (!allowed) return { ok: false, unknown: [key], unbalanced: false };
  return validateTemplateBody(body, allowed);
}

/** Fail closed when the sender forgot data, instead of sending an incomplete payment message. */
export function renderTemplate(body: string, values: Record<string, string | number | null | undefined>): string {
  return body.replace(placeholderPattern, (_whole, name: string) => {
    const value = Object.hasOwn(values, name) ? values[name] : undefined;
    if (value === null || value === undefined) throw new Error(`missing template value: ${name}`);
    return String(value);
  });
}

/** Chooses the body for a locale (English falls back to Arabic). */
export function templateBodyFor(template: MessageTemplate, locale: AppLocale) {
  return pickText({ body_ar: template.body_ar, body_en: template.body_en }, "body", locale);
}
