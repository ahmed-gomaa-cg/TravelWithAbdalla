"use client";
import { useState } from "react";
import { isValidAdminImageSource, prepareAdminImage } from "@/lib/admin/image-prepare";
import { uploadAdminImage } from "@/lib/admin/media-actions";

export type ImageItem = { file: File; alt: string; alt_en?: string; cover: boolean; path?: string; url?: string; previewUrl: string };
export type UploadedImage = { path: string; url: string; alt_ar: string; alt_en: string; cover: boolean; order: number };
type Labels = { choose: string; upload: string; alt: string; altAr?: string; altEn?: string; cover: string; up: string; down: string; remove: string; invalid: string; preparing: string; prepareFailed: string; uploadFailed: string; uploaded: string };
type Props = { prefix: string; labels: Labels; onUploaded?: (result: UploadedImage) => void | Promise<void> };

export function ImageUploader({ prefix, labels, onUploaded }: Props) {
  const [items, setItems] = useState<ImageItem[]>([]);
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const add = (files: FileList | null) => {
    if (!files || uploading) return;
    const selected = [...files];
    if (selected.some((file) => !isValidAdminImageSource(file))) { setMessage(labels.invalid); return; }
    setItems((old) => [...old, ...selected.map((file, index) => ({ file, alt: "", alt_en: "", cover: old.length === 0 && index === 0, previewUrl: URL.createObjectURL(file) }))]);
    setMessage("");
  };
  function move(from: number, to: number) {
    if (uploading || !Number.isInteger(from) || from < 0 || from >= items.length || to < 0 || to >= items.length) return;
    const copy = [...items];
    const [item] = copy.splice(from, 1);
    copy.splice(to, 0, item);
    setItems(copy);
  }
  async function upload() {
    if (uploading) return;
    setUploading(true);
    setMessage(labels.preparing);
    try {
      for (const [order, item] of items.entries()) {
        let { path, url } = item;
        if (!path || !url) {
          const prepared = await prepareAdminImage(item.file, { invalid: labels.invalid, failed: labels.prepareFailed });
          if (!prepared.ok) { setMessage(prepared.error); return; }
          const data = new FormData();
          data.set("prefix", prefix);
          data.set("file", prepared.file);
          const result = await uploadAdminImage(data);
          if (!result.ok) { setMessage(result.error); return; }
          path = result.path;
          url = result.url;
          setItems((current) => current.map((entry) => entry === item ? { ...entry, path, url } : entry));
        }
        // Re-publish metadata on subsequent clicks without uploading the same file again.
        await onUploaded?.({ path, url, alt_ar: item.alt, alt_en: item.alt_en ?? "", cover: item.cover, order });
      }
      setMessage(labels.uploaded);
    } catch {
      setMessage(labels.uploadFailed);
    } finally {
      setUploading(false);
    }
  }
  return <section className="grid min-w-0 gap-3" aria-busy={uploading} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); add(event.dataTransfer.files); }}>
    <fieldset disabled={uploading} className="grid min-w-0 gap-3">
      <label className="flex min-h-20 cursor-pointer items-center justify-center rounded-md border border-dashed border-line p-4">{labels.choose}<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple onChange={(event) => { add(event.target.files); event.target.value = ""; }} /></label>
      {items.map((item, index) => <div key={`${item.previewUrl}`} draggable={!uploading} onDragStart={(event) => event.dataTransfer.setData("text/plain", String(index))} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); const from = event.dataTransfer.getData("text/plain"); if (from !== "") move(Number(from), index); }} onDragOver={(event) => event.preventDefault()} className="flex min-w-0 flex-wrap items-center gap-2 rounded border p-2">
        <div role="img" aria-label={item.alt || labels.alt} className="size-16 shrink-0 rounded bg-cover bg-center" style={{ backgroundImage: `url(${item.previewUrl})` }} />
        <span className="max-w-40 truncate">{item.file.name}</span>
        <input className="min-h-11 min-w-32 flex-1 rounded border px-3" lang="ar" dir="rtl" aria-label={labels.altAr ?? `${labels.alt} (AR)`} value={item.alt} onChange={(event) => setItems((old) => old.map((value, i) => i === index ? { ...value, alt: event.target.value } : value))} />
        <input className="min-h-11 min-w-32 flex-1 rounded border px-3" lang="en" dir="ltr" aria-label={labels.altEn ?? `${labels.alt} (EN)`} value={item.alt_en ?? ""} onChange={(event) => setItems((old) => old.map((value, i) => i === index ? { ...value, alt_en: event.target.value } : value))} />
        <button type="button" className="min-h-11 px-2" aria-label={labels.cover} aria-pressed={item.cover} onClick={() => setItems((old) => old.map((value, i) => ({ ...value, cover: i === index })))}>{item.cover ? "●" : "○"} {labels.cover}</button>
        <button type="button" className="min-h-11 px-2" disabled={!index} aria-label={labels.up} onClick={() => move(index, index - 1)}>{labels.up}</button>
        <button type="button" className="min-h-11 px-2" disabled={index === items.length - 1} aria-label={labels.down} onClick={() => move(index, index + 1)}>{labels.down}</button>
        <button type="button" className="min-h-11 px-2" aria-label={labels.remove} onClick={() => { URL.revokeObjectURL(item.previewUrl); setItems((old) => { const remaining = old.filter((_, i) => i !== index); return item.cover ? remaining.map((value, i) => ({ ...value, cover: i === 0 })) : remaining; }); }}>{labels.remove}</button>
      </div>)}
      <button type="button" className="min-h-11 justify-self-start rounded-md bg-navy px-4 py-2 text-white" disabled={!items.length} onClick={upload}>{labels.upload}</button>
    </fieldset>
    {message && <p role="status">{message}</p>}
  </section>;
}
