import type { Viewport } from "next";
import type { ReactNode } from "react";
import { getLocale } from "next-intl/server";
import { localeDirection, type Locale } from "@/i18n/config";
import { THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme/preference";
import { ThemeController } from "@/components/theme/ThemeController";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0B1F3A",
};

/**
 * One stable root document also wraps server-rendered 404s. The proxy supplies the public
 * locale and pins the separate /admin area to Arabic without locale-routing it.
 * Browser-loaded fonts have system fallbacks; production builds never download fonts.
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = (await getLocale()) as Locale;
  return (
    // Only the root attribute differs: the head bootstrap sets data-theme before hydration.
    <html lang={locale} dir={localeDirection[locale]} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        <link rel="icon" href="/brand/icon-trimmed.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Inter:wght@400;500;600;700&family=Playfair+Display:wght@600;700&display=swap"
        />
      </head>
      <body><ThemeController />{children}</body>
    </html>
  );
}
