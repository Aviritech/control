import "server-only";
import { requireAdmin } from "./auth";
import type { ProjectKey } from "./projects";
import { createServiceClient } from "./supabase/server";
import type { ProjectReport } from "./types";

export type SnapshotRow = {
  project: ProjectKey;
  day: string;
  total_users: number | null;
  new_users_30d: number | null;
  tenants: number | null;
  active_tenants: number | null;
  money_30d: number | null;
};

/** Upsert today's (UTC) numbers for every project. Called by the daily cron. */
export async function saveSnapshots(reports: ProjectReport[]): Promise<{ saved: number; error?: string }> {
  const supabase = createServiceClient();
  if (!supabase) return { saved: 0, error: "Supabase service credentials are not set" };

  const day = new Date().toISOString().slice(0, 10);
  const rows = reports.map((r) => ({
    project: r.key,
    day,
    status: r.status,
    error: r.error ?? null,
    total_users: r.data?.totalUsers ?? null,
    new_users_30d: r.data?.newUsers30d ?? null,
    tenants: r.data?.tenants ?? null,
    active_tenants: r.data?.activeTenants ?? null,
    money_30d: r.data?.money30d ?? null,
    money_all_time: r.data?.moneyAllTime ?? null,
    kpis: r.data?.kpis ?? null,
    captured_at: new Date().toISOString(),
  }));

  // A failed or unconfigured project must not overwrite a good snapshot taken earlier the same day.
  const good = rows.filter((r) => r.status === "ok");
  const bad = rows.filter((r) => r.status !== "ok");

  const { error } = await supabase.from("metric_snapshots").upsert(good, { onConflict: "project,day" });
  if (error) return { saved: 0, error: error.message };
  if (bad.length) {
    await supabase.from("metric_snapshots").upsert(bad, { onConflict: "project,day", ignoreDuplicates: true });
  }
  return { saved: good.length };
}

/** Successful daily snapshots for the last `days` days, oldest first. */
export async function getSnapshotHistory(days = 90): Promise<SnapshotRow[]> {
  await requireAdmin();
  const supabase = createServiceClient();
  if (!supabase) return [];

  const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from("metric_snapshots")
    .select("project, day, total_users, new_users_30d, tenants, active_tenants, money_30d")
    .eq("status", "ok")
    .gte("day", since)
    .order("day", { ascending: true });

  if (error) {
    console.error("[aviri-control] snapshot history failed", error.message);
    return [];
  }
  return (data ?? []) as SnapshotRow[];
}
