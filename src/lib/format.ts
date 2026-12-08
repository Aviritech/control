import type { KpiFormat } from "./types";

const integer = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat("en-NG", { notation: "compact", maximumFractionDigits: 1 });

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? "–" : integer.format(value);
}

export function formatCompact(value: number | null | undefined): string {
  if (value === null || value === undefined) return "–";
  return Math.abs(value) < 10_000 ? integer.format(value) : compact.format(value);
}

export function formatNaira(value: number | null | undefined, opts: { compact?: boolean } = {}): string {
  if (value === null || value === undefined) return "–";
  return `₦${opts.compact ? formatCompact(value) : integer.format(value)}`;
}

export function formatKpi(value: number | null, format: KpiFormat = "number"): string {
  if (value === null) return "–";
  switch (format) {
    case "naira":
      return formatNaira(value, { compact: true });
    case "decimal":
      return decimal.format(value);
    case "percent":
      return `${decimal.format(value)}%`;
    default:
      return formatCompact(value);
  }
}

export function formatDate(iso: string | null): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  });
}

export function humanize(label: string): string {
  const text = label.replace(/_/g, " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
