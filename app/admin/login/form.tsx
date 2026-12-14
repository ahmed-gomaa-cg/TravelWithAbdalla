"use client";
import { useActionState } from "react";
import { demoLoginAction, loginAction } from "@/lib/admin/session-actions";
import type { LoginState } from "@/lib/admin/session-actions";

export function LoginForm({ isDemo, copy }: { isDemo: boolean; copy: { email: string; password: string; submit: string; demoOwner: string; demoStaff: string } }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, null);
  return <div className="grid gap-4">
    <form action={action} className="grid gap-3">
      <label className="grid gap-1">{copy.email}<input name="email" type="email" autoComplete="username" required className="min-h-11 rounded-md border border-line px-3" /></label>
      <label className="grid gap-1">{copy.password}<input name="password" type="password" autoComplete="current-password" required className="min-h-11 rounded-md border border-line px-3" /></label>
      {state?.error && <p role="alert">{state.error}</p>}
      <button disabled={pending} className="min-h-11 rounded-md bg-navy px-4 text-white">{copy.submit}</button>
    </form>
    {isDemo && <div className="grid gap-2 border-t border-line pt-4">
      <form action={demoLoginAction}><input type="hidden" name="role" value="owner" /><button className="min-h-11 w-full rounded-md bg-gold px-4">{copy.demoOwner}</button></form>
      <form action={demoLoginAction}><input type="hidden" name="role" value="staff" /><button className="min-h-11 w-full rounded-md border border-line px-4">{copy.demoStaff}</button></form>
    </div>}
  </div>;
}
