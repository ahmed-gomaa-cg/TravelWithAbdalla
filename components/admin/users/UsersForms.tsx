"use client";
import { useState } from "react";
import { ConfirmButton, FormFeedback, Select, Text } from "@/components/admin/ui";
import { inviteUser, setUserActive, setUserRole } from "@/lib/admin/users/actions";
import { inviteSchema, userRoles, type UserRole } from "@/lib/admin/users/model";

type Dict = Record<string, string>;
const buttonClass = "min-h-11 rounded px-4 py-2 disabled:opacity-50";

export function UserControls({ id, role: initialRole, active: initialActive, self, ui, roles }: { id: string; role: UserRole; active: boolean; self: boolean; ui: Dict; roles: Dict }) {
  const [role, setRole] = useState<UserRole>(initialRole);
  const [active, setActive] = useState(initialActive);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  async function changeRole(next: UserRole) {
    const previous = role;
    setRole(next);
    setBusy(true);
    const result = await setUserRole({ id, role: next });
    setBusy(false);
    setFailed(!result.ok);
    if (!result.ok) setRole(previous);
    setMessage(result.ok ? ui.roleChanged : result.error);
  }

  async function changeActive(next: boolean) {
    setBusy(true);
    const result = await setUserActive({ id, active: next });
    setBusy(false);
    setFailed(!result.ok);
    if (result.ok) setActive(next);
    setMessage(result.ok ? ui.statusChanged : result.error);
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2" data-user={id}>
      <select aria-label={ui.roleLabel} className="min-h-11 rounded-md border border-line bg-white px-3" value={role} disabled={busy} onChange={(event) => changeRole(event.target.value as UserRole)}>
        {userRoles.map((value) => <option key={value} value={value}>{roles[value]}</option>)}
      </select>
      {active
        ? <ConfirmButton type="button" className={`${buttonClass} border border-rose-300 text-rose-800`} confirmLabel={ui.confirmDeactivate} disabled={busy || self} onClick={() => changeActive(false)}>{ui.deactivate}</ConfirmButton>
        : <button type="button" className={`${buttonClass} bg-teal text-white`} disabled={busy} onClick={() => changeActive(true)}>{ui.reactivate}</button>}
      <FormFeedback message={message} error={failed} />
    </div>
  );
}

export function InviteForm({ ui, roles, roleHelp }: { ui: Dict; roles: Dict; roleHelp: Dict }) {
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<UserRole>("staff");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const parsed = inviteSchema.safeParse({ email, displayName, role });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!parsed.success) {
      setFailed(true);
      setMessage(parsed.error.issues.some((issue) => issue.path[0] === "email") ? ui.invalidEmail : ui.invalidName);
      return;
    }
    setBusy(true);
    const result = await inviteUser(parsed.data);
    setBusy(false);
    setFailed(!result.ok);
    if (result.ok) {
      setMessage(ui.invited.replace("%email%", parsed.data.email));
      setEmail("");
      setDisplayName("");
    } else setMessage(result.error);
  }

  return (
    <form className="grid gap-4 rounded-md border border-line bg-white p-4" data-invite-form onSubmit={submit} noValidate>
      <p role="heading" aria-level={2} className="font-semibold text-navy">{ui.inviteTitle}</p>
      <p className="text-sm text-muted">{ui.inviteNote}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Text label={ui.email} type="email" dir="ltr" autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} required />
        <Text label={ui.displayName} value={displayName} onChange={(event) => setDisplayName(event.target.value)} required />
      </div>
      <Select label={ui.role} value={role} onChange={(event) => setRole(event.target.value as UserRole)}>
        {userRoles.map((value) => <option key={value} value={value}>{roles[value]}</option>)}
      </Select>
      <p className="text-sm text-muted">{roleHelp[role]}</p>
      <FormFeedback message={message} error={failed} />
      <div>
        <button type="submit" className={`${buttonClass} bg-teal text-white`} disabled={busy}>{busy ? ui.sending : ui.sendInvite}</button>
      </div>
    </form>
  );
}
