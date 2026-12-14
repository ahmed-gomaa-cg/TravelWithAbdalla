"use client";
import { useState } from "react";
import { BilingualField, ConfirmButton, FormFeedback, Toggle } from "@/components/admin/ui";
import { isValidAdminImageSource, prepareAdminImage } from "@/lib/admin/image-prepare";
import { deleteTripImage, saveImages, uploadTripImage } from "@/lib/admin/trips/actions";
import type { TripImageRecord } from "@/lib/admin/trips/types";

type Copy = Record<string, string>;
type PendingImage = {
  key: string;
  file: File;
  previewUrl: string;
  alt_ar: string;
  alt_en: string;
  is_illustrative: boolean;
  is_cover: boolean;
};

function move<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function TripImageEditor({ tripId, initialImages, copy }: { tripId: string; initialImages: TripImageRecord[]; copy: Copy }) {
  const [images, setImages] = useState(initialImages.map((image) => ({ ...image, alt_en: image.alt_en ?? "" })));
  const [pending, setPending] = useState<PendingImage[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  function addFiles(files: FileList | null) {
    if (!files) return;
    const selected = [...files];
    if (selected.some((file) => !isValidAdminImageSource(file))) {
      setError(true);
      setMessage(copy.uploadInvalid);
      return;
    }
    const hasCover = images.some((image) => image.is_cover) || pending.some((image) => image.is_cover);
    setPending((current) => [
      ...current,
      ...selected.map((file, index) => ({
        key: `${file.name}-${file.size}-${file.lastModified}-${crypto.randomUUID()}`,
        file,
        previewUrl: URL.createObjectURL(file),
        alt_ar: "",
        alt_en: "",
        is_illustrative: false,
        is_cover: !hasCover && index === 0,
      })),
    ]);
    setError(false);
    setMessage("");
  }

  function choosePendingCover(index: number) {
    setPending((current) => current.map((image, itemIndex) => ({ ...image, is_cover: itemIndex === index })));
    setImages((current) => current.map((image) => ({ ...image, is_cover: false })));
  }

  async function upload() {
    if (pending.some((image) => !image.alt_ar.trim())) {
      setError(true);
      setMessage(copy.uploadAltRequired);
      return;
    }
    setBusy(true);
    setError(false);
    setMessage(copy.uploadPreparing);
    try {
      for (const [index, image] of pending.entries()) {
        const prepared = await prepareAdminImage(image.file, { invalid: copy.uploadInvalid, failed: copy.uploadPrepareFailed });
        if (!prepared.ok) {
          setError(true);
          setMessage(prepared.error);
          return;
        }
        const formData = new FormData();
        formData.set("trip_id", tripId);
        formData.set("file", prepared.file);
        formData.set("alt_ar", image.alt_ar);
        formData.set("alt_en", image.alt_en);
        formData.set("is_illustrative", String(image.is_illustrative));
        formData.set("is_cover", String(image.is_cover));
        formData.set("sort_order", String(images.length + index));
        const result = await uploadTripImage(formData);
        if (!result.ok) {
          setError(true);
          setMessage(result.error);
          return;
        }
      }
      setError(false);
      setMessage(copy.uploadDone);
      window.location.reload();
    } catch {
      setError(true);
      setMessage(copy.error);
    } finally {
      setBusy(false);
    }
  }

  async function persistImages() {
    setBusy(true);
    const result = await saveImages({
      trip_id: tripId,
      items: images.map((image, index) => ({
        id: image.id,
        url: image.url,
        alt_ar: image.alt_ar,
        alt_en: image.alt_en.trim() || null,
        is_illustrative: image.is_illustrative,
        sort_order: index,
        is_cover: image.is_cover,
      })),
    });
    setBusy(false);
    setError(!result.ok);
    setMessage(result.ok ? copy.saved : result.error);
    if (result.ok) window.location.reload();
  }

  async function removeImage(id: string) {
    setBusy(true);
    const result = await deleteTripImage({ id, trip_id: tripId });
    setBusy(false);
    setError(!result.ok);
    setMessage(result.ok ? copy.saved : result.error);
    if (result.ok) window.location.reload();
  }

  return (
    <div className="grid min-w-0 max-w-full gap-5">
      <label
        className="flex min-h-24 cursor-pointer items-center justify-center rounded-md border border-dashed border-line bg-white p-4 text-center"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); addFiles(event.dataTransfer.files); }}
      >
        {copy.uploadChoose}
        <input className="sr-only" style={{ inlineSize: 1, minInlineSize: 1 }} type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => addFiles(event.target.files)} />
      </label>

      {pending.length > 0 && (
        <section className="grid min-w-0 gap-3">
          <h3 className="text-lg font-semibold">{copy.pendingImages}</h3>
          {pending.map((image, index) => (
            <article key={image.key} draggable onDragStart={(event) => event.dataTransfer.setData("text/plain", String(index))} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); setPending((current) => move(current, Number(event.dataTransfer.getData("text/plain")), index)); }} className="grid min-w-0 max-w-full gap-3 rounded-xl border border-line bg-white p-3 sm:grid-cols-[5rem_1fr]">
              <div role="img" aria-label={image.alt_ar || copy.imageAlt} className="size-20 rounded-md bg-cover bg-center" style={{ backgroundImage: `url(${image.previewUrl})` }} />
              <div className="grid min-w-0 gap-3">
                <BilingualField label={copy.imageAlt} arabic={image.alt_ar} english={image.alt_en} arabicLabel={copy.arabic} englishLabel={copy.english} missingLabel={copy.missing} onArabicChange={(value) => setPending((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, alt_ar: value } : item))} onEnglishChange={(value) => setPending((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, alt_en: value } : item))} />
                <div className="flex flex-wrap gap-2">
                  <Toggle label={copy.illustrative} checked={image.is_illustrative} onChange={(event) => setPending((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, is_illustrative: event.target.checked } : item))} />
                  <Toggle label={copy.cover} checked={image.is_cover} onChange={() => choosePendingCover(index)} />
                  <button type="button" className="min-h-11 rounded-md border border-line px-3" disabled={index === 0} onClick={() => setPending((current) => move(current, index, index - 1))}>{copy.moveUp}</button>
                  <button type="button" className="min-h-11 rounded-md border border-line px-3" disabled={index === pending.length - 1} onClick={() => setPending((current) => move(current, index, index + 1))}>{copy.moveDown}</button>
                  <button type="button" className="min-h-11 rounded-md border border-line px-3" onClick={() => { URL.revokeObjectURL(image.previewUrl); setPending((current) => current.filter((_, itemIndex) => itemIndex !== index)); }}>{copy.remove}</button>
                </div>
              </div>
            </article>
          ))}
          <button type="button" disabled={busy} className="min-h-11 rounded-md bg-navy px-4" style={{ color: "#fff" }} onClick={upload}>{copy.upload}</button>
        </section>
      )}

      {images.length === 0 ? <p className="rounded-md border border-line bg-white p-4 text-muted">{copy.noImages}</p> : (
        <section className="grid min-w-0 gap-3">
          {images.map((image, index) => (
            <article key={image.id} draggable onDragStart={(event) => event.dataTransfer.setData("text/plain", String(index))} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); setImages((current) => move(current, Number(event.dataTransfer.getData("text/plain")), index)); }} className="grid min-w-0 max-w-full gap-3 rounded-xl border border-line bg-white p-3 sm:grid-cols-[5rem_1fr]">
              <div role="img" aria-label={image.alt_ar} className="size-20 rounded-md bg-cover bg-center" style={{ backgroundImage: `url(${image.url})` }} />
              <div className="grid min-w-0 gap-3">
                <BilingualField label={copy.imageAlt} arabic={image.alt_ar} english={image.alt_en} arabicLabel={copy.arabic} englishLabel={copy.english} missingLabel={copy.missing} onArabicChange={(value) => setImages((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, alt_ar: value } : item))} onEnglishChange={(value) => setImages((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, alt_en: value } : item))} />
                <div className="flex flex-wrap gap-2">
                  <Toggle label={copy.illustrative} checked={image.is_illustrative} onChange={(event) => setImages((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, is_illustrative: event.target.checked } : item))} />
                  <Toggle label={copy.cover} checked={image.is_cover} onChange={() => { setImages((current) => current.map((item, itemIndex) => ({ ...item, is_cover: itemIndex === index }))); setPending((current) => current.map((item) => ({ ...item, is_cover: false }))); }} />
                  <button type="button" className="min-h-11 rounded-md border border-line px-3" disabled={index === 0} onClick={() => setImages((current) => move(current, index, index - 1))}>{copy.moveUp}</button>
                  <button type="button" className="min-h-11 rounded-md border border-line px-3" disabled={index === images.length - 1} onClick={() => setImages((current) => move(current, index, index + 1))}>{copy.moveDown}</button>
                  <ConfirmButton type="button" disabled={busy} className="min-h-11 rounded-md border border-rose-300 px-3 text-rose-800" confirmLabel={copy.confirmDeleteImage} onClick={() => removeImage(image.id)}>{copy.deleteImage}</ConfirmButton>
                </div>
              </div>
            </article>
          ))}
          <button type="button" disabled={busy} className="min-h-11 rounded-md bg-navy px-4" style={{ color: "#fff" }} onClick={persistImages}>{copy.saveImages}</button>
        </section>
      )}
      <FormFeedback message={message} error={error} />
    </div>
  );
}
