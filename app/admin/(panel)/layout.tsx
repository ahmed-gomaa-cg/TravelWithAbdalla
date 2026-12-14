import type { ReactNode } from "react";
import { getAdminTranslations } from "@/lib/admin/messages";
import { requireStaff } from "@/lib/admin/auth";
import { AdminShell } from "@/components/admin/ui";
import { logoutAction } from "@/lib/admin/session-actions";

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const identity = await requireStaff();
  const t = await getAdminTranslations("Admin.shell");
  return <AdminShell role={identity.role} labels={t.raw("nav") as Record<string, string>} brand={t("brand")} openLabel={t("open")} closeLabel={t("close")} logout={t("logout")} logoutAction={logoutAction}>{children}</AdminShell>;
}
