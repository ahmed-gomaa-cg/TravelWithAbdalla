"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmButton, FormFeedback } from "@/components/admin/ui";
import { deleteTrip, duplicateTrip, setTripActive } from "@/lib/admin/trips/actions";

type Result<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

type Copy = {
  edit: string;
  duplicate: string;
  departures: string;
  publicPage: string;
  deactivate: string;
  activate: string;
  delete: string;
  confirmDeactivate: string;
  confirmDelete: string;
  duplicated: string;
};

export function TripRowActions({ id, slug, active, copy }: { id: string; slug: string; active: boolean; copy: Copy }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run<T>(operation: () => Promise<Result<T>>, success?: string): Promise<Result<T> | undefined> {
    setBusy(true);
    const result = await operation();
    setBusy(false);
    if (!result.ok) {
      setError(true);
      setMessage(result.error);
      return;
    }
    setError(false);
    setMessage(success ?? "");
    return result;
  }

  async function duplicate() {
    const result = await run(() => duplicateTrip({ id }), copy.duplicated);
    if (result?.ok) router.push(`/admin/trips/${result.data.id}`);
  }

  async function toggle() {
    const result = await run(() => setTripActive({ id, is_active: !active }));
    if (result?.ok) window.location.reload();
  }

  async function remove() {
    const result = await run(() => deleteTrip({ id }));
    if (result?.ok) window.location.reload();
  }

  return (
    <div className="grid gap-2">
      <nav className="flex flex-wrap gap-2">
        <Link className="inline-flex min-h-11 items-center rounded-md border border-line px-3" href={`/admin/trips/${id}`}>{copy.edit}</Link>
        <button type="button" disabled={busy} className="min-h-11 rounded-md border border-line px-3" onClick={duplicate}>{copy.duplicate}</button>
        <Link className="inline-flex min-h-11 items-center rounded-md border border-line px-3" href={`/admin/departures?trip=${id}`}>{copy.departures}</Link>
        <a className="inline-flex min-h-11 items-center rounded-md border border-line px-3" href={`/trips/${slug}`} target="_blank" rel="noreferrer">{copy.publicPage}</a>
        <ConfirmButton type="button" disabled={busy} className="min-h-11 rounded-md border border-line px-3" confirmLabel={copy.confirmDeactivate} onClick={toggle}>{active ? copy.deactivate : copy.activate}</ConfirmButton>
        <ConfirmButton type="button" disabled={busy} className="min-h-11 rounded-md border border-rose-300 px-3 text-rose-800" confirmLabel={copy.confirmDelete} onClick={remove}>{copy.delete}</ConfirmButton>
      </nav>
      <FormFeedback message={message} error={error} />
    </div>
  );
}
