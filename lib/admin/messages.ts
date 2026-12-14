import "server-only";
import { getTranslations } from "next-intl/server";
export type AdminTranslator = ((key: string) => string) & { raw: (key: string) => unknown };
export async function getAdminTranslations(namespace: string): Promise<AdminTranslator> {
  return await getTranslations({ locale: "ar", namespace } as never) as unknown as AdminTranslator;
}
