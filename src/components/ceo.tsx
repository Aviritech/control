import Link from "next/link";
import { REASON_LABEL, type RankedCall } from "@/lib/call-list";
import { formatNaira, formatNumber } from "@/lib/format";
import { compare, type MonthCompare } from "@/lib/months";
import { getProject } from "@/lib/projects";
import type { Contact, LeakItem, Revenue } from "@/lib/types";
import { BarList, EmptyState } from "./ui";

/** Month-over-month change. Never renders "-0%": tiny negatives show as flat. */
export function Delta({ value }: { value: MonthCompare }) {
  const { pct, direction } = compare(value);
  if (direction === "new") return <span className="text-xs font-medium text-good">new</span>;
  const rounded = Math.abs(pct ?? 0);
  if (direction === "flat" || rounded === 0) {
    return <span className="tabular text-xs font-medium text-text-3">● 0%</span>;
  }
  const up = direction === "up";
  return (
    <span className={`tabular text-xs font-medium ${up ? "text-good" : "text-bad"}`}>
      {up ? "▲" : "▼"} {rounded}%
    </span>
  );
}

export function RevenueStatus({ revenue }: { revenue: Revenue }) {
  if (revenue.status === "billing") {
    return <span className="tabular font-semibold">{formatNaira(revenue.month.current)}</span>;
  }
  return (
    <div>
      <div className="text-sm font-medium text-text-2">Not billing yet</div>
      <p className="mb-3 mt-0.5 text-xs text-text-3">{revenue.base.title}</p>
      <BarList rows={revenue.base.rows} />
    </div>
  );
}

export function ContactCell({ contact }: { contact: Contact }) {
  if (!contact.name && !contact.phone && !contact.email) {
    return <span className="text-xs text-text-3">No contact on file</span>;
  }
  return (
    <div className="text-sm">
      {contact.name && <div className="text-text-2">{contact.name}</div>}
      {contact.phone && (
        <div>
          <a href={`tel:${contact.phone}`} className="text-accent hover:underline">
            {contact.phone}
          </a>
        </div>
      )}
      {contact.email && (
        <div>
          <a href={`mailto:${contact.email}`} className="text-accent hover:underline">
            {contact.email}
          </a>
        </div>
      )}
    </div>
  );
}

const REASON_STYLE = {
  owes: "bg-bad-bg text-bad",
  at_risk: "bg-warn-bg text-warn",
  grow: "bg-good-bg text-good",
} as const;

export function CallTable({ rows, showProject }: { rows: RankedCall[]; showProject: boolean }) {
  if (!rows.length) return <EmptyState>No one to call right now.</EmptyState>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-text-3">
          <tr className="border-b border-border">
            <th className="py-2 pr-3 font-medium">Customer</th>
            {showProject && <th className="py-2 pr-3 font-medium">Project</th>}
            <th className="py-2 pr-3 font-medium">Why call</th>
            <th className="py-2 pr-3 text-right font-medium">At stake</th>
            <th className="py-2 font-medium">Contact</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.project}:${r.customerId}:${r.reason}`} className="border-b border-border last:border-0 align-top">
              <td className="py-2 pr-3 font-medium">
                <Link href={`/projects/${r.project}/customers/${encodeURIComponent(r.customerId)}`} className="hover:underline">
                  {r.name}
                </Link>
              </td>
              {showProject && <td className="py-2 pr-3 text-text-2">{getProject(r.project)?.name ?? r.project}</td>}
              <td className="py-2 pr-3">
                <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${REASON_STYLE[r.reason]}`}>
                  {REASON_LABEL[r.reason]}
                </span>
                <div className="mt-0.5 text-xs text-text-3">{r.detail}</div>
              </td>
              <td className="tabular py-2 pr-3 text-right">{r.amountAtStake === null ? "—" : formatNaira(r.amountAtStake)}</td>
              <td className="py-2">
                <ContactCell contact={r.contact} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LeakList({ items }: { items: LeakItem[] }) {
  if (!items.length) return <p className="text-sm text-text-3">No leaks found.</p>;
  return (
    <ul className="divide-y divide-border text-sm">
      {items.map((i) => (
        <li key={i.label} className="flex items-center justify-between gap-3 py-2">
          <span className="text-text-2">{i.label}</span>
          <span className="tabular font-medium">
            {formatNumber(i.count)}
            {i.amount !== null && <span className="ml-2 text-text-3">{formatNaira(i.amount)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
