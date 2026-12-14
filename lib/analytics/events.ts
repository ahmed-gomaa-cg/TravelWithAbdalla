import type { AppLocale } from "../i18n/localized.ts";

export type AnalyticsEvent =
  | { name: "view_trip"; params: { trip_slug: string; locale: AppLocale } }
  | { name: "start_booking"; params: { trip_slug: string; locale: AppLocale; source: "website" | "whatsapp" } }
  | { name: "submit_booking"; params: { trip_slug: string; locale: AppLocale } }
  | { name: "whatsapp_click"; params: { locale: AppLocale; source: "floating" | "contact" | "booking_success"; trip_slug?: string } }
  | { name: "group_inquiry"; params: { locale: AppLocale; inquiry_kind: "group" | "private_yacht" } };

export type AnalyticsAdapter = { send(event: AnalyticsEvent): void | Promise<void> };

type RuntimeConfig = { enabled: boolean; consentGranted: boolean; adapter: AnalyticsAdapter | null };
let runtime: RuntimeConfig = { enabled: false, consentGranted: false, adapter: null };

/**
 * Future consent UI may call this after an explicit opt-in. The application does not call it
 * today, so IDs in the environment cannot activate tracking or load external scripts.
 */
export function configureAnalytics(config: RuntimeConfig): void {
  runtime = config.enabled && config.consentGranted && config.adapter
    ? { enabled: true, consentGranted: true, adapter: config.adapter }
    : { enabled: false, consentGranted: false, adapter: null };
}

export function disableAnalytics(): void {
  runtime = { enabled: false, consentGranted: false, adapter: null };
}

const eventNames = ["view_trip", "start_booking", "submit_booking", "whatsapp_click", "group_inquiry"] as const;

function validSlug(value: unknown): value is string {
  return typeof value === "string" && value.length <= 160 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

function validLocale(value: unknown): value is AppLocale {
  return value === "ar" || value === "en";
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function isPrivacySafeEvent(value: unknown): value is AnalyticsEvent {
  if (!value || typeof value !== "object") return false;
  const candidate = value as { name?: unknown; params?: unknown };
  if (!hasOnlyKeys(value as Record<string, unknown>, ["name", "params"]) || typeof candidate.name !== "string" || !eventNames.includes(candidate.name as typeof eventNames[number]) || !candidate.params || typeof candidate.params !== "object") return false;
  const params = candidate.params as Record<string, unknown>;
  if (!validLocale(params.locale)) return false;
  switch (candidate.name) {
    case "view_trip":
    case "submit_booking":
      return validSlug(params.trip_slug) && hasOnlyKeys(params, ["trip_slug", "locale"]);
    case "start_booking":
      return validSlug(params.trip_slug) && (params.source === "website" || params.source === "whatsapp") && hasOnlyKeys(params, ["trip_slug", "locale", "source"]);
    case "whatsapp_click":
      return (params.source === "floating" || params.source === "contact" || params.source === "booking_success") && (params.trip_slug === undefined || validSlug(params.trip_slug)) && hasOnlyKeys(params, ["locale", "source", "trip_slug"]);
    case "group_inquiry":
      return (params.inquiry_kind === "group" || params.inquiry_kind === "private_yacht") && hasOnlyKeys(params, ["locale", "inquiry_kind"]);
    default:
      return false;
  }
}

/** Drops invalid, disabled and pre-consent events without queueing private interaction data. */
export function trackAnalytics(event: AnalyticsEvent): boolean {
  if (!runtime.enabled || !runtime.consentGranted || !runtime.adapter || !isPrivacySafeEvent(event)) return false;
  try {
    const result = runtime.adapter.send(event);
    if (result && typeof result.then === "function") void Promise.resolve(result).catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

export function createSuccessEventGate(): (successKey: string | undefined, send: () => void) => boolean {
  let previous: string | undefined;
  return (successKey, send) => {
    if (!successKey || successKey === previous) return false;
    previous = successKey;
    send();
    return true;
  };
}
