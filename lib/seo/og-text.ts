const BIDI_FORMATTING_CONTROLS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;

/** Satori paints bidi formatting controls as glyphs; remove only those invisible controls. */
export function sanitizeOgBidiControls(value: string): string {
  return value.replace(BIDI_FORMATTING_CONTROLS, "");
}
