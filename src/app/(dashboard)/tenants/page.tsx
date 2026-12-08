import Link from "next/link";
import { Card, EmptyState, ProjectDot } from "@/components/ui";
import { getAllReports } from "@/lib/data";
import { formatDate, formatNaira, formatNumber } from "@/lib/format";
import { getProject, PROJECTS, projectColor } from "@/lib/projects";

export const metadata = { title: "All tenants · Aviri Control" };

const MAX_ROWS = 500;

export default async function TenantsPage({ searchParams }: PageProps<"/tenants">) {
  const params = await searchParams;
  const project = typeof params.project === "string" ? params.project : "";
  const status = typeof params.status === "string" ? params.status : "";
  const query = typeof params.q === "string" ? params.q.trim().toLowerCase() : "";

  const reports = await getAllReports();

  const rows = reports
    .filter((r) => r.data && (!project || r.key === project))
    .flatMap((r) =>
      r.data!.tenantRows.map((t) => ({
        ...t,
        project: r.key,
        tenantLabel: r.data!.tenantLabel,
        metricLabel: r.data!.tenantMetricLabel,
      })),
    )
    .filter((t) => !status || (status === "active" ? t.active === true : t.active === false))
    .filter((t) => !query || `${t.name} ${t.detail}`.toLowerCase().includes(query));

  const shown = rows.slice(0, MAX_ROWS);
  const select = "rounded-md border border-border bg-surface px-3 py-1.5 text-sm";

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">All tenants</h1>
        <p className="mt-1 text-sm text-text-2">
          Estates, shops, organisations, rooms and artisans from every connected project. Each project lists up to its
          top 100.
        </p>
      </div>

      <form className="flex flex-wrap items-center gap-2" role="search">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search name or details"
          className={`${select} min-w-56 flex-1 sm:flex-none`}
        />
        <select name="project" defaultValue={project} className={select} aria-label="Project">
          <option value="">All projects</option>
          {PROJECTS.map((p) => (
            <option key={p.key} value={p.key}>
              {p.name}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={status} className={select} aria-label="Status">
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white">
          Filter
        </button>
        {(project || status || query) && (
          <Link href="/tenants" className="text-sm text-text-2 hover:underline">
            Clear
          </Link>
        )}
      </form>

      <Card title={`${formatNumber(rows.length)} tenants`} description={rows.length > MAX_ROWS ? `Showing the first ${MAX_ROWS}` : undefined}>
        {shown.length ? (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-text-3">
                  <th className="px-5 py-2 font-medium">Project</th>
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="px-3 py-2 font-medium">Details</th>
                  <th className="px-3 py-2 text-right font-medium">Activity</th>
                  <th className="px-3 py-2 font-medium">Created</th>
                  <th className="px-5 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((t) => (
                  <tr key={`${t.project}:${t.id}`} className="border-b border-border last:border-0">
                    <td className="whitespace-nowrap px-5 py-2">
                      <Link href={`/projects/${t.project}`} className="flex items-center gap-2 hover:underline">
                        <ProjectDot color={projectColor(t.project)} />
                        {getProject(t.project)!.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2 font-medium">{t.name}</td>
                    <td className="px-3 py-2 text-text-2">{t.detail}</td>
                    <td className="tabular whitespace-nowrap px-3 py-2 text-right">
                      {t.metricLabel.includes("₦") ? formatNaira(t.metric, { compact: true }) : formatNumber(t.metric)}
                      <div className="text-[11px] text-text-3">{t.metricLabel}</div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-text-2">{formatDate(t.createdAt)}</td>
                    <td className="whitespace-nowrap px-5 py-2">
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
          <EmptyState>No tenants match these filters.</EmptyState>
        )}
      </Card>
    </div>
  );
}
