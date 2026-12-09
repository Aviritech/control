import type { MonthCompare } from "./months";
import type { ProjectKey } from "./projects";
import type { CallCandidate, CallReason } from "./types";

export const REASON_LABEL: Record<CallReason, string> = {
  owes: "Owes money",
  at_risk: "At risk",
  grow: "Ready to grow",
};

const REASON_ORDER: Record<CallReason, number> = { owes: 0, at_risk: 1, grow: 2 };

/** True when activity this month is at most half of last month's (and last month had enough to judge). */
export function activityDropped(m: MonthCompare, minBase = 5): boolean {
  return m.previous >= minBase && m.current <= m.previous * 0.5;
}

export type RankedCall = CallCandidate & { project: ProjectKey };

/** Nulls last; otherwise ascending (or descending when `desc`). */
function cmpNullable(a: number | null, b: number | null, desc: boolean): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return desc ? b - a : a - b;
}

function compareCalls(a: RankedCall, b: RankedCall): number {
  return (
    REASON_ORDER[a.reason] - REASON_ORDER[b.reason] ||
    cmpNullable(a.amountAtStake, b.amountAtStake, true) ||
    cmpNullable(a.urgencyDays, b.urgencyDays, false) ||
    a.name.localeCompare(b.name)
  );
}

/** Rank call candidates; one row per customerId + project, keeping its highest-ranked reason. */
export function rankCalls(rows: RankedCall[], cap = 50): RankedCall[] {
  const best = new Map<string, RankedCall>();
  for (const r of rows) {
    const key = `${r.project}:${r.customerId}`;
    const cur = best.get(key);
    if (!cur || compareCalls(r, cur) < 0) best.set(key, r);
  }
  return [...best.values()].sort(compareCalls).slice(0, cap);
}
