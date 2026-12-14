import Link from "next/link";
import { getAdminTranslations } from "@/lib/admin/messages";
import { PageHeader } from "@/components/admin/ui";

export default async function NoAccessPage() {
  const t = await getAdminTranslations("Admin.shell");
  return <main className="mx-auto grid min-h-screen max-w-xl content-center gap-4 p-6" dir="rtl"><PageHeader title={t("title")} /><p role="alert">{t("noAccess")}</p><Link className="min-h-11 rounded-md border border-line px-4 py-2" href="/admin/login">{t("login")}</Link></main>;
}
