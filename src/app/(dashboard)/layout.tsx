import { NavLink } from "@/components/nav-link";
import { ProjectDot } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { getAllReports } from "@/lib/data";
import { PROJECTS, projectColor } from "@/lib/projects";
import { ThemeSwitch } from "@/components/theme-switch";
import { getTheme } from "@/lib/theme";
import { signOut } from "./actions";

export default async function DashboardLayout({ children }: LayoutProps<"/">) {
  const admin = await requireAdmin();
  const theme = await getTheme();
  const reports = await getAllReports();
  const statusByKey = new Map(reports.map((r) => [r.key, r.status]));

  return (
    <div className="min-h-screen md:flex">
      <aside className="border-b border-border bg-surface md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r">
        <div className="flex h-full flex-col gap-6 p-4">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-text-3">Aviritech</div>
            <div className="text-base font-semibold">Aviri Control</div>
          </div>

          <nav className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
            <NavLink href="/">Overview</NavLink>
            <NavLink href="/tenants">All tenants</NavLink>
          </nav>

          <div className="hidden md:block">
            <div className="mb-2 px-2.5 text-[11px] font-medium uppercase tracking-wider text-text-3">Projects</div>
            <nav className="flex flex-col gap-0.5">
              {PROJECTS.map((p) => {
                const status = statusByKey.get(p.key);
                return (
                  <NavLink key={p.key} href={`/projects/${p.key}`}>
                    <ProjectDot color={projectColor(p.key)} />
                    <span className="flex-1 truncate">{p.name}</span>
                    {status !== "ok" && (
                      <span
                        className={status === "error" ? "text-bad" : "text-warn"}
                        title={status === "error" ? "Connection error" : "Not set up"}
                      >
                        {status === "error" ? "▲" : "○"}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>
          </div>

          <div className="mt-auto hidden border-t border-border pt-4 md:block">
            <ThemeSwitch current={theme} />
            <div className="mt-3 truncate px-2.5 text-xs text-text-3" title={admin.email}>
              {admin.email}
            </div>
            <form action={signOut}>
              <button type="submit" className="mt-1 w-full rounded-md px-2.5 py-1.5 text-left text-sm text-text-2 hover:bg-surface-2">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </aside>

      {/* Project links for narrow screens, where the sidebar collapses to a top bar. */}
      <nav className="flex gap-1 overflow-x-auto border-b border-border bg-surface px-4 py-2 md:hidden">
        {PROJECTS.map((p) => (
          <NavLink key={p.key} href={`/projects/${p.key}`}>
            <ProjectDot color={projectColor(p.key)} />
            <span className="whitespace-nowrap">{p.name}</span>
          </NavLink>
        ))}
      </nav>

      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
    </div>
  );
}
