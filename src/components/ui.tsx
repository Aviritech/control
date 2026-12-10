import type { ReactNode } from "react";
import { formatNumber, humanize } from "@/lib/format";
import type { ReportStatus } from "@/lib/types";

export function Card({ title, description, action, children, className = "" }: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-border bg-surface p-(--pad) ${className}`}>
      {(title || action) && (
        <header className="mb-4 flex items-start justify-between gap-4">
          <div>
            {title && <h2 className="text-sm font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-text-3">{description}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function StatTile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-(--pad)">
      <div className="text-xs font-medium text-text-2">{label}</div>
      <div className="tabular mt-2 text-2xl font-semibold tracking-tight">{value}</div>
      {sub && <div className="mt-1 text-xs text-text-3">{sub}</div>}
    </div>
  );
}

const STATUS_STYLE: Record<ReportStatus, { label: string; className: string; icon: string }> = {
  ok: { label: "Connected", className: "bg-good-bg text-good", icon: "●" },
  unconfigured: { label: "Not set up", className: "bg-warn-bg text-warn", icon: "○" },
  error: { label: "Error", className: "bg-bad-bg text-bad", icon: "▲" },
};

export function StatusBadge({ status }: { status: ReportStatus }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${s.className}`}>
      <span aria-hidden>{s.icon}</span>
      {s.label}
    </span>
  );
}

export function ProjectDot({ color }: { color: string }) {
  return <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />;
}

/** Horizontal bars in plain HTML: a breakdown that's easier to read as a list than a chart. */
export function BarList({
  rows,
  color = "var(--accent)",
  format = (v: number) => formatNumber(v),
}: {
  rows: { label: string; value: number }[];
  color?: string;
  format?: (v: number) => string;
}) {
  if (!rows.length) return <p className="text-sm text-text-3">No data yet.</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <div className="flex justify-between gap-3">
            <span className="truncate text-text-2">{humanize(r.label)}</span>
            <span className="tabular font-medium">{format(r.value)}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-surface-2">
            <div className="h-1.5 rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-text-3">{children}</div>;
}
