import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { ThemeSelector } from "@/components/theme/ThemeSelector";

/** Arabic-only administration area; the panel layout enforces the session and role guards. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: "ar", namespace: "Admin" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const theme = await getTranslations({ locale: "ar", namespace: "Theme" });
  return <div data-admin-root="">
    <div className="admin-theme-toolbar">
      <ThemeSelector label={theme("label")} system={theme("system")} light={theme("light")} dark={theme("dark")} />
    </div>
    {children}
  </div>;
}
