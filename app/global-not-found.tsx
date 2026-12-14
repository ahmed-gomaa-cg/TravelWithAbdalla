import { headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import RootLayout from "./layout";
import NotFoundPage from "./[locale]/(site)/not-found";
import AdminNotFound from "./admin/(panel)/not-found";

/**
 * Framework routing-level 404: unlike a thrown notFound(), this renders the full document
 * server-side in Next 16.4, including language, direction, text and the language switch.
 * It deliberately reuses the same localized UI and document as normal pages.
 */
export default async function GlobalNotFound() {
  const isAdmin = (await headers()).get("X-TWA-ADMIN") === "1";
  return (
    <RootLayout>
      <NextIntlClientProvider>
        {isAdmin ? <AdminNotFound /> : <NotFoundPage />}
      </NextIntlClientProvider>
    </RootLayout>
  );
}
