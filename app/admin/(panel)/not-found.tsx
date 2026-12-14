import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function AdminNotFound() {
  const t = await getTranslations({ locale: "ar", namespace: "Admin" });

  return (
    <main className="mx-auto w-[min(720px,calc(100%-32px))] py-16">
      <h1 className="mb-4 text-[clamp(1.8rem,5vw,2.6rem)] font-semibold text-navy">{t("title")}</h1>
      <p className="mb-8 text-muted">{t("body")}</p>
      {/* /admin is outside the locale routing; "/" is the Arabic home. */}
      <Link
        href="/"
        className="inline-flex min-h-12 items-center justify-center rounded-(--radius-control) bg-gold px-5 font-bold text-navy hover:bg-gold-soft"
      >
        {t("backHome")}
      </Link>
    </main>
  );
}
