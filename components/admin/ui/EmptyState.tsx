import type { ReactNode } from "react";

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="rounded-(--radius-card) border border-dashed border-line bg-white p-8 text-center">
      <h2 className="font-semibold text-navy">{title}</h2>
      <p className="mt-2 text-muted">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
