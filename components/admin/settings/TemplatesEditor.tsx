"use client";
import { useRef, useState } from "react";
import { FormFeedback, StatusBadge, Toggle, TranslationMissingBadge } from "@/components/admin/ui";
import { saveTemplate } from "@/lib/admin/settings/actions";
import { checkTemplateBody, insertPlaceholder, normalizeTemplateSave, placeholdersFor, previewTemplate, type TemplateIssue } from "@/lib/admin/settings/templates-model";

export type TemplateItem = { key: string; channel: "whatsapp" | "email"; label: string; bodyAr: string; bodyEn: string; active: boolean; editable: boolean };
type Dict = Record<string, string>;
type Tab = "ar" | "en";

const areaClass = "min-h-40 w-full rounded-md border border-line bg-white px-3 py-2 font-normal outline-none focus-visible:ring-2 focus-visible:ring-teal";
const tabClass = "min-h-11 rounded px-4 aria-selected:bg-navy aria-selected:text-white border border-line";

function issueText(issue: TemplateIssue, ui: Dict): string {
  switch (issue.kind) {
    case "required":
      return ui.required;
    case "tooLong":
      return ui.tooLong;
    case "unbalanced":
      return ui.unbalanced;
    case "unknown":
      return ui.unknown.replace("%names%", issue.names.map((name) => `{${name}}`).join(" "));
  }
}

function TemplateCard({ item, ui, names, samples }: { item: TemplateItem; ui: Dict; names: Dict; samples: Record<Tab, Dict> }) {
  const [bodies, setBodies] = useState<Record<Tab, string>>({ ar: item.bodyAr, en: item.bodyEn });
  const [active, setActive] = useState(item.active);
  const [tab, setTab] = useState<Tab>("ar");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  const issues: Record<Tab, TemplateIssue[]> = {
    ar: checkTemplateBody(item.key, bodies.ar, true),
    en: checkTemplateBody(item.key, bodies.en, false),
  };
  const invalid = issues.ar.length + issues.en.length > 0;
  const body = bodies[tab];
  const preview = previewTemplate(item.key, body, samples[tab]);
  const tabNames: Record<Tab, string> = { ar: ui.tabAr, en: ui.tabEn };

  function insert(name: string) {
    const element = area.current;
    const start = element?.selectionStart ?? body.length;
    const end = element?.selectionEnd ?? body.length;
    const next = insertPlaceholder(body, name, start, end);
    setBodies({ ...bodies, [tab]: next.body });
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(next.caret, next.caret);
    });
  }

  async function save() {
    if (invalid || busy) return;
    setBusy(true);
    const result = await saveTemplate(normalizeTemplateSave(item.key, bodies.ar, bodies.en, active));
    setBusy(false);
    setFailed(!result.ok);
    setMessage(result.ok ? ui.saved : result.error);
  }

  return (
    <article className="grid gap-4 rounded-md border border-line bg-white p-4" data-template={item.key}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="heading" aria-level={2} className="font-semibold text-navy">{item.label}</p>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={item.channel === "email" ? ui.channelEmail : ui.channelWhatsapp} tone={item.channel === "email" ? "warning" : "success"} />
          {!bodies.en.trim() && <TranslationMissingBadge label={ui.missing} />}
        </div>
      </div>
      <p className="text-sm text-muted" dir="ltr">{item.key}</p>
      {!item.editable && <p role="note" className="rounded bg-amber-100 p-3 text-amber-950">{ui.unsupported}</p>}
      <div role="tablist" className="flex gap-2">
        {(["ar", "en"] as const).map((value) => (
          <button key={value} type="button" role="tab" aria-selected={tab === value} lang={value} className={tabClass} onClick={() => setTab(value)}>{tabNames[value]}</button>
        ))}
      </div>
      <div role="tabpanel" className="grid gap-2">
        <textarea
          ref={area}
          className={areaClass}
          rows={7}
          value={body}
          readOnly={!item.editable}
          dir={tab === "ar" ? "rtl" : "ltr"}
          lang={tab}
          aria-label={tab === "ar" ? ui.bodyAr : ui.bodyEn}
          onChange={(event) => setBodies({ ...bodies, [tab]: event.target.value })}
        />
        {tab === "en" && <p className="text-sm text-muted">{ui.englishFallback}</p>}
      </div>
      {item.editable && (
        <section aria-label={ui.chips} className="grid gap-2">
          <p className="text-sm text-muted">{ui.insertHint}</p>
          <div className="flex flex-wrap gap-2">
            {placeholdersFor(item.key).map((name) => (
              <button key={name} type="button" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-offwhite px-3" title={names[name] ?? name} onClick={() => insert(name)}>
                <span>{names[name] ?? name}</span>
                <bdi dir="ltr" className="text-xs text-muted">{`{${name}}`}</bdi>
              </button>
            ))}
          </div>
        </section>
      )}
      <div role="status" className="grid gap-1 text-sm">
        {invalid
          ? (["ar", "en"] as const).flatMap((value) => issues[value].map((issue, index) => <p key={`${value}-${index}`} role="alert" className="text-rose-800">{tabNames[value]}: {issueText(issue, ui)}</p>))
          : <p className="text-teal-900">{ui.valid}</p>}
      </div>
      <section className="grid gap-2" aria-label={ui.preview}>
        <p role="heading" aria-level={3} className="font-medium">{ui.preview}</p>
        <div className="whitespace-pre-wrap rounded bg-offwhite p-3" dir={tab === "ar" ? "rtl" : "ltr"} lang={tab} data-preview>
          {preview ?? (body.trim() ? ui.previewUnavailable : "")}
        </div>
        <p className="text-sm text-muted">{ui.previewNote}</p>
      </section>
      {item.editable && (
        <>
          <Toggle label={ui.active} checked={active} onChange={(event) => setActive(event.target.checked)} />
          <FormFeedback message={message} error={failed} />
          <div>
            <button type="button" className="min-h-11 rounded bg-teal px-4 py-2 text-white disabled:opacity-50" disabled={invalid || busy} onClick={save}>{ui.save}</button>
          </div>
        </>
      )}
    </article>
  );
}

export function TemplatesEditor({ items, ui, names, samplesAr, samplesEn }: { items: TemplateItem[]; ui: Dict; names: Dict; samplesAr: Dict; samplesEn: Dict }) {
  return (
    <div className="grid gap-4">
      {items.map((item) => <TemplateCard key={item.key} item={item} ui={ui} names={names} samples={{ ar: samplesAr, en: samplesEn }} />)}
    </div>
  );
}
