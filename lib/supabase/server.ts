import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readPublicSupabaseConfig, readServiceRoleConfig } from "../env/schema.ts";

/** Raised when server code asks for a database client but the project is not configured. */
export class SupabaseNotConfiguredError extends Error {
  readonly reason: string;
  readonly issues: string[];

  constructor(kind: "public" | "service-role", reason: string, issues: string[]) {
    super(`Supabase ${kind} client is not configured (${reason}): ${issues.join("; ")}`);
    this.name = "SupabaseNotConfiguredError";
    this.reason = reason;
    this.issues = issues;
  }
}

const serverAuthOptions = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
} as const;

/**
 * Anon-key client for server-rendered PUBLIC reads. Subject to RLS exactly like the browser
 * client. Returns null when not configured so callers can use built-in defaults.
 */
export function createPublicServerClient(): SupabaseClient | null {
  const config = readPublicSupabaseConfig(process.env);
  if (!config.configured) return null;
  return createClient(config.url, config.anonKey, { auth: serverAuthOptions });
}

/**
 * Service-role client: BYPASSES Row Level Security. Only for trusted server code (server
 * actions, route handlers, scheduled jobs) after the caller has been authorised. Throws when
 * not configured instead of silently degrading, because a missing admin client is a bug.
 *
 * `import "server-only"` makes the build fail if a client component imports this module.
 */
export function createServiceRoleClient(): SupabaseClient {
  const config = readServiceRoleConfig(process.env);
  if (!config.configured) {
    throw new SupabaseNotConfiguredError("service-role", config.reason, config.issues);
  }
  return createClient(config.url, config.serviceRoleKey, { auth: serverAuthOptions });
}
