"use client";
import { useState, type FormEvent } from "react";
import { BilingualField, TranslationMissingBadge } from "@/components/admin/ui";
import { CoverImageInput } from "./CoverImageInput";
import { saveCatalogItem } from "@/lib/admin/catalog/actions";

type Item = { id?: string; [key: string]: string | number | boolean | null | undefined };
type Kind = "destinations" | "types" | "pickups";
const config: Record<Kind, string[]> = {
  destinations: ["slug", "name_ar", "name_en", "description_ar", "description_en", "best_time_ar", "best_time_en", "cover_image_url", "cover_image_alt_ar", "cover_image_alt_en", "seo_title_ar", "seo_title_en", "seo_description_ar", "seo_description_en", "sort_order"],
  types: ["slug", "name_ar", "name_en", "icon", "intro_ar", "intro_en", "seo_title_ar", "seo_title_en", "seo_description_ar", "seo_description_en", "sort_order"],
  pickups: ["name_ar", "name_en", "city_ar", "city_en", "address_note_ar", "address_note_en", "map_url", "sort_order"],
};
const bilingualPairs: Record<Kind, string[][]> = {
  destinations: [["name_ar", "name_en"], ["description_ar", "description_en"], ["best_time_ar", "best_time_en"], ["cover_image_alt_ar", "cover_image_alt_en"], ["seo_title_ar", "seo_title_en"], ["seo_description_ar", "seo_description_en"]],
  types: [["name_ar", "name_en"], ["intro_ar", "intro_en"], ["seo_title_ar", "seo_title_en"], ["seo_description_ar", "seo_description_en"]],
  pickups: [["name_ar", "name_en"], ["city_ar", "city_en"], ["address_note_ar", "address_note_en"]],
};
const empty = (kind: Kind): Item => ({
  ...Object.fromEntries(config[kind].map((key) => [key, key === "sort_order" ? 0 : key === "icon" ? "sun" : ""])),
  is_active: true,
  ...(kind === "destinations" ? { is_coastal: false } : {}),
});
const pairedKeys = (kind: Kind) => new Set(bilingualPairs[kind].flat());

export function CatalogManager({ kind, items, copy }: { kind: Kind; items: Item[]; copy: Record<string, string> }) {
  const [record, setRecord] = useState<Item>(() => empty(kind));
  const [message, setMessage] = useState("");
  const [id, setId] = useState<string | null>(null);
  const update = (key: string, value: Item[string]) => setRecord((old) => ({ ...old, [key]: value }));
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data: Item = { ...record, sort_order: Number(record.sort_order), is_active: Boolean(record.is_active) };
    if (kind === "destinations") data.is_coastal = Boolean(record.is_coastal);
    for (const key of Object.keys(data)) if (data[key] === "") data[key] = null;
    const result = await saveCatalogItem({ kind, id, data });
    setMessage(result.ok ? copy.saved : result.error);
    if (result.ok) location.reload();
  };
  const edit = (item: Item) => {
    setId(item.id ?? null);
    const next = { ...empty(kind), ...item };
    for (const key of ["id", "created_at", "updated_at", "is_demo"]) delete next[key];
    setRecord(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const clear = () => { setRecord(empty(kind)); setId(null); setMessage(""); };
  const label = (key: string) => copy[key] ?? key;
  const paired = pairedKeys(kind);
  return <div className="grid gap-6">
    <form onSubmit={save} className="grid gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-2">
      <h2 className="font-semibold sm:col-span-2">{id ? copy.edit : copy.add}</h2>
      {config[kind].filter((key) => key !== "cover_image_url" && !paired.has(key)).map((key) => <label key={key} className="grid gap-1">
        {label(key)}{key === "icon" ? <select value={String(record[key] ?? "sun")} onChange={(event) => update(key, event.target.value)} className="min-h-11 rounded border px-3">{["sun", "sailboat", "bed", "landmark"].map((value) => <option key={value} value={value}>{label(value)}</option>)}</select> : <input type={key === "sort_order" ? "number" : "text"} value={String(record[key] ?? "")} dir={key === "slug" || key === "map_url" ? "ltr" : "rtl"} onChange={(event) => update(key, event.target.value)} className="min-h-11 rounded border px-3" />}
      </label>)}
      {bilingualPairs[kind].map(([ar, en]) => {
        return <div key={ar} className="sm:col-span-2"><BilingualField label={label(ar)} arabic={String(record[ar] ?? "")} english={String(record[en] ?? "")} onArabicChange={(value) => update(ar, value)} onEnglishChange={(value) => update(en, value)} missingLabel={copy.translationMissing} arabicLabel={copy.arabic} englishLabel={copy.english} /></div>;
      })}
      {kind === "destinations" && <div className="sm:col-span-2"><CoverImageInput url={String(record.cover_image_url ?? "")} onUrl={(value) => update("cover_image_url", value)} copy={copy} /></div>}
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={Boolean(record.is_active)} onChange={(event) => update("is_active", event.target.checked)} />{copy.is_active}</label>
      {kind === "destinations" && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={Boolean(record.is_coastal)} onChange={(event) => update("is_coastal", event.target.checked)} />{copy.is_coastal}</label>}
      <div className="flex gap-2 sm:col-span-2"><button className="min-h-11 rounded bg-navy px-4 text-white">{copy.save}</button><button type="button" onClick={clear} className="min-h-11 rounded border px-4">{copy.cancel}</button></div>
      {message && <p role="status" className="sm:col-span-2">{message}</p>}
    </form>
    <div className="grid gap-3">{items.map((item) => {
      const nameKey = kind === "pickups" ? "name_ar" : "name_ar";
      return <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white p-4">
        <div><strong>{String(item[nameKey] ?? "")}</strong>{bilingualPairs[kind].some(([, en]) => !String(item[en] ?? "").trim()) && <span className="ms-2"><TranslationMissingBadge label={copy.translationMissing} /></span>}<p className="text-sm text-slate-600">{item.slug ?? item.city_ar ?? item.icon}</p></div>
        <button type="button" onClick={() => edit(item)} className="min-h-11 rounded border px-4">{copy.edit}</button>
      </article>;
    })}</div>
  </div>;
}
