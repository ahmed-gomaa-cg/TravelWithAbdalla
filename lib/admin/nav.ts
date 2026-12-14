import type { AppRole } from "./auth";
export type AdminNavItem = { href: string; key: string; group: string; role: AppRole; icon: "home" | "book" | "users" | "map" | "calendar" | "tag" | "star" | "message" | "file" | "chart" | "settings" };
export const adminNav: AdminNavItem[] = [
  { href: "/admin", key: "dashboard", group: "main", role: "staff", icon: "home" },
  { href: "/admin/bookings", key: "bookings", group: "operations", role: "staff", icon: "book" },
  { href: "/admin/manifest", key: "manifest", group: "operations", role: "staff", icon: "users" },
  { href: "/admin/trips", key: "trips", group: "operations", role: "staff", icon: "map" },
  { href: "/admin/departures", key: "departures", group: "operations", role: "staff", icon: "calendar" },
  { href: "/admin/catalog/destinations", key: "destinations", group: "catalog", role: "owner", icon: "map" },
  { href: "/admin/catalog/types", key: "types", group: "catalog", role: "owner", icon: "map" },
  { href: "/admin/catalog/pickups", key: "pickups", group: "catalog", role: "owner", icon: "map" },
  { href: "/admin/offers", key: "offers", group: "catalog", role: "owner", icon: "tag" },
  { href: "/admin/reviews", key: "reviews", group: "engagement", role: "staff", icon: "star" },
  { href: "/admin/inquiries", key: "inquiries", group: "engagement", role: "owner", icon: "message" },
  ...(["blog", "faqs", "pages", "navigation", "announcement", "media"] as const).map((sub) => ({ href: `/admin/content/${sub}`, key: sub, group: "content", role: "owner" as const, icon: "file" as const })), 
  { href: "/admin/reports", key: "reports", group: "owner", role: "owner", icon: "chart" },
  { href: "/admin/settings", key: "settings", group: "owner", role: "owner", icon: "settings" },
  { href: "/admin/settings/templates", key: "templates", group: "owner", role: "owner", icon: "settings" },
  { href: "/admin/users", key: "users", group: "owner", role: "owner", icon: "users" },
];
export function filterAdminNav(role: AppRole) { return adminNav.filter((item) => role === "owner" || item.role !== "owner"); }
