"use client";

import { useTranslations } from "next-intl";

export default function ErrorBoundary({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("Error");

  return (
    <main className="mx-auto w-[min(1180px,calc(100%-32px))] py-16">
      <h1 className="mb-4 text-[clamp(2rem,6vw,3rem)] font-semibold text-navy">{t("title")}</h1>
      <p className="mb-8 max-w-[60ch] text-muted">{t("body")}</p>
      <button
        type="button"
        onClick={reset}
        className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-(--radius-control) bg-navy px-5 font-bold text-white"
      >
        {t("retry")}
      </button>
    </main>
  );
}
