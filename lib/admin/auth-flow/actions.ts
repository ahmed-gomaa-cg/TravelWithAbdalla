"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createAdminSessionClient } from "../../supabase/admin-session";
import { getAdminAccessStatus } from "../auth";
import { canUseAdminDemo } from "../demo-mode";
import { requestPasswordReset, type ForgotState } from "./forgot";
import { performSetPassword, type SetPasswordState } from "./set-password";

const THROTTLE_COOKIE = "twa_admin_reset";
const THROTTLE_SECONDS = 60;

export async function forgotPasswordAction(_previous: ForgotState, formData: FormData): Promise<ForgotState> {
  return requestPasswordReset(formData, {
    isDemo: canUseAdminDemo(process.env),
    createClient: createAdminSessionClient,
    throttle: {
      recentlySent: async () => Boolean((await cookies()).get(THROTTLE_COOKIE)),
      markSent: async () => {
        (await cookies()).set(THROTTLE_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/admin", maxAge: THROTTLE_SECONDS });
      },
    },
  });
}

export async function setPasswordAction(_previous: SetPasswordState, formData: FormData): Promise<SetPasswordState> {
  return performSetPassword(formData, { getAccess: getAdminAccessStatus, createClient: createAdminSessionClient, redirect });
}
