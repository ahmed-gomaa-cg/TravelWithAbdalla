import { createAdminSessionClient } from "@/lib/supabase/admin-session";
import { canUseAdminDemo } from "@/lib/admin/demo-mode";
import { confirmLink } from "@/lib/admin/auth-flow/confirm";

export const dynamic = "force-dynamic";

/** E-mail link target for invitations and password recovery (see docs/admin/auth.md). */
export async function GET(request: Request) {
  return confirmLink(request.url, { isDemo: canUseAdminDemo(process.env), createClient: createAdminSessionClient });
}
