"use client";
import { useActionState } from "react";
import { setPasswordAction } from "@/lib/admin/auth-flow/actions";
import type { SetPasswordState } from "@/lib/admin/auth-flow/set-password";

export function SetPasswordForm({ copy }: { copy: { password: string; confirm: string; hint: string; submit: string } }) {
  const [state, action, pending] = useActionState<SetPasswordState, FormData>(setPasswordAction, null);
  return <form action={action} data-set-password-form className="grid gap-3">
    <label className="grid gap-1">{copy.password}<input name="password" type="password" autoComplete="new-password" required aria-describedby="password-hint" className="min-h-11 rounded-md border border-line px-3" /></label>
    <p id="password-hint" className="text-sm">{copy.hint}</p>
    <label className="grid gap-1">{copy.confirm}<input name="confirm" type="password" autoComplete="new-password" required className="min-h-11 rounded-md border border-line px-3" /></label>
    {state?.error && <p role="alert">{state.error}</p>}
    <button disabled={pending} className="min-h-11 rounded-md bg-navy px-4 text-white">{copy.submit}</button>
  </form>;
}
