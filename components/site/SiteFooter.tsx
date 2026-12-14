import Image from "next/image";
import { buildNavigation, findBookingTrackingLink, navigationHref, needsBookingTrackingFallback } from "@/lib/content/navigation";
import { getTextSetting, toWhatsAppDigits } from "@/lib/content/settings";
import { DeveloperCredit } from "./DeveloperCredit";
import { WhatsApp } from "./Interactive";
import { allowedHref, brand, ContactChannels, feature, Label, mediaUrl, PageLink, Text, type View } from "./view";

export function SiteFooter({ v }: { v: View }) {
 const logo = mediaUrl(v, v.settings.values["branding.logo_icon"] as string | null);
 const number = toWhatsAppDigits(getTextSetting(v.settings, "contact.whatsapp_number"));
 const links = buildNavigation(v.c.navigation_items, "footer_links", v.locale).filter(item => allowedHref(v, item.href));
 const tracking = findBookingTrackingLink(links);
 const nestedTracking = tracking && !links.includes(tracking) ? tracking : null;
 return <><footer className="footer"><div className="container"><div className="footer-grid"><div><PageLink v={v} href="/" className="logo">{logo && <Image src={logo} alt="" width={42} height={39}/>}<strong className="brand-name" lang={brand(v).locale}>{brand(v).value}</strong></PageLink><p className="footer-about"><Label v={v} name="footerAbout"/></p></div><div data-booking-navigation="footer"><h2><Label v={v} name="quickLinks"/></h2>{links.map(i => <PageLink key={i.id} v={v} href={navigationHref(i.href)}><span lang={i.translationMissing ? "ar" : v.locale}>{i.label}</span></PageLink>)}{nestedTracking && <PageLink v={v} href="/booking"><span lang={nestedTracking.translationMissing ? "ar" : v.locale}>{nestedTracking.label}</span></PageLink>}{needsBookingTrackingFallback(links) && <PageLink v={v} href="/booking"><Label v={v} name="trackBooking"/></PageLink>}</div><div><h2><Label v={v} name="destination"/></h2>{v.c.destinations.map(d => <PageLink key={d.id} v={v} href={`/destinations/${d.slug}`}><Text row={d} field="name" locale={v.locale}/></PageLink>)}</div><div><h2><Label v={v} name="contact"/></h2><ContactChannels v={v}/></div></div><div className="footer-bottom"><p><Label v={v} name="footerNote"/></p><nav aria-label={v.labels.policies}>{buildNavigation(v.c.navigation_items, "footer_policies", v.locale).map(i => <PageLink key={i.id} v={v} href={i.href}><span lang={i.translationMissing ? "ar" : v.locale}>{i.label}</span></PageLink>)}</nav><DeveloperCredit labels={v.labels}/></div></div></footer>{feature(v, "show_whatsapp_button") && (v.c.source === "demo" || number) && <WhatsApp labels={v.labels} href={v.c.source === "live" && number ? `https://wa.me/${number}` : null} locale={v.locale}/>}</>;
}
