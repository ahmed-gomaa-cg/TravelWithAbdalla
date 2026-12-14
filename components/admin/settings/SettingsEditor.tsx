"use client";
import { useState } from "react";
import { BilingualField, ConfirmButton, FormFeedback, NumberField, Select, StatusBadge, Text, Toggle } from "@/components/admin/ui";
import { resetSetting, saveSetting } from "@/lib/admin/settings/actions";
import { fromForm, toForm, validateSave, type FormValue } from "@/lib/admin/settings/model";
import type { SettingDefinition } from "@/lib/content/settings";

export type SettingItem = { definition: SettingDefinition; value: unknown; saved: boolean };
export type SettingGroupView = { group: string; name: string; hint: string; open: boolean; items: SettingItem[] };
export type MediaChoice = { id: string; label: string };
type Ui = Record<string, string>;

const buttonClass = "min-h-11 rounded px-4 py-2 disabled:opacity-50";

function fill(text: string, values: Record<string, string | number | undefined>) {
  return text.replace(/%(\w+)%/g, (_whole, name: string) => String(values[name] ?? ""));
}

function defaultText(definition: SettingDefinition, ui: Ui): string {
  const value = definition.defaultValue;
  switch (definition.type) {
    case "boolean":
      return value ? ui.on : ui.off;
    case "number":
      return String(value);
    case "localized_text": {
      const text = (value as { ar: string | null } | null)?.ar;
      return text ? text : ui.emptyValue;
    }
    case "media":
      return ui.noMedia;
    default:
      return typeof value === "string" && value ? value : ui.emptyValue;
  }
}

function SettingRow({ item, media, ui }: { item: SettingItem; media: MediaChoice[]; ui: Ui }) {
  const { definition } = item;
  const label = definition.label.ar;
  const [form, setForm] = useState<FormValue>(() => toForm(definition, item.value));
  const [saved, setSaved] = useState(item.saved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const check = validateSave(definition, fromForm(definition, form));
  const errorText = check.ok ? "" : fill(ui[`error_${check.error}`] ?? ui.error_generic, { min: definition.min, max: definition.max });

  async function save() {
    if (!check.ok || busy) return;
    setBusy(true);
    const result = await saveSetting({ key: definition.key, value: check.value });
    setBusy(false);
    setFailed(!result.ok);
    if (result.ok) {
      setSaved(result.data.saved);
      setForm(toForm(definition, result.data.value));
      setMessage(ui.saved);
    } else setMessage(result.error);
  }

  async function reset() {
    setBusy(true);
    const result = await resetSetting({ key: definition.key });
    setBusy(false);
    setFailed(!result.ok);
    if (result.ok) {
      setSaved(false);
      setForm(toForm(definition, result.data.value));
      setMessage(ui.resetDone);
    } else setMessage(result.error);
  }

  const text = typeof form === "string" ? form : "";
  const parts = typeof form === "object" ? form : { ar: "", en: "" };
  let control;
  switch (definition.type) {
    case "text": {
      const format = definition.format ?? "plain";
      const inputType = format === "email" ? "email" : format === "url" ? "url" : format === "phone" ? "tel" : "text";
      control = <Text label={label} type={inputType} dir={format === "plain" ? undefined : "ltr"} value={text} onChange={(event) => setForm(event.target.value)} />;
      break;
    }
    case "localized_text":
      control = <BilingualField label={label} arabic={parts.ar} english={parts.en} onArabicChange={(ar) => setForm({ ...parts, ar })} onEnglishChange={(en) => setForm({ ...parts, en })} missingLabel={ui.missing} arabicLabel={ui.ar} englishLabel={ui.en} />;
      break;
    case "number":
      control = <NumberField label={label} inputMode={definition.integer ? "numeric" : "decimal"} min={definition.min} max={definition.max} step={definition.integer ? 1 : "any"} value={text} onChange={(event) => setForm(event.target.value)} />;
      break;
    case "boolean":
      control = <Toggle label={label} checked={form === true} onChange={(event) => setForm(event.target.checked)} />;
      break;
    case "media":
      control = (
        <Select label={label} value={text} onChange={(event) => setForm(event.target.value)}>
          <option value="">{ui.noMedia}</option>
          {text && !media.some((option) => option.id === text) && <option value={text}>{text}</option>}
          {media.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </Select>
      );
      break;
  }

  const hasRange = definition.type === "number" && definition.min !== undefined && definition.max !== undefined;
  return (
    <article className="grid gap-3 rounded-md border border-line bg-white p-4" data-setting={definition.key}>
      {control}
      <p className="text-sm text-muted">{definition.help.ar}</p>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <StatusBadge label={saved ? ui.stateSaved : ui.stateDefault} tone={saved ? "success" : "neutral"} />
        <span>{definition.public ? ui.publicYes : ui.publicNo}</span>
        <span>{ui.defaultIs}: {defaultText(definition, ui)}</span>
        {hasRange && <span>{fill(ui.range, { min: definition.min, max: definition.max })}</span>}
      </div>
      <FormFeedback message={errorText} error />
      <FormFeedback message={message} error={failed} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${buttonClass} bg-teal text-white`} disabled={!check.ok || busy} onClick={save}>{busy ? ui.saving : ui.save}</button>
        {saved && <ConfirmButton type="button" className={`${buttonClass} border border-line`} disabled={busy} confirmLabel={ui.confirmReset} onClick={reset}>{ui.resetDefault}</ConfirmButton>}
      </div>
    </article>
  );
}

export function SettingsEditor({ groups, media, ui }: { groups: SettingGroupView[]; media: MediaChoice[]; ui: Ui }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const visible = groups
    .map((group) => ({ ...group, items: needle ? group.items.filter(({ definition }) => `${definition.label.ar} ${definition.help.ar} ${definition.key}`.toLowerCase().includes(needle)) : group.items }))
    .filter((group) => group.items.length > 0);
  return (
    <div className="grid gap-4">
      <Text label={ui.search} type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      {visible.length === 0 && <p className="rounded border border-dashed border-line bg-white p-4 text-muted">{ui.searchEmpty}</p>}
      {visible.map((group) => (
        <details key={group.group} open={needle ? true : group.open} className="rounded-md border border-line bg-offwhite" data-group={group.group}>
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 p-4 font-semibold text-navy">
            <span>{group.name}</span>
            <span className="text-sm font-normal text-muted">{group.items.length}</span>
          </summary>
          <div className="grid gap-3 p-4 pt-0">
            <p className="text-sm text-muted">{group.hint}</p>
            {group.items.map((item) => <SettingRow key={item.definition.key} item={item} media={media} ui={ui} />)}
          </div>
        </details>
      ))}
    </div>
  );
}
