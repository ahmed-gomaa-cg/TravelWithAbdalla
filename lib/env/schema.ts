/**
 * Environment validation (pure module: no framework imports, so node:test can run it).
 *
 * Rules
 * - Env-free is a supported state: nothing here throws at import or build time. Callers
 *   receive a discriminated result and decide what to do (the landing page and `next build`
 *   never need a database).
 * - Empty strings count as "not set" (a copied .env.example has empty values).
 * - Technical configuration and secrets live in env only. Business content (texts, contact
 *   details, deposit %, hold hours, templates) lives in the database and is NOT read from env.
 */
import { z } from "zod";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const httpUrl = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .trim()
    .refine((value) => {
      try {
        const url = new URL(value);
        return url.protocol === "https:" || url.protocol === "http:";
      } catch {
        return false;
      }
    }, "must be an absolute http(s) URL")
    .optional(),
);

const secretString = z.preprocess(
  emptyToUndefined,
  z.string().trim().min(20, "looks too short to be a Supabase key").optional(),
);

export type EnvSource = Record<string, string | undefined>;

export type SupabasePublicConfig =
  | { configured: true; url: string; anonKey: string }
  | { configured: false; reason: "missing" | "incomplete" | "invalid"; issues: string[] };

export type SupabaseServiceConfig =
  | { configured: true; url: string; serviceRoleKey: string }
  | { configured: false; reason: "missing" | "incomplete" | "invalid"; issues: string[] };

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: httpUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: secretString,
});

const serviceSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: httpUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: secretString,
  SUPABASE_SERVICE_ROLE_KEY: secretString,
});

function issuesOf(error: z.ZodError): string[] {
  return error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
}

/** Browser-safe Supabase settings (URL + anon key). Never reads the service-role key. */
export function readPublicSupabaseConfig(env: EnvSource): SupabasePublicConfig {
  const parsed = publicSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  if (!parsed.success) return { configured: false, reason: "invalid", issues: issuesOf(parsed.error) };

  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey } = parsed.data;
  if (!url && !anonKey) {
    return {
      configured: false,
      reason: "missing",
      issues: ["NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set"],
    };
  }
  if (!url || !anonKey) {
    return {
      configured: false,
      reason: "incomplete",
      issues: [
        !url ? "NEXT_PUBLIC_SUPABASE_URL is not set" : "NEXT_PUBLIC_SUPABASE_ANON_KEY is not set",
      ],
    };
  }
  return { configured: true, url, anonKey };
}

/**
 * Server-only Supabase settings. The service-role key bypasses RLS, so this must only be
 * called from server code (lib/supabase/server.ts enforces that with `server-only`).
 */
export function readServiceRoleConfig(env: EnvSource): SupabaseServiceConfig {
  const parsed = serviceSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
  });
  if (!parsed.success) return { configured: false, reason: "invalid", issues: issuesOf(parsed.error) };

  const {
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey,
    SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
  } = parsed.data;

  if (!url && !serviceRoleKey) {
    return {
      configured: false,
      reason: "missing",
      issues: ["NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set"],
    };
  }
  if (!url || !serviceRoleKey) {
    return {
      configured: false,
      reason: "incomplete",
      issues: [!url ? "NEXT_PUBLIC_SUPABASE_URL is not set" : "SUPABASE_SERVICE_ROLE_KEY is not set"],
    };
  }
  if (anonKey && anonKey === serviceRoleKey) {
    return {
      configured: false,
      reason: "invalid",
      issues: ["SUPABASE_SERVICE_ROLE_KEY must not be the same value as the anon key"],
    };
  }
  return { configured: true, url, serviceRoleKey };
}

/**
 * Names of env variables that would expose a secret to the browser because they carry the
 * NEXT_PUBLIC_ prefix but look like a secret. Used by tests and by the server client factory.
 */
export function hasAnySupabaseConfig(env:EnvSource):boolean{return [env.NEXT_PUBLIC_SUPABASE_URL,env.NEXT_PUBLIC_SUPABASE_ANON_KEY,env.SUPABASE_SERVICE_ROLE_KEY].some(value=>typeof value==="string"&&value.trim().length>0);}

export function findPublicSecretLeaks(env: EnvSource): string[] {
  const suspicious = /(SERVICE_ROLE|SECRET|PRIVATE|PASSWORD|RESEND|API_KEY)/i;
  return Object.keys(env).filter(
    (name) => name.startsWith("NEXT_PUBLIC_") && suspicious.test(name) && !!env[name],
  );
}

/** Safe, value-free summary for logs and docs. Never include the values themselves. */
export function describeEnvStatus(env: EnvSource) {
  const publicConfig = readPublicSupabaseConfig(env);
  const serviceConfig = readServiceRoleConfig(env);
  return {
    supabasePublic: publicConfig.configured ? "configured" : publicConfig.reason,
    supabaseServiceRole: serviceConfig.configured ? "configured" : serviceConfig.reason,
    publicSecretLeaks: findPublicSecretLeaks(env),
  };
}
