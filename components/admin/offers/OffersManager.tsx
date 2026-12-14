"use client";
import { useState, type FormEvent } from "react";
import { saveOffer } from "@/lib/admin/offers/actions";
import { formatCairoDateTime } from "@/lib/i18n/format";

type Trip = { id: string; title_ar: string };
type Offer = { id: string; trip_id: string; label_ar: string; label_en: string | null; discount_percent: number; starts_at: string; ends_at: string; is_active: boolean };
type FormState = { trip_id: string; label_ar: string; label_en: string; discount_percent: number | string; starts_local: string; ends_local: string; is_active: boolean };
const blank = (): FormState => ({ trip_id: "", label_ar: "", label_en: "", discount_percent: 10, starts_local: "", ends_local: "", is_active: true });
function cairoInput(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}
const cairoDate = (value: string) => formatCairoDateTime(value, "ar");

export function OffersManager({ trips, offers, copy, now }: { trips: Trip[]; offers: Offer[]; copy: Record<string, string>; now: string }) {
  const [form, setForm] = useState<FormState>(blank());
  const [id, setId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const put = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((old) => ({ ...old, [key]: value }));
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = await saveOffer({ id, trip_id: form.trip_id, label_ar: form.label_ar, label_en: form.label_en || null, discount_percent: Number(form.discount_percent), starts_local: form.starts_local, ends_local: form.ends_local, is_active: form.is_active });
    setMessage(result.ok ? copy.saved : result.error);
    if (result.ok) location.reload();
  };
  const edit = (offer: Offer) => {
    setId(offer.id);
    setForm({ trip_id: offer.trip_id, label_ar: offer.label_ar, label_en: offer.label_en ?? "", discount_percent: offer.discount_percent, starts_local: cairoInput(offer.starts_at), ends_local: cairoInput(offer.ends_at), is_active: offer.is_active });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const group = (offer: Offer) => !offer.is_active ? "inactive" : new Date(offer.starts_at).getTime() > new Date(now).getTime() ? "upcoming" : new Date(offer.ends_at).getTime() <= new Date(now).getTime() ? "expired" : "running";
  return <div className="grid gap-6">
    <form onSubmit={save} className="grid gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-2">
      <h2 className="font-semibold sm:col-span-2">{id ? copy.edit : copy.add}</h2>
      <label className="grid gap-1">{copy.trip}<select required value={form.trip_id} onChange={(event) => put("trip_id", event.target.value)} className="min-h-11 rounded border px-3"><option value="">{copy.chooseTrip}</option>{trips.map((trip) => <option key={trip.id} value={trip.id}>{trip.title_ar}</option>)}</select></label>
      <label className="grid gap-1">{copy.discount}<input required type="number" min="1" max="90" value={form.discount_percent} onChange={(event) => put("discount_percent", event.target.value)} className="min-h-11 rounded border px-3" /></label>
      {(["label_ar", "label_en"] as const).map((key) => <label key={key} className="grid gap-1">{copy[key]}<input required={key === "label_ar"} dir={key.endsWith("en") ? "ltr" : "rtl"} value={form[key]} onChange={(event) => put(key, event.target.value)} className="min-h-11 rounded border px-3" /></label>)}
      <label className="grid gap-1">{copy.startsAt}<input required type="datetime-local" value={form.starts_local} onChange={(event) => put("starts_local", event.target.value)} className="min-h-11 rounded border px-3" /></label>
      <label className="grid gap-1">{copy.endsAt}<input required type="datetime-local" value={form.ends_local} onChange={(event) => put("ends_local", event.target.value)} className="min-h-11 rounded border px-3" /></label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={form.is_active} onChange={(event) => put("is_active", event.target.checked)} />{copy.is_active}</label>
      <div className="flex gap-2"><button className="min-h-11 rounded bg-navy px-4 text-white">{copy.save}</button><button type="button" className="min-h-11 rounded border px-4" onClick={() => { setForm(blank()); setId(null); }}>{copy.cancel}</button></div>
      {message && <p role="status" className="sm:col-span-2">{message}</p>}
    </form>
    {["running", "upcoming", "expired", "inactive"].map((key) => <section key={key} className="grid gap-2"><h2 className="text-lg font-semibold">{copy[key]}</h2>{offers.filter((offer) => group(offer) === key).map((offer) => <article key={offer.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white p-4"><div><strong>{offer.label_ar}</strong><p>{trips.find((trip) => trip.id === offer.trip_id)?.title_ar} · {offer.discount_percent}%</p><p className="text-sm text-muted">{cairoDate(offer.starts_at)} – {cairoDate(offer.ends_at)}</p></div><button type="button" onClick={() => edit(offer)} className="min-h-11 rounded border px-4">{copy.edit}</button></article>)}</section>)}
  </div>;
}
