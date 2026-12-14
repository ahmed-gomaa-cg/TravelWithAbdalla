"use client";
import { useActionState } from "react";
import { forgotPasswordAction } from "@/lib/admin/auth-flow/actions";
import type { ForgotState } from "@/lib/admin/auth-flow/forgot";

export function ForgotForm({ copy }: { copy: { title: string; intro: string; email: string; submit: string } }) {
  const [state, action, pending] = useActionState<ForgotState, FormData>(forgotPasswordAction, null);
  return <form action={action} data-forgot-form className="grid gap-3 border-t border-line pt-4">
    <h2 className="text-lg font-bold text-navy">{copy.title}</h2>
    <p className="text-sm">{copy.intro}</p>
    <label className="grid gap-1">{copy.email}<input name="email" type="email" autoComplete="email" required className="min-h-11 rounded-md border border-line px-3" /></label>
    {state && <p role={state.kind === "invalid" ? "alert" : "status"} data-forgot-result={state.kind}>{state.message}</p>}
    <button disabled={pending} className="min-h-11 rounded-md border border-line px-4">{copy.submit}</button>
  </form>;
}
