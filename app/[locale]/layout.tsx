import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { isPublicProductionUrl, resolveSiteUrl } from "@/lib/seo/site-url";

type LayoutProps = {
  children: ReactNode;
  params: Promise<{ locale: string }>;
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Pick<LayoutProps, "params">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const metadataBase = resolveSiteUrl();
  return {
    metadataBase,
    title: t("title"),
    description: t("description"),
    robots: isPublicProductionUrl(metadataBase) ? undefined : { index: false, follow: false },
    icons: { icon: "/brand/icon-trimmed.png" },
  };
}

/** Public locale boundary; the shared root owns the document so 404s retain SSR lang/dir. */
export default async function LocaleLayout({ children, params }: LayoutProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return <NextIntlClientProvider>{children}</NextIntlClientProvider>;
}
