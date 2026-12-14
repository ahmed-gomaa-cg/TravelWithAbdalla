import { redirect } from "next/navigation";
import { getAdminTranslations } from "@/lib/admin/messages";
import { getAdminAccessStatus } from "@/lib/admin/auth";
import { canUseAdminDemo } from "@/lib/admin/demo-mode";
import { LoginForm } from "./form";
import { ForgotForm } from "./forgot-form";

const errorKeys: Record<string, string> = { link: "auth.linkError", preview: "auth.previewError", disabled: "auth.disabledError" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const access = await getAdminAccessStatus();
  if (access.identity) redirect("/admin");
  if (access.authenticated) redirect("/admin/no-access");

  const t = await getAdminTranslations("Admin.shell");
  const isDemo = canUseAdminDemo(process.env);
  const { error } = await searchParams;
  const errorKey = typeof error === "string" && Object.hasOwn(errorKeys, error) ? errorKeys[error] : null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-offwhite p-4" dir="rtl">
      <div className="w-full max-w-md space-y-8 rounded-xl bg-white p-8 shadow-sm border border-line">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-navy">{t("login")}</h1>
        </div>
        {errorKey && <p role="alert" data-login-error={error as string} className="rounded-md border border-line p-3">{t(errorKey)}</p>}
        <LoginForm isDemo={isDemo} copy={{ email: t("email"), password: t("password"), submit: t("submit"), demoOwner: t("demoOwner"), demoStaff: t("demoStaff") }} />
        <ForgotForm copy={{ title: t("auth.forgotTitle"), intro: t("auth.forgotIntro"), email: t("email"), submit: t("auth.forgotSubmit") }} />
      </div>
    </main>
  );
}
