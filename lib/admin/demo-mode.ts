import { hasAnySupabaseConfig, type EnvSource } from "../env/schema";

export function canUseAdminDemo(env: EnvSource & { VERCEL_ENV?: string }): boolean {
  return env.VERCEL_ENV !== "production" && !hasAnySupabaseConfig(env);
}
