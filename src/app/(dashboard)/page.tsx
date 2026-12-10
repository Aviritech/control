import Link from "next/link";
import { DailyBarChart, Sparkline, TrendLineChart, type ChartSeries } from "@/components/charts";
import { RefreshButton } from "@/components/refresh-button";
import { Card, EmptyState, ProjectDot, StatTile, StatusBadge } from "@/components/ui";
import { CACHE_SECONDS, getAllReports } from "@/lib/data";
import { formatCompact, formatDateTime, formatNaira, formatNumber } from "@/lib/format";
import { getProject, projectColor, type ProjectKey } from "@/lib/projects";
import { WINDOW_DAYS } from "@/lib/series";
import { getSnapshotHistory, type SnapshotRow } from "@/lib/snapshots";

export const metadata = { title: "Overview · Aviri Control" };

function snapshotSeries(rows: SnapshotRow[], field: "total_users" | "tenants"): ChartSeries[] {
  const byProject = new Map<ProjectKey, ChartSeries>();
  for (const row of rows) {
    const value = row[field];
    if (value === null) continue;
    const meta = getProject(row.project);
    if (!meta) continue;
    const s = byProject.get(meta.key) ?? { key: meta.key, name: meta.name, color: projectColor(meta.key), points: [] };
    s.points.push({ date: row.day, value: Number(value) });
    byProject.set(meta.key, s);
  }
  return [...byProject.values()];
}

export default async function OverviewPage() {
  const [reports, history] = await Promise.all([getAllReports(), getSnapshotHistory(90)]);
  const ok = reports.filter((r) => r.status === "ok" && r.data);
  const problems = reports.filter((r) => r.status !== "ok");

  const sum = (pick: (d: NonNullable<(typeof ok)[number]["data"]>) => number | null) =>
    ok.reduce((total, r) => total + (pick(r.data!) ?? 0), 0);

  const totalUsers = sum((d) => d.totalUsers);
  const newUsers = sum((d) => d.newUsers30d);
  const tenants = sum((d) => d.tenants);
  const activeTenants = sum((d) => d.activeTenants);
  const money30 = sum((d) => d.money30d);
  const moneyAll = sum((d) => d.moneyAllTime);

  const signupSeries: ChartSeries[] = ok.map((r) => ({
    key: r.key,
    name: getProject(r.key)!.name,
    color: projectColor(r.key),
    points: r.data!.signups,
  }));
  const moneySeries: ChartSeries[] = ok
    .filter((r) => r.data!.money30d !== null)
    .map((r) => ({ key: r.key, name: getProject(r.key)!.name, color: projectColor(r.key), points: r.data!.money }));

  const userTrend = snapshotSeries(history, "total_users");
  const historyDays = new Set(history.map((h) => h.day)).size;
  const oldestFetch = ok.map((r) => r.fetchedAt).sort()[0];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
          <p className="mt-1 text-sm text-text-2">
            {ok.length} of {reports.length} projects connected
            {oldestFetch && <> · numbers from {formatDateTime(oldestFetch)}, refreshed every {CACHE_SECONDS / 60} min</>}
          </p>
        </div>
        <RefreshButton label="Refresh all" />
      </div>

      {problems.length > 0 && (
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="mb-2 text-sm font-semibold">Projects not reporting</div>
          <ul className="space-y-1.5 text-sm">
            {problems.map((r) => (
              <li key={r.key} className="flex flex-wrap items-center gap-2">
                <StatusBadge status={r.status} />
                <Link href={`/projects/${r.key}`} className="font-medium hover:underline">
                  {getProject(r.key)!.name}
                </Link>
                <span className="text-text-3">{r.error}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-text-3">Totals below only include connected projects.</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Users across projects" value={formatNumber(totalUsers)} sub={`+${formatNumber(newUsers)} in the last ${WINDOW_DAYS} days`} />
        <StatTile label="Tenants" value={formatNumber(tenants)} sub={`${formatNumber(activeTenants)} active · estates, shops, organisations, rooms, artisans`} />
        <StatTile label={`Money processed (${WINDOW_DAYS}d)`} value={formatNaira(money30, { compact: true })} sub={`${formatNaira(moneyAll, { compact: true })} all time`} />
        <StatTile label="Projects connected" value={`${ok.length} / ${reports.length}`} sub={problems.length ? `${problems.length} need attention` : "All reporting"} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="New users per day" description={`Last ${WINDOW_DAYS} days, stacked by project (UTC days)`}>
          {signupSeries.length ? <DailyBarChart series={signupSeries} /> : <EmptyState>No connected projects yet.</EmptyState>}
        </Card>
        <Card
          title="Money processed per day"
          description="Credit purchases, estate bill payments, shop sales and property payments, in ₦"
        >
          {moneySeries.length ? (
            <DailyBarChart series={moneySeries} format="naira" />
          ) : (
            <EmptyState>No connected project handles money yet.</EmptyState>
          )}
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {reports.map((r) => {
          const meta = getProject(r.key)!;
          const d = r.data;
          return (
            <Link
              key={r.key}
              href={`/projects/${r.key}`}
              className="group rounded-xl border border-border bg-surface p-(--pad) transition-colors hover:border-text-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ProjectDot color={projectColor(r.key)} />
                  <span className="font-semibold group-hover:underline">{meta.name}</span>
                </div>
                <StatusBadge status={r.status} />
              </div>
              <p className="mt-1 text-xs text-text-3">{meta.description}</p>
              {d ? (
                <>
                  <dl className="tabular mt-4 grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-text-3">{d.usersLabel}</dt>
                      <dd className="font-semibold">{formatCompact(d.totalUsers)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-text-3">New ({WINDOW_DAYS}d)</dt>
                      <dd className="font-semibold">+{formatCompact(d.newUsers30d)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-text-3">{d.money30d !== null ? `₦ (${WINDOW_DAYS}d)` : d.tenantLabel}</dt>
                      <dd className="font-semibold">
                        {d.money30d !== null ? formatNaira(d.money30d, { compact: true }) : formatCompact(d.tenants)}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-3">
                    <Sparkline points={d.signups} color={projectColor(r.key)} />
                    <div className="mt-1 text-[11px] text-text-3">New {d.usersLabel.toLowerCase()} per day</div>
                  </div>
                </>
              ) : (
                <p className="mt-4 text-sm text-text-3">{r.error}</p>
              )}
            </Link>
          );
        })}
      </div>

      <Card title="Users over time" description="From the daily snapshot (last 90 days)">
        {historyDays >= 2 ? (
          <TrendLineChart series={userTrend} />
        ) : (
          <EmptyState>
            Trends appear once the daily snapshot has run on at least two days
            {historyDays === 1 ? " (one day recorded so far)" : ""}. See the README to set up the cron.
          </EmptyState>
        )}
      </Card>
    </div>
  );
}
