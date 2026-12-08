import "server-only";
import { unstable_cache } from "next/cache";
import { requireAdmin } from "./auth";
import { fetchReport } from "./connectors";
import { PROJECTS, type ProjectKey } from "./projects";
import type { ProjectReport } from "./types";

// Every page in the app reads project data through this file, and every
// function here checks the super admin first.

/** How long a project's numbers are reused before its database is queried again. */
export const CACHE_SECONDS = 300;

export const reportTag = (key: ProjectKey) => `report:${key}`;

class ReportFailed extends Error {
  constructor(readonly report: ProjectReport) {
    super(report.error);
  }
}

// One cache entry per project. Failed reports are thrown instead of returned
// so they are not cached: the next page load retries the database.
const cachedReports = Object.fromEntries(
  PROJECTS.map((p) => [
    p.key,
    unstable_cache(
      async () => {
        const report = await fetchReport(p.key);
        if (report.status === "error") throw new ReportFailed(report);
        return report;
      },
      ["project-report-v1", p.key],
      { revalidate: CACHE_SECONDS, tags: ["reports", reportTag(p.key)] },
    ),
  ]),
) as Record<ProjectKey, () => Promise<ProjectReport>>;

async function loadReport(key: ProjectKey): Promise<ProjectReport> {
  try {
    return await cachedReports[key]();
  } catch (error) {
    if (error instanceof ReportFailed) return error.report;
    throw error;
  }
}

export async function getReport(key: ProjectKey): Promise<ProjectReport> {
  await requireAdmin();
  return loadReport(key);
}

export async function getAllReports(): Promise<ProjectReport[]> {
  await requireAdmin();
  return Promise.all(PROJECTS.map((p) => loadReport(p.key)));
}
