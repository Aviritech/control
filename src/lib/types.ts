import type { ProjectKey } from "./projects";

export type DailyPoint = { date: string; value: number };

export type KpiFormat = "number" | "naira" | "decimal" | "percent";

export type Kpi = {
  label: string;
  value: number | null;
  format?: KpiFormat;
  hint?: string;
};

export type Breakdown = {
  title: string;
  rows: { label: string; value: number }[];
};

export type TenantRow = {
  id: string;
  name: string;
  createdAt: string | null;
  active: boolean | null;
  detail: string;
  metric: number | null;
};

/** What every connector returns. Numbers only; everything is JSON-safe so it can be cached. */
export type ProjectData = {
  totalUsers: number;
  newUsers30d: number;
  usersLabel: string;

  tenantLabel: string;
  tenants: number | null;
  activeTenants: number | null;

  /** Money flowing through the product, in NGN. null = the product handles no money. */
  money30d: number | null;
  moneyAllTime: number | null;
  moneyLabel: string | null;

  kpis: Kpi[];
  signups: DailyPoint[];
  money: DailyPoint[];
  breakdowns: Breakdown[];

  tenantRows: TenantRow[];
  tenantMetricLabel: string;

  notes: string[];
};

export type ReportStatus = "ok" | "unconfigured" | "error";

export type ProjectReport = {
  key: ProjectKey;
  status: ReportStatus;
  error?: string;
  fetchedAt: string;
  durationMs: number;
  data: ProjectData | null;
};
