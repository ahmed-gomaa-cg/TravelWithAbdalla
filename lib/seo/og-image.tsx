/* eslint-disable @next/next/no-img-element -- next/og requires plain image elements with bounded data URLs. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import type { AppLocale } from "../i18n/localized.ts";
import { sanitizeOgBidiControls } from "./og-text.ts";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_FONT_BYTES = 1024 * 1024;
let fontDataPromise: Promise<ArrayBuffer> | undefined;

async function localAssetBytes(assetUrl: string, pathname: string, maxBytes: number): Promise<Uint8Array> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const assets = getCloudflareContext().env.ASSETS as { fetch(input: Request): Promise<Response> } | undefined;
    if (assets) {
      const response = await assets.fetch(new Request(new URL(pathname, assetUrl)));
      const declaredLength = Number(response.headers.get("content-length") ?? 0);
      if (response.ok && declaredLength <= maxBytes) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.byteLength <= maxBytes) return bytes;
      }
    }
  } catch {
    // Ordinary Next.js uses the traced filesystem fallback below.
  }
  return readFile(path.join(process.cwd(), "public", ...pathname.split("/").filter(Boolean)));
}

function ogFontData(assetUrl: string): Promise<ArrayBuffer> {
  if (!fontDataPromise) {
    fontDataPromise = localAssetBytes(assetUrl, "/fonts/Tajawal-Bold.ttf", MAX_FONT_BYTES).then((bytes) => {
      const copy = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(copy).set(bytes);
      return copy;
    });
  }
  return fontDataPromise;
}

function boundedWords(value: string, maxWords: number, maxCharacters: number): string[] {
  const input = value.trim().split(/\s+/u).filter(Boolean);
  const result: string[] = [];
  let characters = 0;
  let truncated = false;
  for (const sourceWord of input) {
    const codePoints = Array.from(sourceWord);
    const word = codePoints.length > 20 ? `${codePoints.slice(0, 19).join("")}…` : sourceWord;
    const nextLength = characters + (result.length ? 1 : 0) + Array.from(word).length;
    if (result.length >= maxWords || (result.length > 0 && nextLength > maxCharacters)) {
      truncated = true;
      break;
    }
    result.push(word);
    characters = nextLength;
    if (word !== sourceWord) truncated = true;
  }
  if (truncated && result.length && !result[result.length - 1].endsWith("…")) result[result.length - 1] = `${result[result.length - 1]}…`;
  return result;
}

async function brandIconDataUrl(assetUrl: string): Promise<string | null> {
  try {
    const bytes = await localAssetBytes(assetUrl, "/brand/icon.png", MAX_IMAGE_BYTES);
    if (bytes.byteLength > MAX_IMAGE_BYTES) return null;
    return `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;
  } catch {
    return null;
  }
}

export async function renderOgImage({ assetUrl, locale, title, brand, price, image }: { assetUrl: string; locale: AppLocale; title: string; brand: string; price?: number | null; image?: string | null }): Promise<ImageResponse> {
  const [icon, font] = await Promise.all([brandIconDataUrl(assetUrl), ogFontData(assetUrl)]);
  const amount = typeof price === "number" && Number.isFinite(price)
    ? sanitizeOgBidiControls(new Intl.NumberFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-EG", { style: "currency", currency: "EGP", maximumFractionDigits: 0 }).format(price))
    : null;
  const titleLength = Array.from(title).length;
  const titleFontSize = titleLength > 96 ? 34 : titleLength > 54 ? 42 : 50;
  const titleStyle = {
    display: "block",
    width: "100%",
    overflow: "hidden",
    lineClamp: 4,
    wordBreak: "break-word",
    fontSize: titleFontSize,
    lineHeight: 1.22,
    fontWeight: 700,
    letterSpacing: "-1px",
  } as const;
  const rtlTitleStyle = {
    display: "flex",
    width: "100%",
    maxHeight: "244px",
    overflow: "hidden",
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    alignContent: "flex-start",
    columnGap: "12px",
    rowGap: "0px",
    fontSize: titleFontSize,
    lineHeight: 1.22,
    fontWeight: 700,
  } as const;
  const titleWords = boundedWords(title, 16, 96);
  const brandWords = boundedWords(brand, 6, 48);
  const amountWords = amount ? boundedWords(amount, 4, 32) : [];
  const wordRow = (words: string[], fontSize?: number) => (
    <span style={{ display: "flex", minWidth: 0, overflow: "hidden", flexDirection: locale === "ar" ? "row-reverse" : "row", flexWrap: "wrap", justifyContent: "flex-start", columnGap: "7px", rowGap: "0px", ...(fontSize ? { fontSize } : {}) }}>
      {words.map((word, index) => <span key={`${word}-${index}`} style={{ display: "flex" }}>{word}</span>)}
    </span>
  );
  return new ImageResponse(
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} style={{ width: "100%", height: "100%", display: "flex", background: "#0b1f3a", color: "white", fontFamily: "Tajawal", position: "relative", overflow: "hidden" }}>
      <div style={{ width: "52%", height: "100%", display: "flex", position: "relative", background: "linear-gradient(145deg,#173755,#0b1f3a)" }}>
        {image ? <img src={image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <div style={{ width: "100%", height: "100%", display: "flex", background: "radial-gradient(circle at 30% 25%,#2c698d 0,#173755 42%,#0b1f3a 100%)" }} />}
        <div style={{ position: "absolute", inset: 0, display: "flex", background: "linear-gradient(90deg,rgba(11,31,58,.05),rgba(11,31,58,.58))" }} />
      </div>
      <div style={{ width: "48%", height: "100%", display: "flex", flexDirection: "column", alignItems: locale === "ar" ? "flex-end" : "flex-start", justifyContent: "space-between", padding: "54px 58px 50px" }}>
        <div style={{ display: "flex", maxWidth: "100%", alignItems: "center", gap: "16px", fontSize: brand.length > 36 ? 21 : 25, fontWeight: 700, color: "#f2d28a" }}>{icon && <img src={icon} alt="" style={{ width: "62px", height: "62px", objectFit: "contain", flexShrink: 0 }} />}{wordRow(brandWords)}</div>
        <div style={{ display: "flex", width: "100%", flexDirection: "column", alignItems: locale === "ar" ? "flex-end" : "flex-start", gap: "28px" }}>{locale === "ar" ? <div style={rtlTitleStyle}>{titleWords.map((word, index) => <span key={`${word}-${index}`} style={{ display: "flex" }}>{word}</span>)}</div> : <div style={titleStyle}>{title}</div>}{amount && <div style={{ display: "flex", maxWidth: "100%", fontSize: 40, fontWeight: 700, color: "#f2d28a" }}>{locale === "ar" ? wordRow(amountWords, 40) : amount}</div>}</div>
        <div style={{ display: "flex", width: "86px", height: "6px", borderRadius: "6px", background: "#f2d28a" }} />
      </div>
    </div>,
    { width: 1200, height: 630, fonts: [{ name: "Tajawal", data: font, weight: 700, style: "normal" }], headers: { "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=600" } },
  );
}
