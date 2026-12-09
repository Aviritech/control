import Link from "next/link";
import { notFound } from "next/navigation";
import { DailyBarChart } from "@/components/charts";
import { RefreshButton } from "@/components/refresh-button";
import { BarList, Card, EmptyState, ProjectDot, StatTile, StatusBadge } from "@/components/ui";
import { getReport } from "@/lib/data";
import { formatDate, formatDateTime, formatKpi, formatNaira, formatNumber } from "@/lib/format";
import { getProject, projectColor } from "@/lib/projects";
import { WINDOW_DAYS } from "@/lib/series";

export async function generateMetadata({ params }: PageProps<"/projects/[key]">) {
  const { key } = await params;
  return { title: `${getProject(key)?.name ?? "Project"} · Aviri Control` };
}

export default async function ProjectPage({ params }: PageProps<"/projects/[key]">) {
  const { key } = await params;
  const meta = getProject(key);
  if (!meta) notFound();

  const report = await getReport(meta.key);
  const d = report.data;
  const color = projectColor(meta.key);
  const tenantMoney = d?.tenantMetricLabel.includes("₦");

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ProjectDot color={color} />
            <h1 className="text-2xl font-semibold tracking-tight">{meta.name}</h1>
            <StatusBadge status={report.status} />
          </div>
          <p className="mt-1 text-sm text-text-2">
            {meta.description} · {meta.database}
            {report.status === "ok" && (
              <> · numbers from {formatDateTime(report.fetchedAt)} ({(report.durationMs / 1000).toFixed(1)}s query)</>
            )}
          </p>
        </div>
        <RefreshButton project={meta.key} />
      </div>

      {!d && (
        <Card title={report.status === "unconfigured" ? "Not set up yet" : "Couldn't read this project's database"}>
          <p className="text-sm text-text-2">{report.error}</p>
          <p className="mt-3 text-sm text-text-3">
            {report.status === "unconfigured" ? (
              <>
                {meta.envVar.endsWith("_STATS_URL")
                  ? "Deploy the backend's stats endpoint, then set "
                  : "Create a read-only database user with the script in db/readonly/, then set "}
                <code>{meta.envVar}</code> in the environment and redeploy.
              </>
            ) : (
              <>
                Check that <code>{meta.envVar}</code> is correct,{" "}
                {meta.envVar.endsWith("_STATS_URL")
                  ? "that the backend is running with the stats endpoint, and that its token matches. "
                  : "that the database accepts connections from this server, and that the read-only user can read the tables. "}
                Failed reads are not cached, so reloading retries.
              </>
            )}
          </p>
        </Card>
      )}

      {d && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile label={d.usersLabel} value={formatNumber(d.totalUsers)} sub={`+${formatNumber(d.newUsers30d)} in the last ${WINDOW_DAYS} days`} />
            <StatTile
              label={d.tenantLabel}
              value={formatNumber(d.tenants)}
              sub={d.activeTenants !== null ? `${formatNumber(d.activeTenants)} active` : undefined}
            />
            {d.money30d !== null ? (
              <>
                <StatTile label={`${d.moneyLabel} (${WINDOW_DAYS}d)`} value={formatNaira(d.money30d, { compact: true })} sub={formatNaira(d.money30d)} />
                <StatTile label={`${d.moneyLabel} (all time)`} value={formatNaira(d.moneyAllTime, { compact: true })} sub={formatNaira(d.moneyAllTime)} />
              </>
            ) : (
              d.kpis.slice(0, 2).map((k) => (
                <StatTile key={k.label} label={k.label} value={formatKpi(k.value, k.format)} sub={k.hint} />
              ))
            )}
          </div>

          <Card title="Key numbers">
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
              {d.kpis.map((k) => (
                <div key={k.label}>
                  <dt className="text-xs text-text-3">{k.label}</dt>
                  <dd className="tabular text-lg font-semibold">{formatKpi(k.value, k.format)}</dd>
                  {k.hint && <dd className="text-[11px] text-text-3">{k.hint}</dd>}
                </div>
              ))}
            </dl>
          </Card>

          <div className={`grid gap-6 ${d.money.length ? "xl:grid-cols-2" : ""}`}>
            <Card title={`New ${d.usersLabel.toLowerCase()} per day`} description={`Last ${WINDOW_DAYS} days (UTC days)`}>
              <DailyBarChart series={[{ key: meta.key, name: meta.name, color, points: d.signups }]} />
            </Card>
            {d.money.length > 0 && (
              <Card title={`${d.moneyLabel} per day`} description={`Last ${WINDOW_DAYS} days, ₦`}>
                <DailyBarChart series={[{ key: meta.key, name: meta.name, color, points: d.money }]} format="naira" />
              </Card>
            )}
          </div>

          {d.breakdowns.length > 0 && (
            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
              {d.breakdowns.map((b) => (
                <Card key={b.title} title={b.title}>
                  <BarList
                    rows={b.rows}
                    color={color}
                    format={b.title.includes("₦") ? (v) => formatNaira(v, { compact: true }) : undefined}
                  />
                </Card>
              ))}
            </div>
          )}

          <Card
            title={d.tenantLabel}
            description={`Top ${d.tenantRows.length} by ${d.tenantMetricLabel.toLowerCase()}`}
            action={
              <Link href={`/tenants?project=${meta.key}`} className="text-sm text-accent hover:underline">
                Search all tenants
              </Link>
            }
          >
            {d.tenantRows.length ? (
              <div className="-mx-5 overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-text-3">
                      <th className="px-5 py-2 font-medium">Name</th>
                      <th className="px-3 py-2 font-medium">Details</th>
                      <th className="px-3 py-2 text-right font-medium">{d.tenantMetricLabel}</th>
                      <th className="px-3 py-2 font-medium">Created</th>
                      <th className="px-5 py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.tenantRows.map((t) => (
                      <tr key={t.id} className="border-b border-border last:border-0">
                        <td className="px-5 py-2 font-medium">{t.name}</td>
                        <td className="px-3 py-2 text-text-2">{t.detail}</td>
                        <td className="tabular px-3 py-2 text-right">
                          {tenantMoney ? formatNaira(t.metric) : formatNumber(t.metric)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-text-2">{formatDate(t.createdAt)}</td>
                        <td className="px-5 py-2">
                          {t.active === null ? "–" : t.active ? (
                            <span className="text-good">● Active</span>
                          ) : (
                            <span className="text-text-3">○ Inactive</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState>No {d.tenantLabel.toLowerCase()} yet.</EmptyState>
            )}
          </Card>

          {d.notes.length > 0 && (
            <Card title="How these numbers are worked out">
              <ul className="list-disc space-y-1 pl-5 text-sm text-text-2">
                {d.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
