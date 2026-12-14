"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  BilingualField,
  ConfirmButton,
  FormFeedback,
  ListEditor,
  Money,
  NumberField,
  Select,
  Text,
  TimeField,
  Toggle,
} from "@/components/admin/ui";
import {
  deleteTrip,
  duplicateTrip,
  saveExtras,
  saveItinerary,
  savePickups,
  saveTrip,
  setTripActive,
} from "@/lib/admin/trips/actions";
import { slugifyEnglish } from "@/lib/admin/trips/model";
import type { TripEditorData, TripPayload } from "@/lib/admin/trips/types";
import { TripImageEditor } from "./TripImageEditor";

type Copy = Record<string, string>;
type Result<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };
type ItineraryDraft = { id?: string; day_number: number; start_time: string; title_ar: string; title_en: string; description_ar: string; description_en: string };
type PickupDraft = { id?: string; pickup_point_id: string; departure_time: string; extra_price: number };
type ExtraDraft = { id?: string; name_ar: string; name_en: string; price: number; per_person: boolean; is_active: boolean };

const nullableKeys = [
  "title_en", "summary_ar", "summary_en", "description_ar", "description_en", "duration_label_ar", "duration_label_en",
  "cancellation_note_ar", "cancellation_note_en", "seo_title_ar", "seo_title_en", "seo_description_ar", "seo_description_en",
] as const;

