import { safeUrl } from "../public/catalog.ts";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function allowedOgImageUrl(value: unknown, supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL): string | null {
  const safe = safeUrl(value);
  if (!safe || safe.startsWith("/")) return null;
  const url = new URL(safe);
  if (url.protocol !== "https:" || (url.port && url.port !== "443")) return null;
  if (url.origin === "https://images.unsplash.com") return url.href;
  try {
    if (supabaseUrl) {
      const configured = new URL(supabaseUrl);
      if (configured.protocol === "https:" && !configured.username && !configured.password && url.origin === configured.origin && url.pathname.startsWith("/storage/v1/object/public/public-media/")) return url.href;
    }
  } catch {
    // An invalid optional origin grants no access.
  }
  return null;
}

export async function fetchBoundedOgImage(value: unknown, supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL): Promise<string | null> {
  const url = allowedOgImageUrl(value, supabaseUrl);
  if (!url) return null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(2_000), cache: "no-store" });
      const type = response.headers.get("content-type")?.split(";", 1)[0].toLowerCase() ?? "";
      const declaredLength = Number(response.headers.get("content-length") ?? 0);
      if (!response.ok || !ALLOWED_IMAGE_TYPES.has(type) || declaredLength > MAX_IMAGE_BYTES) return null;
      const reader = response.body?.getReader();
      if (!reader) return null;
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        size += chunk.byteLength;
        if (size > MAX_IMAGE_BYTES) {
          await reader.cancel();
          return null;
        }
        chunks.push(chunk);
      }
      return `data:${type};base64,${Buffer.concat(chunks).toString("base64")}`;
    } catch {
      // One bounded retry handles a cold connection; the branded fallback remains final.
    }
  }
  return null;
}
