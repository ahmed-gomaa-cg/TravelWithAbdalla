/**
 * Owner-editable navigation / footer links (pure module). Rows come from the
 * `navigation_items` table; order and visibility are data, not code.
 */
import { pickText, type AppLocale } from "../i18n/localized.ts";

export type NavigationPlacement = "header" | "footer_links" | "footer_policies";

export type NavigationItemRow = {
  id: string;
  placement: NavigationPlacement;
  parent_id: string | null;
  label_ar: string;
  label_en: string | null;
  href: string;
  sort_order: number;
  is_visible: boolean;
  open_in_new_tab: boolean;
};

export type LocalizedNavigationItem = {
  id: string;
  label: string;
  href: string;
  openInNewTab: boolean;
  translationMissing: boolean;
  children: LocalizedNavigationItem[];
};

/** Recognizes locale-prefixed and trailing/query variants of the internal booking lookup URL. */
export function bookingTrackingHref(href: string): "/booking" | null {
  if (!href.startsWith("/") || href.startsWith("//")) return null;
  try {
    const pathname = new URL(href, "https://navigation.invalid").pathname.replace(/\/+$/, "") || "/";
    return pathname === "/booking" || pathname === "/en/booking" ? "/booking" : null;
  } catch {
    return null;
  }
}

/** PageLink adds the active locale, so owner-entered locale prefixes are canonicalized first. */
export function navigationHref(href: string): string {
  return bookingTrackingHref(href) ?? href;
}

export function findBookingTrackingLink(items: readonly LocalizedNavigationItem[]): LocalizedNavigationItem | null {
  for (const item of items) {
    if (bookingTrackingHref(item.href)) return item;
    const child = findBookingTrackingLink(item.children);
    if (child) return child;
  }
  return null;
}

export function needsBookingTrackingFallback(items: readonly LocalizedNavigationItem[]): boolean {
  return findBookingTrackingLink(items) === null;
}

/** Visible items for one placement, ordered, localized (English falls back to Arabic). */
export function buildNavigation(
  rows: readonly NavigationItemRow[],
  placement: NavigationPlacement,
  locale: AppLocale,
): LocalizedNavigationItem[] {
  const visible = rows
    .filter((row) => row.placement === placement && row.is_visible)
    .sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));

  const toItem = (row: NavigationItemRow): LocalizedNavigationItem => {
    const label = pickText(row, "label", locale);
    return {
      id: row.id,
      label: label.value,
      href: row.href,
      openInNewTab: row.open_in_new_tab,
      translationMissing: label.translationMissing,
      children: visible.filter((child) => child.parent_id === row.id).map(toItem),
    };
  };

  return visible.filter((row) => row.parent_id === null).map(toItem);
}
