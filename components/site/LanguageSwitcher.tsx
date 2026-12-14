"use client";

import { Suspense } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { localeLabels, localeShortLabels, otherLocale, type Locale } from "@/i18n/config";
import { usePathname } from "@/i18n/navigation";
import type { Query } from "@/lib/public/catalog";

function toQuery(params: URLSearchParams): Query | undefined {
  const query = Object.create(null) as Query;
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    query[key] = values.length > 1 ? values : (values[0] ?? "");
  }
  return Object.keys(query).length > 0 ? query : undefined;
}

function SwitcherLink({ query }: { query?: Query }) {
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const t = useTranslations("Common");
  const target = otherLocale(locale);
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    const parts = Array.isArray(value) ? value : value === undefined ? [] : [value];
    for (const part of parts) search.append(key, part);
  }
  // The explicit /ar prefix lets the middleware update the cookie before canonicalizing.
  // A document navigation refreshes <html lang/dir>; root layouts persist across soft links.
  const href = `/${target}${pathname === "/" ? "" : pathname}${search.size ? `?${search}` : ""}`;

  return (
    <a
      href={href}
      lang={target}
      hrefLang={target}
      aria-label={`${t("languageSwitchLabel")}: ${localeLabels[target]}`}
      data-testid="language-switch"
      className="language-switcher"
    >
      <span className="language-label-short">{localeShortLabels[target]}</span>
    </a>
  );
}

function SwitcherWithSearch() {
  const searchParams = useSearchParams();
  return <SwitcherLink query={toQuery(searchParams)} />;
}

/**
 * Switches to the other language on the SAME page: the pathname and query string are kept.
 * The explicit locale prefix stores the choice server-side, including without JavaScript.
 * A full document load also updates the SSR language/direction reliably.
 * Public pages are request-rendered, so their search parameters are available during SSR.
 */
export function LanguageSwitcher({ query }: { query?: Query } = {}) {
  return (
    <Suspense fallback={<SwitcherLink query={query} />}>
      <SwitcherWithSearch />
    </Suspense>
  );
}
