"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import copy from "@/messages/admin/reviews.json";
import { ConfirmButton, FormFeedback, Select, Text, Textarea } from "@/components/admin/ui";
import { isValidAdminImageSource, prepareAdminImage } from "@/lib/admin/image-prepare";
import { uploadAdminImage } from "@/lib/admin/media-actions";
import { createReview, deleteReview, setReviewApproval, updateReview } from "@/lib/admin/reviews/actions";
import type { AdminReview, ReviewTrip } from "@/lib/admin/reviews";

type ReviewSource = "facebook" | "whatsapp" | "manual";
type Draft = { id?: string; trip_id: string; name: string; rating: number; comment_source_locale: "ar" | "en"; comment: string; source: ReviewSource; photos: string[]; is_approved: boolean };
const empty = (tripId = ""): Draft => ({ trip_id: tripId, name: "", rating: 5, comment_source_locale: "ar", comment: "", source: "manual", photos: [], is_approved: false });
const draftOf = (row: AdminReview): Draft => ({ id: row.id, trip_id: row.trip_id, name: row.name, rating: row.rating, comment_source_locale: row.comment_source_locale, comment: row.comment_source_locale === "ar" ? row.comment_ar ?? "" : row.comment_en ?? "", source: row.source, photos: row.photos ?? [], is_approved: row.is_approved });

function ReviewPhotos({ draft, onChange, onFeedback }: { draft: Draft; onChange: (photos: string[]) => void; onFeedback: (message: string, error: boolean) => void }) {
  const [uploading, setUploading] = useState(false);
  const addFiles = async (files: FileList | null) => {
    if (!files?.length || uploading) return;
    const selected = Array.from(files);
    if (selected.some((file) => !isValidAdminImageSource(file))) {
      onFeedback(copy.invalid, true);
      return;
    }
    setUploading(true);
    onFeedback(copy.preparing, false);
    try {
      const photos = [...draft.photos];
      for (const file of selected) {
        const prepared = await prepareAdminImage(file, { invalid: copy.invalid, failed: copy.prepareFailed });
        if (!prepared.ok) {
          onFeedback(prepared.error, true);
          return;
        }
        const data = new FormData();
        data.set("prefix", `trips/${draft.trip_id}/reviews`);
        data.set("file", prepared.file);
        const result = await uploadAdminImage(data);
        if (!result.ok) {
          onFeedback(result.error, true);
          return;
        }
        photos.push(result.path);
        onChange([...photos]);
      }
      onFeedback(copy.uploaded, false);
    } catch {
      onFeedback(copy.uploadFailed, true);
    } finally {
      setUploading(false);
    }
  };
  return <section className="grid gap-2" aria-busy={uploading}><label className="grid gap-1.5 text-sm font-medium">{copy.photos}<input className="min-h-11 rounded border border-line bg-white px-3 py-2" type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple disabled={uploading || !draft.trip_id} onChange={(event) => { void addFiles(event.target.files); event.target.value = ""; }} /></label>{draft.photos.length > 0 && <ul className="grid gap-2">{draft.photos.map((path, index) => <li key={path} className="flex min-h-11 items-center justify-between gap-3 rounded border border-line px-3"><span className="truncate text-sm" dir="ltr">{path}</span><button type="button" className="min-h-11 px-2 text-rose-800" onClick={() => onChange(draft.photos.filter((_, itemIndex) => itemIndex !== index))}>{copy.remove}</button></li>)}</ul>}</section>;
}

