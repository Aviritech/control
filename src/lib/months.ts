/** All instants are UTC; every `*End` is exclusive. */
export type MonthWindows = {
  currentStart: Date;
  currentEnd: Date;
  previousStart: Date;
  previousEnd: Date;
};

export type MonthCompare = { current: number; previous: number };

/**
 * Month to date vs the same number of days last month. If last month is
 * shorter, the previous window is capped at its final day.
 */
export function monthWindows(now: Date): MonthWindows {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const day = now.getUTCDate();

  const currentStart = new Date(Date.UTC(year, month, 1));
  const currentEnd = new Date(Date.UTC(year, month, day + 1));
  const previousStart = new Date(Date.UTC(year, month - 1, 1));
  const previousLength = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const previousEnd = new Date(Date.UTC(year, month - 1, Math.min(day, previousLength) + 1));

  return { currentStart, currentEnd, previousStart, previousEnd };
}

export function compare({ current, previous }: MonthCompare): {
  pct: number | null;
  direction: "up" | "down" | "flat" | "new";
} {
  if (previous === 0) {
    return current === 0 ? { pct: 0, direction: "flat" } : { pct: null, direction: "new" };
  }
  const pct = Math.round(((current - previous) / previous) * 1000) / 10;
  return { pct, direction: pct > 0 ? "up" : pct < 0 ? "down" : "flat" };
}
