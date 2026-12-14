import type { routing } from "./i18n/routing";
import type messages from "./messages/ar.json";
import type shell from "./messages/admin/shell.json";
import type common from "./messages/admin/common.json";
import type dashboard from "./messages/admin/dashboard.json";
import type bookings from "./messages/admin/bookings.json";
import type manifest from "./messages/admin/manifest.json";
import type trips from "./messages/admin/trips.json";
import type departures from "./messages/admin/departures.json";
import type catalog from "./messages/admin/catalog.json";
import type offers from "./messages/admin/offers.json";
import type reviews from "./messages/admin/reviews.json";
import type inquiries from "./messages/admin/inquiries.json";
import type content from "./messages/admin/content.json";
import type reports from "./messages/admin/reports.json";
import type settings from "./messages/admin/settings.json";
import type users from "./messages/admin/users.json";
import type demo from "./messages/admin/demo.json";
type AdminModuleMessages = { shell: typeof shell; common: typeof common; dashboard: typeof dashboard; bookings: typeof bookings; manifest: typeof manifest; trips: typeof trips; departures: typeof departures; catalog: typeof catalog; offers: typeof offers; reviews: typeof reviews; inquiries: typeof inquiries; content: typeof content; reports: typeof reports; settings: typeof settings; users: typeof users; demo: typeof demo };

declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: Omit<typeof messages, "Admin"> & { Admin: typeof messages.Admin & AdminModuleMessages };
  }
}
