/**
 * `next` targets that e-mail links may carry. Only internal administration paths are accepted:
 * `/admin` or `/admin/...`. Everything else (absolute URLs, protocol-relative `//host`,
 * backslash tricks, encoded separators, dot segments that leave `/admin`) falls back.
 */
export const DEFAULT_NEXT = "/admin/set-password";

const probe = "http://admin.invalid";

export function safeAdminNext(value: unknown, fallback: string = DEFAULT_NEXT): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(value) || /%(?:5c|2f|00|0a|0d)/i.test(value)) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  let url: URL;
  try {
    url = new URL(value, probe);
  } catch {
    return fallback;
  }
  if (url.origin !== probe) return fallback;
  if (url.pathname !== "/admin" && !url.pathname.startsWith("/admin/")) return fallback;
  return `${url.pathname}${url.search}`;
}
