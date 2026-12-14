import { getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { getView, Label, PageLink, TripGrid } from "@/components/site/view";
export default async function NotFoundPage(){const [v,t,common]=await Promise.all([getView(),getTranslations("NotFound"),getTranslations("Common")]);return <div className="site-page"><SiteHeader view={v}/><main id="main"><section className="container page-intro"><p className="eyebrow">404</p><h1>{t("title")}</h1><p className="lead">{t("body")}</p><PageLink v={v} href="/" className="btn btn-dark">{common("backHome")}</PageLink></section><section className="container content-section"><h2><Label v={v} name="related"/></h2><TripGrid v={v} trips={v.c.trips.slice(0,3)}/></section></main><SiteFooter v={v}/></div>;}
