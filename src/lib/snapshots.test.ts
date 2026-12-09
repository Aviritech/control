import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const upsert = vi.fn(async () => ({ error: null }));
vi.mock("./supabase/server", () => ({
  createServiceClient: () => ({ from: () => ({ upsert }) }),
}));
vi.mock("./auth", () => ({ requireAdmin: async () => {} }));

import { saveSnapshots } from "./snapshots";

describe("saveSnapshots", () => {
  it("writes exactly the migration columns and no personal data", async () => {
    const sql = readFileSync("supabase/migrations/0001_metric_snapshots.sql", "utf8");
    const body = sql.slice(sql.indexOf("(", sql.indexOf("create table")), sql.indexOf("primary key"));
    const cols = body
      .split("\n")
      .map((l) => l.trim().match(/^([a-z_0-9]+)\s+\S+/)?.[1])
      .filter(Boolean) as string[];
    const writable = cols.filter((c) => c !== "captured_at").concat("captured_at");

    const data = {
      totalUsers: 1, newUsers30d: 1, tenants: 1, activeTenants: 1,
      money30d: 5, moneyAllTime: 9, kpis: [],
      contact: { name: "x" }, callList: [{ name: "x" }],
    };
    await saveSnapshots([
      { key: "proptech", status: "ok", fetchedAt: "", durationMs: 1, data } as never,
    ]);
    const rows = (upsert.mock.calls[0] as unknown as [Record<string, unknown>[]])[0];
    expect(Object.keys(rows[0]).sort()).toEqual([...writable].sort());
    expect(Object.keys(rows[0])).not.toContain("contact");
    expect(Object.keys(rows[0])).not.toContain("callList");
  });
});
