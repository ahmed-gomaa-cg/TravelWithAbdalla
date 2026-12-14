import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { readPublicSupabaseConfig } from "../env/schema";

export async function createAdminSessionClient() {
  const config = readPublicSupabaseConfig(process.env);
  if (!config.configured) throw new Error("Supabase is not configured");
  const cookieStore = await cookies();
  return createServerClient(config.url, config.anonKey, {
    auth: { experimental: { appendPkceFlowIdToRedirects: true } },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (values) => {
        for (const { name, value, options } of values) {
          try { cookieStore.set(name, value, options); } catch { /* Server Components cannot write cookies; proxy refreshes them. */ }
        }
      },
    },
  });
}
