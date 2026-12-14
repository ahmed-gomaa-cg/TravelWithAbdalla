export function StatusBadge({ label, tone = "neutral" }: { label: string; tone?: "neutral" | "success" | "warning" | "danger" }) {
  return (
    <span
      className={`inline-flex min-h-8 items-center rounded-full px-3 text-sm ${
        tone === "success"
          ? "bg-emerald-100 text-emerald-900"
          : tone === "warning"
          ? "bg-amber-100 text-amber-950"
          : tone === "danger"
          ? "bg-rose-100 text-rose-900"
          : "bg-slate-100 text-slate-800"
      }`}
    >
      {label}
    </span>
  );
}
