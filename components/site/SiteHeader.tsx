import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { ThemeSelector } from "@/components/theme/ThemeSelector";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Menu } from "./Interactive";
import { AdaptiveSiteHeader, DesktopHeaderNavigation, HeaderNavLink, NavDropdown, type DesktopNavigationItem } from "./HeaderNavigation";
import { buildNavigation, findBookingTrackingLink, navigationHref, needsBookingTrackingFallback, type LocalizedNavigationItem } from "@/lib/content/navigation";
import { localizedUrl, safeUrl, typeUrl, type Query } from "@/lib/public/catalog";
import { getLocalizedSetting, getTextSetting } from "@/lib/content/settings";
import { allowedHref, brand, getView, Label, mediaUrl, PageLink, Text, type View } from "./view";

function NavigationLabel({ item, v }: { item: LocalizedNavigationItem; v: View }) {
  return <span lang={item.translationMissing ? "ar" : v.locale}>{item.label}</span>;
}

function NavigationLink({ v, href, children }: { v: View; href: string; children: React.ReactNode }) {
  const safe = safeUrl(href);
  if (!safe) return null;
  const external = !safe.startsWith("/");
  return <HeaderNavLink href={localizedUrl(safe, v.locale)} className="header-nav-link" {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{children}</HeaderNavLink>;
}

function DropdownLinks({ item, v }: { item: LocalizedNavigationItem; v: View }) {
  return <>
    <NavigationLink v={v} href={item.href}>{item.label} ↗</NavigationLink>
    {item.href === "/trips"
      ? v.c.trip_types.map((tripType) => <NavigationLink key={tripType.id} v={v} href={typeUrl(tripType.slug)}><Text row={tripType} field="name" locale={v.locale}/></NavigationLink>)
      : v.c.destinations.map((destination) => <NavigationLink key={destination.id} v={v} href={`/destinations/${destination.slug}`}><Text row={destination} field="name" locale={v.locale}/></NavigationLink>)}
    {item.children.map((child) => <NavigationLink key={child.id} v={v} href={navigationHref(child.href)}><NavigationLabel item={child} v={v}/></NavigationLink>)}
  </>;
}

function headerNavigation(v: View) {
  const items = buildNavigation(v.c.navigation_items, "header", v.locale).filter((item) => allowedHref(v, item.href));
  const tracking = findBookingTrackingLink(items);
  const trackingAlreadyRendered = Boolean(tracking && (
    items.includes(tracking) || items.some((item) => (item.href === "/trips" || item.href === "/destinations") && item.children.includes(tracking))
  ));
  return { items, tracking, trackingAlreadyRendered };
}

function Navigation({ v }: { v: View }) {
  const { items, tracking, trackingAlreadyRendered } = headerNavigation(v);
  return <>{items.map((item) => item.href === "/trips" || item.href === "/destinations" ? (
    <NavDropdown
      key={item.id}
      activeHref={localizedUrl(item.href, v.locale)}
      label={<span lang={item.translationMissing ? "ar" : v.locale}>{item.label}</span>}
    >
      <DropdownLinks item={item} v={v}/>
    </NavDropdown>
  ) : <NavigationLink key={item.id} v={v} href={navigationHref(item.href)}><NavigationLabel item={item} v={v}/></NavigationLink>)}
  {tracking && !trackingAlreadyRendered && <NavigationLink v={v} href="/booking"><NavigationLabel item={tracking} v={v}/></NavigationLink>}
  {needsBookingTrackingFallback(items) && <NavigationLink v={v} href="/booking"><Label v={v} name="trackBooking"/></NavigationLink>}</>;
}

function desktopNavigationItems(v: View): DesktopNavigationItem[] {
  const { items, tracking, trackingAlreadyRendered } = headerNavigation(v);
  const entries = items.flatMap((item): DesktopNavigationItem[] => {
    const rawHref = item.href === "/trips" || item.href === "/destinations" ? item.href : navigationHref(item.href);
    const safe = safeUrl(rawHref);
    if (!safe) return [];
    const href = localizedUrl(safe, v.locale);
    const label = <NavigationLabel item={item} v={v}/>;
    const dropdown = item.href === "/trips" || item.href === "/destinations";
    const moreContent = dropdown
      ? <DropdownLinks item={item} v={v}/>
      : <NavigationLink v={v} href={rawHref}>{label}</NavigationLink>;
    return [{
      id: item.id,
      href,
      label,
      dropdownChildren: dropdown ? <DropdownLinks item={item} v={v}/> : undefined,
      moreContent,
      external: !safe.startsWith("/"),
      protectsTracking: item === tracking || Boolean(tracking && item.children.includes(tracking)),
    }];
  });
  if (tracking && !trackingAlreadyRendered) {
    entries.push({
      id: `tracking-${tracking.id}`,
      href: localizedUrl("/booking", v.locale),
      label: <NavigationLabel item={tracking} v={v}/>,
      moreContent: <NavigationLink v={v} href="/booking"><NavigationLabel item={tracking} v={v}/></NavigationLink>,
      protectsTracking: true,
    });
  }
  if (needsBookingTrackingFallback(items)) {
    entries.push({
      id: "tracking-fallback",
      href: localizedUrl("/booking", v.locale),
      label: <Label v={v} name="trackBooking"/>,
      moreContent: <NavigationLink v={v} href="/booking"><Label v={v} name="trackBooking"/></NavigationLink>,
      protectsTracking: true,
    });
  }
  return entries;
}

export async function SiteHeader({ view, query }: { view?: View; query?: Query }) {
  const v = view ?? await getView();
  const theme = await getTranslations({ locale: v.locale, namespace: "Theme" });
  const logo = mediaUrl(v, v.settings.values["branding.logo_icon"] as string | null);
  const announcement = getLocalizedSetting(v.settings, "announcement.text", v.locale);
  const announcementLink = getTextSetting(v.settings, "announcement.link_url");
  const brandName = brand(v);
  const desktopItems = desktopNavigationItems(v);
  return <>
    {v.c.source === "demo" && <div className="demo-banner" data-source="demo"><Label v={v} name="demo"/></div>}
    {v.settings.values["announcement.enabled"] === true && announcement.value && <div className="announcement">{announcementLink ? <PageLink v={v} href={announcementLink}><span lang={announcement.locale}>{announcement.value}</span></PageLink> : <span lang={announcement.locale}>{announcement.value}</span>}</div>}
    <AdaptiveSiteHeader>
      <div className="container nav-wrap">
        <HeaderNavLink href={localizedUrl("/", v.locale)} className="logo">{logo && <Image src={logo} alt="" width={42} height={39} priority/>}<strong className="brand-name" lang={brandName.locale}>{brandName.value}</strong></HeaderNavLink>
        <DesktopHeaderNavigation items={desktopItems} label={v.labels.menu} moreLabel={<Label v={v} name="moreLinks"/>}/>
        <div className="nav-actions">
          <ThemeSelector label={theme("label")} system={theme("system")} light={theme("light")} dark={theme("dark")} />
          <LanguageSwitcher query={query}/>
          <PageLink v={v} href="/trips" className="btn btn-gold header-cta"><Label v={v} name="book"/></PageLink>
          <Menu label={v.labels.menu}><Navigation v={v}/><PageLink v={v} href="/trips" className="btn btn-gold mobile-menu-cta"><Label v={v} name="book"/></PageLink></Menu>
        </div>
      </div>
    </AdaptiveSiteHeader>
  </>;
}
