import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { readPublicSupabaseConfig } from "../env/schema";

export type CallbackCookie = {
  name: string;
  value: string;
  options?: CookieOptions;
};

/**
 * Anon-only callback client whose cookie writes are staged by the route. The route commits them
 * only after Auth server validation and the active admin profile gate both succeed.
 */
export function createAdminCallbackClient(
  requestCookies: { name: string; value: string }[],
  stageCookies: (values: CallbackCookie[]) => void,
) {
  const config = readPublicSupabaseConfig(process.env);
  if (!config.configured) throw new Error("Supabase is not configured");
  return createServerClient(config.url, config.anonKey, {
    auth: { experimental: { appendPkceFlowIdToRedirects: true } },
    cookies: {
      getAll: () => requestCookies,
      setAll: (values) => stageCookies(values as CallbackCookie[]),
    },
  });
}