function move<T>(items: T[], index: number, offset: number): T[] {
  const next = [...items];
  const target = index + offset;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function initialTrip(data: TripEditorData): TripPayload {
  const trip = data.trip;
  return {
    id: trip?.id,
    slug: trip?.slug ?? "",
    type_id: trip?.type_id ?? data.types[0]?.id ?? "",
    destination_id: trip?.destination_id ?? data.destinations[0]?.id ?? "",
    title_ar: trip?.title_ar ?? "",
    title_en: trip?.title_en ?? "",
    summary_ar: trip?.summary_ar ?? "",
    summary_en: trip?.summary_en ?? "",
    description_ar: trip?.description_ar ?? "",
    description_en: trip?.description_en ?? "",
    duration_days: trip?.duration_days ?? 1,
    duration_label_ar: trip?.duration_label_ar ?? "",
    duration_label_en: trip?.duration_label_en ?? "",
    price_adult: Number(trip?.price_adult ?? 0),
    price_child: Number(trip?.price_child ?? 0),
    child_free_under_age: trip?.child_free_under_age ?? 3,
    deposit_percent: trip?.deposit_percent ?? null,
    includes_ar: [...(trip?.includes_ar ?? [])],
    includes_en: [...(trip?.includes_en ?? [])],
    excludes_ar: [...(trip?.excludes_ar ?? [])],
    excludes_en: [...(trip?.excludes_en ?? [])],
    what_to_bring_ar: [...(trip?.what_to_bring_ar ?? [])],
    what_to_bring_en: [...(trip?.what_to_bring_en ?? [])],
    cancellation_note_ar: trip?.cancellation_note_ar ?? "",
    cancellation_note_en: trip?.cancellation_note_en ?? "",
    seo_title_ar: trip?.seo_title_ar ?? "",
    seo_title_en: trip?.seo_title_en ?? "",
    seo_description_ar: trip?.seo_description_ar ?? "",
    seo_description_en: trip?.seo_description_en ?? "",
    is_featured: trip?.is_featured ?? false,
    is_active: trip?.is_active ?? false,
  };
}

function normalizeTrip(draft: TripPayload): TripPayload {
  const normalized = { ...draft };
  for (const key of nullableKeys) normalized[key] = String(normalized[key] ?? "").trim() || null;
  for (const key of ["includes_ar", "includes_en", "excludes_ar", "excludes_en", "what_to_bring_ar", "what_to_bring_en"] as const) {
    normalized[key] = normalized[key].map((item) => item.trim()).filter(Boolean);
  }
  return normalized;
}

export function TripEditor({ data, copy, demo }: { data: TripEditorData; copy: Copy; demo: boolean }) {
  const router = useRouter();
  const [form, setForm] = useState(() => initialTrip(data));
  const [itinerary, setItinerary] = useState<ItineraryDraft[]>(data.itinerary.map((item) => ({
    id: item.id,
    day_number: item.day_number,
    start_time: item.start_time?.slice(0, 5) ?? "",
    title_ar: item.title_ar,
    title_en: item.title_en ?? "",
    description_ar: item.description_ar ?? "",
    description_en: item.description_en ?? "",
  })));
  const [pickups, setPickups] = useState<PickupDraft[]>(data.pickups.map((item) => ({
    id: item.id,
    pickup_point_id: item.pickup_point_id,
    departure_time: item.departure_time?.slice(0, 5) ?? "",
    extra_price: Number(item.extra_price),
  })));
  const [extras, setExtras] = useState<ExtraDraft[]>(data.extras.map((item) => ({
    id: item.id,
    name_ar: item.name_ar,
    name_en: item.name_en ?? "",
    price: Number(item.price),
    per_person: item.per_person,
    is_active: item.is_active,
  })));
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const tripId = data.trip?.id;

  function field<K extends keyof TripPayload>(key: K, value: TripPayload[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function englishTitle(value: string) {
    setForm((current) => {
      const previousSuggestion = slugifyEnglish(String(current.title_en ?? ""));
      const shouldSuggest = !current.slug || current.slug === previousSuggestion;
      return { ...current, title_en: value, slug: shouldSuggest ? slugifyEnglish(value) : current.slug };
    });
  }

  async function show<T>(promise: Promise<Result<T>>, reload = false): Promise<Result<T>> {
    setBusy(true);
    const result = await promise;
    setBusy(false);
    setError(!result.ok);
    setMessage(result.ok ? copy.saved : result.error);
    if (result.ok && reload) window.location.reload();
    return result;
  }

  async function submitBasic(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await show(saveTrip(normalizeTrip(form)));
    if (result.ok && !tripId) router.push(`/admin/trips/${result.data.id}`);
  }

  async function submitItinerary() {
    if (!tripId) return;
    await show(saveItinerary({
      trip_id: tripId,
      items: itinerary.map((item) => ({
        ...item,
        start_time: item.start_time || null,
        title_en: item.title_en.trim() || null,
        description_ar: item.description_ar.trim() || null,
        description_en: item.description_en.trim() || null,
      })),
    }), true);
  }

  async function submitPickups() {
    if (!tripId) return;
    await show(savePickups({
      trip_id: tripId,
      items: pickups.map((item) => ({ ...item, departure_time: item.departure_time || null })),
    }), true);
  }

  async function submitExtras() {
    if (!tripId) return;
    await show(saveExtras({
      trip_id: tripId,
      items: extras.map((item) => ({ ...item, name_en: item.name_en.trim() || null })),
    }), true);
  }

  async function duplicate() {
    if (!tripId) return;
    const result = await show(duplicateTrip({ id: tripId }));
    if (result.ok) router.push(`/admin/trips/${result.data.id}`);
  }

  async function toggleActive() {
    if (!tripId) return;
    const result = await show(setTripActive({ id: tripId, is_active: !data.trip?.is_active }));
    if (result.ok) window.location.reload();
  }

  async function removeTrip() {
    if (!tripId) return;
    const result = await show(deleteTrip({ id: tripId }));
    if (result.ok) router.push("/admin/trips");
  }

  return (
    <div className="grid gap-5">
      {demo && <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-950">{copy.demoNotice}</p>}
      <nav className="flex flex-wrap gap-2">
        <Link className="inline-flex min-h-11 items-center rounded-md border border-line px-3" href="/admin/trips">{copy.back}</Link>
        {tripId && <Link className="inline-flex min-h-11 items-center rounded-md border border-line px-3" href={`/trips/${form.slug}`} target="_blank" rel="noreferrer">{copy.publicPreview}</Link>}
        {tripId && <Link className="inline-flex min-h-11 items-center rounded-md border border-line px-3" href={`/admin/departures?trip=${tripId}`}>{copy.manageDepartures}</Link>}
        {tripId && <button type="button" disabled={busy} className="min-h-11 rounded-md border border-line px-3" onClick={duplicate}>{copy.duplicate}</button>}
        {tripId && <ConfirmButton type="button" disabled={busy} className="min-h-11 rounded-md border border-line px-3" confirmLabel={copy.deactivate} onClick={toggleActive}>{data.trip?.is_active ? copy.deactivate : copy.activate}</ConfirmButton>}
        {tripId && <ConfirmButton type="button" disabled={busy} className="min-h-11 rounded-md border border-rose-300 px-3 text-rose-800" confirmLabel={copy.confirmDeleteTrip} onClick={removeTrip}>{copy.deleteTrip}</ConfirmButton>}
      </nav>
      <FormFeedback message={message} error={error} />

      <form onSubmit={submitBasic} className="grid gap-4">
        <details open className="rounded-xl border border-line bg-white p-4">
          <summary className="min-h-11 font-semibold">{copy.basicSection}</summary>
          <div className="grid gap-4 pt-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <BilingualField label={copy.title} arabic={form.title_ar} english={String(form.title_en ?? "")} arabicLabel={copy.arabic} englishLabel={copy.english} missingLabel={copy.missing} onArabicChange={(value) => field("title_ar", value)} onEnglishChange={englishTitle} />
            </div>
            <div>
              <Text label={copy.slug} value={form.slug} dir="ltr" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" onChange={(event) => field("slug", event.target.value.toLowerCase())} />
              <small className="text-muted">{copy.slugHint}</small>
            </div>
            <Select label={copy.type} value={form.type_id} required onChange={(event) => field("type_id", event.target.value)}>
              <option value="">{copy.choose}</option>
              {data.types.map((type) => <option key={type.id} value={type.id}>{type.name_ar}</option>)}
            </Select>
            <Select label={copy.destination} value={form.destination_id} required onChange={(event) => field("destination_id", event.target.value)}>
              <option value="">{copy.choose}</option>
              {data.destinations.map((destination) => <option key={destination.id} value={destination.id}>{destination.name_ar}</option>)}
            </Select>
            <NumberField label={copy.durationDays} min="1" required value={form.duration_days} onChange={(event) => field("duration_days", Number(event.target.value))} />
            <Money label={copy.adultPrice} required value={form.price_adult} onChange={(event) => field("price_adult", Number(event.target.value))} />
            <Money label={copy.childPrice} required value={form.price_child} onChange={(event) => field("price_child", Number(event.target.value))} />
            <NumberField label={copy.freeUnderAge} min="0" max="17" required value={form.child_free_under_age} onChange={(event) => field("child_free_under_age", Number(event.target.value))} />
            <div>
              <NumberField label={copy.depositOverride} min="0" max="100" step="0.01" value={form.deposit_percent ?? ""} onChange={(event) => field("deposit_percent", event.target.value === "" ? null : Number(event.target.value))} />
              <small className="text-muted">{copy.depositHint}</small>
            </div>
            <div className="grid content-start gap-2">
              <Toggle label={copy.featured} checked={form.is_featured} onChange={(event) => field("is_featured", event.target.checked)} />
              <Toggle label={copy.active} checked={form.is_active} onChange={(event) => field("is_active", event.target.checked)} />
            </div>
          </div>
        </details>

        <details open className="rounded-xl border border-line bg-white p-4">
          <summary className="min-h-11 font-semibold">{copy.contentSection}</summary>
          <div className="grid gap-4 pt-4">
            <BilingualField label={copy.summary} arabic={String(form.summary_ar ?? "")} english={String(form.summary_en ?? "")} arabicLabel={copy.arabic} englishLabel={copy.english} missingLabel={copy.missing} onArabicChange={(value) => field("summary_ar", value)} onEnglishChange={(value) => field("summary_en", value)} />
            <BilingualField label={copy.description} arabic={String(form.description_ar ?? "")} english={String(form.description_en ?? "")} arabicLabel={copy.arabic} englishLabel={copy.english} missingLabel={copy.missing} onArabicChange={(value) => field("description_ar", value)} onEnglishChange={(value) => field("description_en", value)} />
            <BilingualField label={copy.durationLabel} arabic={String(form.duration_label_ar ?? "")} english={String(form.duration_label_en ?? "")} arabicLabel={copy.arabic} englishLabel={copy.english} missingLabel={copy.missing} onArabicChange={(value) => field("duration_label_ar", value)} onEnglishChange={(value) => field("duration_label_en", value)} />
            <BilingualField label={copy.cancellationNote} arabic={String(form.cancellation_note_ar ?? "")} english={String(form.cancellation_note_en ?? "")} arabicLabel={copy.arabic} englishLabel={copy.english} missingLabel={copy.missing} onArabicChange={(value) => field("cancellation_note_ar", value)} onEnglishChange={(value) => field("cancellation_note_en", value)} />
          </div>
        </details>

        <details open className="rounded-xl border border-line bg-white p-4">
          <summary className="min-h-11 font-semibold">{copy.listsSection}</summary>
          <div className="grid gap-5 pt-4 lg:grid-cols-2">
            <ListEditor label={copy.includesArabic} values={form.includes_ar} onChange={(value) => field("includes_ar", value)} addLabel={copy.addItem} removeLabel={copy.removeItem} upLabel={copy.moveUp} downLabel={copy.moveDown} />
            <ListEditor label={copy.includesEnglish} values={form.includes_en} onChange={(value) => field("includes_en", value)} addLabel={copy.addItem} removeLabel={copy.removeItem} upLabel={copy.moveUp} downLabel={copy.moveDown} />
            <ListEditor label={copy.excludesArabic} values={form.excludes_ar} onChange={(value) => field("excludes_ar", value)} addLabel={copy.addItem} removeLabel={copy.removeItem} upLabel={copy.moveUp} downLabel={copy.moveDown} />
            <ListEditor label={copy.excludesEnglish} values={form.excludes_en} onChange={(value) => field("excludes_en", value)} addLabel={copy.addItem} removeLabel={copy.removeItem} upLabel={copy.moveUp} downLabel={copy.moveDown} />
            <ListEditor label={copy.bringArabic} values={form.what_to_bring_ar} onChange={(value) => field("what_to_bring_ar", value)} addLabel={copy.addItem} removeLabel={copy.removeItem} upLabel={copy.moveUp} downLabel={copy.moveDown} />
            <ListEditor label={copy.bringEnglish} values={form.what_to_bring_en} onChange={(value) => field("what_to_bring_en", value)} addLabel={copy.addItem} removeLabel={copy.removeItem} upLabel={copy.moveUp} downLabel={copy.moveDown} />
          </div>
        </details>

        <details className="rounded-xl border border-line bg-white p-4">
          <summary className="min-h-11 font-semibold">{copy.seoSection}</summary>
          <div className="grid gap-4 pt-4">
            <BilingualField label={copy.seoTitle} arabic={String(form.seo_title_ar ?? "")} english={String(form.seo_title_en ?? "")} arabicLabel={copy.arabic} englishLabel={copy.english} missingLabel={copy.missing} onArabicChange={(value) => field("seo_title_ar", value)} onEnglishChange={(value) => field("seo_title_en", value)} />
            <BilingualField label={copy.seoDescription} arabic={String(form.seo_description_ar ?? "")} english={String(form.seo_description_en ?? "")} arabicLabel={copy.arabic} englishLabel={copy.english} missingLabel={copy.missing} onArabicChange={(value) => field("seo_description_ar", value)} onEnglishChange={(value) => field("seo_description_en", value)} />
          </div>
        </details>
        <button type="submit" disabled={busy || !data.types.length || !data.destinations.length} className="min-h-12 rounded-md bg-navy px-5" style={{ color: "#fff" }}>{copy.saveBasic}</button>
      </form>

      {!tripId ? <p className="rounded-md border border-line bg-white p-4 text-muted">{copy.saveBeforeRelations}</p> : (
        <div className="grid gap-5">
          <details open className="rounded-xl border border-line bg-white p-4">
            <summary className="min-h-11 font-semibold">{copy.imagesSection}</summary>
            <div className="pt-4"><TripImageEditor tripId={tripId} initialImages={data.images} copy={copy} /></div>
          </details>

          <details open className="rounded-xl border border-line bg-white p-4">
            <summary className="min-h-11 font-semibold">{copy.itinerarySection}</summary>
            <div className="grid gap-4 pt-4">
              {itinerary.map((item, index) => (
                <article key={item.id ?? index} className="grid gap-3 rounded-lg border border-line p-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <NumberField label={copy.dayNumber} min="1" value={item.day_number} onChange={(event) => setItinerary((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, day_number: Number(event.target.value) } : row))} />
                    <TimeField label={copy.startTime} value={item.start_time} onChange={(event) => setItinerary((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, start_time: event.target.value } : row))} />
                  </div>
                  <BilingualField label={copy.itemTitle} arabic={item.title_ar} english={item.title_en} arabicLabel={copy.arabic} englishLabel={copy.english} missingLabel={copy.missing} onArabicChange={(value) => setItinerary((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, title_ar: value } : row))} onEnglishChange={(value) => setItinerary((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, title_en: value } : row))} />
                  <BilingualField label={copy.itemDescription} arabic={item.description_ar} english={item.description_en} arabicLabel={copy.arabic} englishLabel={copy.english} missingLabel={copy.missing} onArabicChange={(value) => setItinerary((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, description_ar: value } : row))} onEnglishChange={(value) => setItinerary((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, description_en: value } : row))} />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="min-h-11 rounded-md border border-line px-3" disabled={index === 0} onClick={() => setItinerary((current) => move(current, index, -1))}>{copy.moveUp}</button>
                    <button type="button" className="min-h-11 rounded-md border border-line px-3" disabled={index === itinerary.length - 1} onClick={() => setItinerary((current) => move(current, index, 1))}>{copy.moveDown}</button>
                    <button type="button" className="min-h-11 rounded-md border border-line px-3" onClick={() => setItinerary((current) => current.filter((_, rowIndex) => rowIndex !== index))}>{copy.remove}</button>
                  </div>
                </article>
              ))}
              <button type="button" className="min-h-11 rounded-md border border-line px-4" onClick={() => setItinerary((current) => [...current, { day_number: 1, start_time: "", title_ar: "", title_en: "", description_ar: "", description_en: "" }])}>{copy.addItinerary}</button>
              <button type="button" disabled={busy} className="min-h-11 rounded-md bg-navy px-4" style={{ color: "#fff" }} onClick={submitItinerary}>{copy.saveSection}</button>
            </div>
          </details>

          <details open className="rounded-xl border border-line bg-white p-4">
            <summary className="min-h-11 font-semibold">{copy.pickupsSection}</summary>
            <div className="grid gap-4 pt-4">
              {pickups.map((item, index) => (
                <article key={item.id ?? index} className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-3">
                  <Select label={copy.pickupPoint} value={item.pickup_point_id} onChange={(event) => setPickups((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, pickup_point_id: event.target.value } : row))}>
                    <option value="">{copy.choose}</option>
                    {data.pickupPoints.map((point) => <option key={point.id} value={point.id}>{point.city_ar}{copy.separator}{point.name_ar}</option>)}
                  </Select>
                  <TimeField label={copy.departureTime} value={item.departure_time} onChange={(event) => setPickups((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, departure_time: event.target.value } : row))} />
                  <Money label={copy.extraPrice} value={item.extra_price} onChange={(event) => setPickups((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, extra_price: Number(event.target.value) } : row))} />
                  <div className="flex flex-wrap gap-2 sm:col-span-3">
                    <button type="button" className="min-h-11 rounded-md border border-line px-3" disabled={index === 0} onClick={() => setPickups((current) => move(current, index, -1))}>{copy.moveUp}</button>
                    <button type="button" className="min-h-11 rounded-md border border-line px-3" disabled={index === pickups.length - 1} onClick={() => setPickups((current) => move(current, index, 1))}>{copy.moveDown}</button>
                    <button type="button" className="min-h-11 rounded-md border border-line px-3" onClick={() => setPickups((current) => current.filter((_, rowIndex) => rowIndex !== index))}>{copy.remove}</button>
                  </div>
                </article>
              ))}
              <button type="button" disabled={!data.pickupPoints.length} className="min-h-11 rounded-md border border-line px-4" onClick={() => setPickups((current) => [...current, { pickup_point_id: data.pickupPoints[0]?.id ?? "", departure_time: "", extra_price: 0 }])}>{copy.addPickup}</button>
              {!data.pickupPoints.length && <p className="text-muted">{copy.noPickupPoints}</p>}
              <button type="button" disabled={busy} className="min-h-11 rounded-md bg-navy px-4" style={{ color: "#fff" }} onClick={submitPickups}>{copy.saveSection}</button>
            </div>
          </details>

          <details open className="rounded-xl border border-line bg-white p-4">
            <summary className="min-h-11 font-semibold">{copy.extrasSection}</summary>
            <div className="grid gap-4 pt-4">
              {extras.map((item, index) => (
                <article key={item.id ?? index} className="grid gap-3 rounded-lg border border-line p-3">
                  <BilingualField label={copy.extraName} arabic={item.name_ar} english={item.name_en} arabicLabel={copy.arabic} englishLabel={copy.english} missingLabel={copy.missing} onArabicChange={(value) => setExtras((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, name_ar: value } : row))} onEnglishChange={(value) => setExtras((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, name_en: value } : row))} />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Money label={copy.extraPriceLabel} value={item.price} onChange={(event) => setExtras((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, price: Number(event.target.value) } : row))} />
                    <Toggle label={copy.perPerson} checked={item.per_person} onChange={(event) => setExtras((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, per_person: event.target.checked } : row))} />
                    <Toggle label={copy.extraActive} checked={item.is_active} onChange={(event) => setExtras((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, is_active: event.target.checked } : row))} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="min-h-11 rounded-md border border-line px-3" disabled={index === 0} onClick={() => setExtras((current) => move(current, index, -1))}>{copy.moveUp}</button>
                    <button type="button" className="min-h-11 rounded-md border border-line px-3" disabled={index === extras.length - 1} onClick={() => setExtras((current) => move(current, index, 1))}>{copy.moveDown}</button>
                    <button type="button" className="min-h-11 rounded-md border border-line px-3" onClick={() => setExtras((current) => current.filter((_, rowIndex) => rowIndex !== index))}>{copy.remove}</button>
                  </div>
                </article>
              ))}
              <button type="button" className="min-h-11 rounded-md border border-line px-4" onClick={() => setExtras((current) => [...current, { name_ar: "", name_en: "", price: 0, per_person: true, is_active: true }])}>{copy.addExtra}</button>
              <button type="button" disabled={busy} className="min-h-11 rounded-md bg-navy px-4" style={{ color: "#fff" }} onClick={submitExtras}>{copy.saveSection}</button>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
