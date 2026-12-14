import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readPublicSupabaseConfig } from "../env/schema.ts";

/**
 * Browser-safe Supabase client: anon key only, protected by Row Level Security.
 *
 * - NEVER falls back to the service-role key and never reads it.
 * - NEXT_PUBLIC_* variables must be referenced literally so Next.js can inline them.
 * - Returns null (instead of throwing) when the project is not configured, so env-free
 *   builds and pages keep working.
 * - Sessions are not persisted: customers have no accounts. Admin sign-in (step 4) needs
 *   cookie-based server auth (`@supabase/ssr`), which is documented but not installed yet.
 */
export function createBrowserSupabaseClient(): SupabaseClient | null {
  const config = readPublicSupabaseConfig({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  if (!config.configured) return null;

  return createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
