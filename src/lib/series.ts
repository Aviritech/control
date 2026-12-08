import type { DailyPoint } from "./types";

/** Length of the rolling window used by every "30d" figure and daily chart. */
export const WINDOW_DAYS = 30;

/**
 * Start of the window as a UTC instant: midnight UTC, WINDOW_DAYS - 1 days ago,
 * so the window is exactly WINDOW_DAYS calendar days including today.
 * All day bucketing in the connectors is done in UTC to match this.
 */
export function windowStart(days = WINDOW_DAYS): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1)),
  );
}

export function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 86_400_000);
}

/** YYYY-MM-DD for each UTC day in the window, oldest first. */
export function windowDays(days = WINDOW_DAYS): string[] {
  const start = windowStart(days).getTime();
  return Array.from({ length: days }, (_, i) =>
    new Date(start + i * 86_400_000).toISOString().slice(0, 10),
  );
}

/** Turn sparse {day, value} rows into a dense series with zeros for missing days. */
export function fillSeries(
  rows: { day: string | Date | null; value: unknown }[],
  days = WINDOW_DAYS,
): DailyPoint[] {
  const byDay = new Map<string, number>();
  for (const row of rows) {
    if (!row.day) continue;
    const key =
      row.day instanceof Date ? row.day.toISOString().slice(0, 10) : String(row.day).slice(0, 10);
    byDay.set(key, (byDay.get(key) ?? 0) + num(row.value));
  }
  return windowDays(days).map((date) => ({ date, value: byDay.get(date) ?? 0 }));
}

/** Database drivers return COUNT/SUM as number, string, bigint or Decimal; normalise to number. */
export function num(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "bigint") return Number(value);
  const parsed = Number(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
