"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import copy from "@/messages/admin/inquiries.json";
import { FormFeedback, Select, Textarea } from "@/components/admin/ui";
import { updateInquiry } from "@/lib/admin/inquiries/actions";
import type { AdminInquiry } from "@/lib/admin/inquiries";

const labels = (value: "group" | "private_yacht" | "contact" | "new" | "contacted" | "closed") => copy[value];
const whatsapp = (phone: string) => `https://wa.me/20${phone.replace(/^0/, "").replace(/\D/g, "")}`;

export function InquiryManager({ inquiries }: { inquiries: AdminInquiry[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<AdminInquiry | null>(inquiries[0] ?? null);
  const [notes, setNotes] = useState(selected?.admin_notes ?? "");
  const [status, setStatus] = useState<"new" | "contacted" | "closed">(selected?.status ?? "new");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const choose = (inquiry: AdminInquiry) => { setSelected(inquiry); setNotes(inquiry.admin_notes ?? ""); setStatus(inquiry.status); };
  const save = () => {
    if (!selected) return;
    startTransition(async () => {
      const result = await updateInquiry({ id: selected.id, status, admin_notes: notes || null });
      setMessage(result.ok ? copy.updated : result.error);
      if (result.ok) router.refresh();
    });
  };
  if (!inquiries.length) return <p className="rounded border border-dashed border-line bg-white p-6 text-center text-muted">{copy.empty}</p>;
  return <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,0.9fr)]"><ul className="grid content-start gap-3">{inquiries.map((inquiry) => <li key={inquiry.id}><button type="button" className={`grid min-h-11 w-full gap-2 rounded-(--radius-card) border p-4 text-start ${selected?.id === inquiry.id ? "border-teal bg-teal/5" : "border-line bg-white"}`} onClick={() => choose(inquiry)}><div className="flex flex-wrap items-start justify-between gap-2"><strong className="text-navy">{inquiry.name}</strong><span className="rounded bg-slate-100 px-2 py-1 text-sm">{labels(inquiry.status)}</span></div><span className="text-sm text-muted">{labels(inquiry.kind)}</span>{inquiry.message && <span className="line-clamp-2 text-sm">{inquiry.message}</span>}</button></li>)}</ul>{selected && <aside className="grid content-start gap-4 rounded-(--radius-card) border border-line bg-white p-4"><h2 className="font-semibold text-navy">{selected.name}</h2><dl className="grid gap-3"><div><dt className="text-sm text-muted">{copy.kind}</dt><dd>{labels(selected.kind)}</dd></div>{selected.organization && <div><dt className="text-sm text-muted">{copy.organization}</dt><dd>{selected.organization}</dd></div>}{selected.people_count && <div><dt className="text-sm text-muted">{copy.people}</dt><dd>{selected.people_count}</dd></div>}{selected.preferred_date && <div><dt className="text-sm text-muted">{copy.preferredDate}</dt><dd>{selected.preferred_date}</dd></div>}<div><dt className="text-sm text-muted">{copy.language}</dt><dd>{selected.locale === "ar" ? copy.arabic : copy.english}</dd></div>{selected.message && <div><dt className="text-sm text-muted">{copy.message}</dt><dd dir={selected.locale === "en" ? "ltr" : "rtl"}>{selected.message}</dd></div>}</dl><div className="flex flex-wrap gap-2">{selected.phone && <><a className="inline-flex min-h-11 items-center rounded border border-teal px-3 text-teal" href={whatsapp(selected.phone)} target="_blank" rel="noreferrer">{copy.whatsapp}</a><a className="inline-flex min-h-11 items-center rounded border border-line px-3" href={`tel:${selected.phone}`}>{copy.call}</a></>}{selected.email && <a className="inline-flex min-h-11 items-center rounded border border-line px-3" href={`mailto:${selected.email}`}>{copy.emailLink}</a>}</div><Select label={copy.status} value={status} onChange={(event) => setStatus(event.target.value as "new" | "contacted" | "closed")}><option value="new">{copy.new}</option><option value="contacted">{copy.contacted}</option><option value="closed">{copy.closed}</option></Select><Textarea label={copy.notes} value={notes} onChange={(event) => setNotes(event.target.value)} /><button className="min-h-11 rounded bg-teal px-4 text-white disabled:opacity-60" type="button" disabled={pending} onClick={save}>{copy.save}</button><FormFeedback message={message} error={Boolean(message && message !== copy.updated)} /></aside>}</div>;
}
