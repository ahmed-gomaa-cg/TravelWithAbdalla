import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminTranslations } from "@/lib/admin/messages";
import { getAdminAccessStatus } from "@/lib/admin/auth";
import { SetPasswordForm } from "./form";

/**
 * Reached through /admin/auth/confirm (invite or recovery link) with a fresh cookie session.
 * A signed-in person without an active profile may still set a password; the action then
 * sends them to the no-access page.
 */
export default async function SetPasswordPage() {
  const access = await getAdminAccessStatus();
  if (!access.authenticated) redirect("/admin/login");

  const t = await getAdminTranslations("Admin.shell");
  const preview = access.identity?.mode === "demo";

  return (
    <main className="flex min-h-screen items-center justify-center bg-offwhite p-4" dir="rtl">
      <div className="w-full max-w-md space-y-6 rounded-xl bg-white p-8 shadow-sm border border-line">
        <div className="grid gap-2 text-center">
          <h1 className="text-2xl font-bold text-navy">{t("auth.setTitle")}</h1>
          <p className="text-sm">{t("auth.setIntro")}</p>
        </div>
        {preview ? (
          <div className="grid gap-3">
            <p role="status" data-preview-note>{t("auth.demo")}</p>
            <Link className="min-h-11 rounded-md border border-line px-4 py-2 text-center" href="/admin">{t("dashboard")}</Link>
          </div>
        ) : (
          <SetPasswordForm copy={{ password: t("auth.newPassword"), confirm: t("auth.confirmPassword"), hint: t("auth.passwordHint"), submit: t("auth.setSubmit") }} />
        )}
      </div>
    </main>
  );
}
