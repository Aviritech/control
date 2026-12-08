import "server-only";
import { getProject, PROJECTS, type ProjectKey } from "../projects";
import type { ProjectData, ProjectReport } from "../types";
import { artisanHub } from "./artisan-hub";
import { aviriTeam } from "./aviri-team";
import { est } from "./est";
import { hrms } from "./hrms";
import { inventory } from "./inventory";
import { proptech } from "./proptech";

const CONNECTORS: Record<ProjectKey, (url: string) => Promise<ProjectData>> = {
  "artisan-hub": artisanHub,
  "aviri-team": aviriTeam,
  est,
  hrms,
  inventory,
  proptech,
};

const TIMEOUT_MS = 25_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms / 1000}s`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Keep driver errors useful without ever echoing credentials back to the page. */
function describeError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: unknown })?.code;
  const message = raw
    .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s@/]*@/gi, "<redacted>@")
    .replace(/password[^\s,;]*/gi, "password=<redacted>")
    .slice(0, 300);
  return code && !message.includes(String(code)) ? `${code}: ${message}` : message;
}

/** Query one project's database right now (no caching, no auth check). */
export async function fetchReport(key: ProjectKey): Promise<ProjectReport> {
  const meta = getProject(key)!;
  const url = process.env[meta.envVar];
  const started = Date.now();
  const base = { key, fetchedAt: new Date().toISOString() };

  if (!url) {
    return { ...base, status: "unconfigured", durationMs: 0, data: null, error: `${meta.envVar} is not set` };
  }

  try {
    const data = await withTimeout(CONNECTORS[key](url), TIMEOUT_MS);
    return { ...base, status: "ok", durationMs: Date.now() - started, data };
  } catch (error) {
    console.error(`[aviri-control] ${key} report failed`, error);
    return { ...base, status: "error", durationMs: Date.now() - started, data: null, error: describeError(error) };
  }
}

export async function fetchAllReports(): Promise<ProjectReport[]> {
  return Promise.all(PROJECTS.map((p) => fetchReport(p.key)));
}
