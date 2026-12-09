import { describe, expect, it } from "vitest";
import { compare, monthWindows } from "./months";

const iso = (d: Date) => d.toISOString();

describe("monthWindows", () => {
  it("compares month to date with the same days last month", () => {
    const w = monthWindows(new Date("2026-12-09T15:00Z"));
    expect(iso(w.currentStart)).toBe("2026-12-01T00:00:00.000Z");
    expect(iso(w.currentEnd)).toBe("2026-12-10T00:00:00.000Z");
    expect(iso(w.previousStart)).toBe("2026-11-01T00:00:00.000Z");
    expect(iso(w.previousEnd)).toBe("2026-11-10T00:00:00.000Z");
  });

  it("caps the previous window at the end of a shorter month", () => {
    const w = monthWindows(new Date("2026-03-31T10:00Z"));
    expect(iso(w.previousStart)).toBe("2026-02-01T00:00:00.000Z");
    expect(iso(w.previousEnd)).toBe("2026-03-01T00:00:00.000Z");
    expect(iso(w.currentEnd)).toBe("2026-04-01T00:00:00.000Z");
  });

  it("rolls back across the year boundary", () => {
    const w = monthWindows(new Date("2026-01-01T00:30Z"));
    expect(iso(w.previousStart)).toBe("2025-12-01T00:00:00.000Z");
    expect(iso(w.previousEnd)).toBe("2025-12-02T00:00:00.000Z");
  });
});

describe("compare", () => {
  it("reports growth", () => {
    expect(compare({ current: 12, previous: 10 })).toEqual({ pct: 20, direction: "up" });
  });
  it("reports new when there was nothing before", () => {
    expect(compare({ current: 5, previous: 0 })).toEqual({ pct: null, direction: "new" });
  });
  it("reports flat when both are zero", () => {
    expect(compare({ current: 0, previous: 0 })).toEqual({ pct: 0, direction: "flat" });
  });
  it("reports decline", () => {
    expect(compare({ current: 4, previous: 8 })).toEqual({ pct: -50, direction: "down" });
  });
});