export function ReviewManager({ reviews, trips }: { reviews: AdminReview[]; trips: ReviewTrip[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  const save = () => {
    if (!draft) return;
    startTransition(async () => {
      const result = draft.id ? await updateReview(draft) : await createReview(draft);
      setError(!result.ok);
      setMessage(result.ok ? (draft.id ? copy.updated : copy.created) : result.error);
      if (result.ok) { setDraft(null); router.refresh(); }
    });
  };
  const toggle = (row: AdminReview) => startTransition(async () => {
    const result = await setReviewApproval({ id: row.id, approved: !row.is_approved });
    setError(!result.ok);
    setMessage(result.ok ? copy.updated : result.error);
    if (result.ok) router.refresh();
  });
  const remove = (id: string) => startTransition(async () => {
    const result = await deleteReview({ id });
    setError(!result.ok);
    setMessage(result.ok ? copy.deleted : result.error);
    if (result.ok) router.refresh();
  });
  return <div className="grid gap-4"><div className="flex flex-wrap items-center justify-between gap-3"><button className="min-h-11 rounded bg-teal px-4 text-white" type="button" disabled={!trips.length} onClick={() => setDraft(empty(trips[0]?.id))}>{copy.add}</button><FormFeedback message={message} error={error} /></div>{draft && <section className="grid gap-4 rounded-(--radius-card) border border-line bg-white p-4"><div className="flex items-center justify-between gap-3"><h2 className="font-semibold text-navy">{draft.id ? copy.edit : copy.add}</h2><button className="min-h-11 px-3 text-muted" type="button" onClick={() => setDraft(null)}>{copy.cancel}</button></div><Select label={copy.trip} value={draft.trip_id} required onChange={(event) => setDraft({ ...draft, trip_id: event.target.value, photos: [] })}>{trips.map((trip) => <option key={trip.id} value={trip.id}>{trip.title_ar}</option>)}</Select><Text label={copy.name} required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /><Select label={copy.rating} value={String(draft.rating)} onChange={(event) => setDraft({ ...draft, rating: Number(event.target.value) })}>{[1, 2, 3, 4, 5].map((rating) => <option key={rating} value={rating}>{rating} {copy.stars}</option>)}</Select><Select label={copy.language} value={draft.comment_source_locale} onChange={(event) => setDraft({ ...draft, comment_source_locale: event.target.value as "ar" | "en" })}><option value="ar">{copy.arabic}</option><option value="en">{copy.english}</option></Select><Textarea label={copy.comment} required lang={draft.comment_source_locale} dir={draft.comment_source_locale === "en" ? "ltr" : "rtl"} value={draft.comment} onChange={(event) => setDraft({ ...draft, comment: event.target.value })} /><Select label={copy.source} value={draft.source} onChange={(event) => setDraft({ ...draft, source: event.target.value as ReviewSource })}>{(["facebook", "whatsapp", "manual"] as const).map((source) => <option key={source} value={source}>{copy[source]}</option>)}</Select><ReviewPhotos draft={draft} onFeedback={(nextMessage, nextError) => { setMessage(nextMessage); setError(nextError); }} onChange={(photos) => setDraft({ ...draft, photos })} /><button className="min-h-11 rounded bg-teal px-4 text-white disabled:opacity-60" type="button" disabled={pending} onClick={save}>{copy.save}</button></section>}{reviews.length ? <ul className="grid gap-3">{reviews.map((row) => <li key={row.id} className="grid gap-3 rounded-(--radius-card) border border-line bg-white p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold text-navy">{row.name}</p><p className="text-sm text-muted">{trips.find((trip) => trip.id === row.trip_id)?.title_ar}</p></div><span className="rounded bg-amber-100 px-2 py-1 text-sm">{row.rating} {copy.stars}</span></div><p dir={row.comment_source_locale === "en" ? "ltr" : "rtl"} lang={row.comment_source_locale}>{row.comment_source_locale === "ar" ? row.comment_ar : row.comment_en}</p>{row.is_demo && <span className="text-sm text-muted">{copy.demo}</span>}<div className="flex flex-wrap gap-2"><button className="min-h-11 rounded border border-line px-3" type="button" onClick={() => setDraft(draftOf(row))}>{copy.edit}</button><button className="min-h-11 rounded border border-teal px-3 text-teal" type="button" disabled={pending} onClick={() => toggle(row)}>{row.is_approved ? copy.hide : copy.approve}</button><ConfirmButton className="min-h-11 rounded border border-rose-300 px-3 text-rose-800" type="button" disabled={pending} confirmLabel={copy.confirmDelete} onClick={() => remove(row.id)}>{copy.delete}</ConfirmButton></div></li>)}</ul> : <p className="rounded border border-dashed border-line bg-white p-6 text-center text-muted">{copy.empty}</p>}</div>;
}
