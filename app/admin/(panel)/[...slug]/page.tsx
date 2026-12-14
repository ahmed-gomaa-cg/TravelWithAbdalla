import { notFound } from "next/navigation";
import { getAdminTranslations } from "@/lib/admin/messages";
import { PageHeader, EmptyState } from "@/components/admin/ui";
import { requireOwner, requireStaff } from "@/lib/admin/auth";

const pages: Record<string, { namespace: string; key: string; owner?: boolean }> = {
  bookings: { namespace: "bookings", key: "title" }, manifest: { namespace: "manifest", key: "title" }, trips: { namespace: "trips", key: "title" }, departures: { namespace: "departures", key: "title" },
  "catalog/destinations": { namespace: "catalog", key: "destinations", owner: true }, "catalog/types": { namespace: "catalog", key: "types", owner: true }, "catalog/pickups": { namespace: "catalog", key: "pickups", owner: true }, offers: { namespace: "offers", key: "title", owner: true }, reviews: { namespace: "reviews", key: "title" }, inquiries: { namespace: "inquiries", key: "title", owner: true },
  "content/blog": { namespace: "content", key: "blog", owner: true }, "content/faqs": { namespace: "content", key: "faqs", owner: true }, "content/pages": { namespace: "content", key: "pages", owner: true }, "content/navigation": { namespace: "content", key: "navigation", owner: true }, "content/announcement": { namespace: "content", key: "announcement", owner: true }, "content/media": { namespace: "content", key: "media", owner: true },
  reports: { namespace: "reports", key: "title", owner: true }, settings: { namespace: "settings", key: "title", owner: true }, "settings/templates": { namespace: "settings", key: "templates", owner: true }, users: { namespace: "users", key: "title", owner: true },
};
export default async function PlaceholderPage({ params }: { params: Promise<{ slug?: string[] }> }) {
  const slug = (await params).slug ?? [];
  const entry = pages[slug.join("/")];
  if (!entry) notFound();
  if (entry.owner) await requireOwner(); else await requireStaff();
  const t = await getAdminTranslations(`Admin.${entry.namespace}`);
  const common = await getAdminTranslations("Admin.common");
  return <><PageHeader title={t(entry.key)} /><EmptyState title={common("creating")} body={common("foundationPlaceholder")} /></>;
}
