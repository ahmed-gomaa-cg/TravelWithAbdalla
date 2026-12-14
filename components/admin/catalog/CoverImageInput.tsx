"use client";

import { useState } from "react";
import { prepareAdminImage } from "@/lib/admin/image-prepare";
import { uploadAdminImage } from "@/lib/admin/media-actions";

export function CoverImageInput({ url, onUrl, copy }: { url: string; onUrl: (value: string) => void; copy: Record<string, string> }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function upload(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setMessage(copy.uploadPreparing);
    try {
      const prepared = await prepareAdminImage(file, { invalid: copy.invalid, failed: copy.uploadPrepareFailed });
      if (!prepared.ok) {
        setMessage(prepared.error);
        return;
      }
      const data = new FormData();
      data.set("prefix", "destinations");
      data.set("file", prepared.file);
      const result = await uploadAdminImage(data);
      if (!result.ok) {
        setMessage(result.error);
        return;
      }
      onUrl(result.url);
      setMessage(copy.uploaded);
    } catch {
      setMessage(copy.uploadFailed);
    } finally {
      setBusy(false);
    }
  }

  return <div className="grid gap-2" aria-busy={busy}>
    <label className="grid gap-1">{copy.uploadCover}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} className="min-h-11 rounded border px-3 py-2" onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} /></label>
    <label className="grid gap-1">{copy.coverImageUrl}<input dir="ltr" value={url} onChange={(event) => onUrl(event.target.value)} className="min-h-11 rounded border px-3" /></label>
    {message && <p role="status">{message}</p>}
  </div>;
}
