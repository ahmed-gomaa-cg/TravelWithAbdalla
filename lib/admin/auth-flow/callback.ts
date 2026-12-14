import { safeAdminNext } from "./safe-next";

export const callbackTypes = ["invite", "recovery"] as const;
export type CallbackType = (typeof callbackTypes)[number];

export type CallbackPayload =
  | { kind: "implicit"; accessToken: string; refreshToken: string; type: CallbackType; email: string; next?: string }
  | { kind: "pkce"; code: string; flowId?: string; next?: string }
  | { kind: "error" };

export type CallbackClient = {
  auth: {
    getUser(): Promise<{ data: { user: { id: string; email?: string } | null }; error: unknown }>;
    setSession(tokens: { access_token: string; refresh_token: string }): Promise<{ error: unknown }>;
    exchangeCodeForSession(code: string, options?: { flowId?: string }): Promise<{ data: { redirectType?: string | null }; error: unknown }>;
  };
  rpc(name: "current_app_role"): Promise<{ data: unknown; error: unknown }>;
  from(name: "profiles"): {
    select(fields: "role,is_active"): {
      eq(field: "id", id: string): {
        maybeSingle(): Promise<{ data: { role?: unknown; is_active?: unknown } | null; error: unknown }>;
      };
    };
  };
};

export type CallbackDeps = {
  isDemo: boolean;
  createClient: () => Promise<CallbackClient>;
};

export type CallbackResult =
  | { ok: true; next: string }
  | { ok: false; error: "link" | "preview" };

const MAX_CODE_LENGTH = 2048;
const MAX_ACCESS_TOKEN_LENGTH = 8192;
const MAX_REFRESH_TOKEN_LENGTH = 4096;
const FLOW_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validPayload(value: unknown): value is CallbackPayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const payload = value as Record<string, unknown>;
  if (payload.kind === "error") return Object.keys(payload).length === 1;
  if (payload.kind === "implicit") {
    return Object.keys(payload).every((key) => ["kind", "accessToken", "refreshToken", "type", "email", "next"].includes(key))
      && typeof payload.accessToken === "string" && payload.accessToken.length > 0 && payload.accessToken.length <= MAX_ACCESS_TOKEN_LENGTH
      && typeof payload.refreshToken === "string" && payload.refreshToken.length > 0 && payload.refreshToken.length <= MAX_REFRESH_TOKEN_LENGTH
      && callbackTypes.includes(payload.type as CallbackType)
      && typeof payload.email === "string" && payload.email.length <= 254 && EMAIL_PATTERN.test(payload.email)
      && (payload.next === undefined || typeof payload.next === "string");
  }
  if (payload.kind === "pkce") {
    return Object.keys(payload).every((key) => ["kind", "code", "flowId", "next"].includes(key))
      && typeof payload.code === "string" && payload.code.length > 0 && payload.code.length <= MAX_CODE_LENGTH
      && (payload.flowId === undefined || typeof payload.flowId === "string" && FLOW_ID_PATTERN.test(payload.flowId))
      && (payload.next === undefined || typeof payload.next === "string");
  }
  return false;
}

async function hasActiveAdminProfile(client: CallbackClient, userId: string): Promise<boolean> {
  const [{ data: role, error: roleError }, { data: profile, error: profileError }] = await Promise.all([
    client.rpc("current_app_role"),
    client.from("profiles").select("role,is_active").eq("id", userId).maybeSingle(),
  ]);
  return !roleError && !profileError && profile?.is_active === true
    && (role === "owner" || role === "staff") && profile.role === role;
}

/**
 * Completes a default Supabase e-mail callback without trusting URL claims. The Auth server
 * validates the supplied session/code, then the normal active-profile gate is checked before
 * the route is allowed to commit any staged cookies.
 */
export async function completeAdminAuthCallback(payload: unknown, deps: CallbackDeps): Promise<CallbackResult> {
  if (deps.isDemo) return { ok: false, error: "preview" };
  if (!validPayload(payload) || payload.kind === "error") return { ok: false, error: "link" };

  try {
    const client = await deps.createClient();
    const current = await client.auth.getUser();
    if (current.data.user) return { ok: false, error: "link" };

    if (payload.kind === "implicit") {
      const { error } = await client.auth.setSession({ access_token: payload.accessToken, refresh_token: payload.refreshToken });
      if (error) return { ok: false, error: "link" };
    } else {
      const { data, error } = await client.auth.exchangeCodeForSession(payload.code, payload.flowId ? { flowId: payload.flowId } : undefined);
      if (error || data.redirectType !== "recovery") return { ok: false, error: "link" };
    }

    const verified = await client.auth.getUser();
    if (verified.error || !verified.data.user
      || payload.kind === "implicit" && verified.data.user.email?.trim().toLowerCase() !== payload.email.trim().toLowerCase()
      || !await hasActiveAdminProfile(client, verified.data.user.id)) {
      return { ok: false, error: "link" };
    }
    return { ok: true, next: safeAdminNext(payload.next) };
  } catch {
    return { ok: false, error: "link" };
  }
}
