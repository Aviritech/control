import type { MonthCompare } from "./months";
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

export type Contact = { name: string | null; phone: string | null; email: string | null };

export type CallReason = "owes" | "at_risk" | "grow";

export type CallCandidate = {
  customerId: string;
  name: string;
  reason: CallReason;
  /** e.g. "Owes ₦180,000 · 45 days overdue" */
  detail: string;
  /** Naira, Aviritech money only. */
  amountAtStake: number | null;
  /** Days until expiry/trial end; negative = overdue. */
  urgencyDays: number | null;
  contact: Contact;
};

export type Revenue =
  | {
      status: "billing";
      month: MonthCompare;
      allTime: number;
      daily: DailyPoint[];
      byType: { label: string; value: number }[];
      topCustomers: { customerId: string; name: string; value: number }[];
    }
  | { status: "not_billing"; base: Breakdown };

export type LeakItem = { label: string; count: number; amount: number | null; customerIds: string[] };

export type Growth = {
  newUsers: MonthCompare;
  newCustomers: MonthCompare;
  activeCustomers: MonthCompare;
  payingCustomers: MonthCompare | null;
};

export type TenantRow = {
  id: string;
  name: string;
  createdAt: string | null;
  active: boolean | null;
  detail: string;
  metric: number | null;
  /** Aviritech revenue from this row, naira. */
  revenue?: number | null;
  reason?: CallReason | null;
  /** Id of the customer page for this row, or null when it has none. */
  customerId?: string | null;
};

/** What every connector returns. Numbers only; everything is JSON-safe so it can be cached. */
export type ProjectData = {
  totalUsers: number;
  newUsers30d: number;
  usersLabel: string;

  tenantLabel: string;
  tenants: number | null;
  activeTenants: number | null;

  /** Aviritech revenue, in NGN. null = not billing (never shown as 0). */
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

  // Optional until every connector fills them in (made required in Task 12).
  growth?: Growth;
  revenue?: Revenue;
  leaks?: LeakItem[];
  failedPayments?: LeakItem | null;
  callList?: CallCandidate[];
};

export type CustomerDetail = {
  id: string;
  name: string;
  contact: Contact;
  organisation: string | null;
  plan: string | null;
  status: string | null;
  facts: Kpi[];
  /** Aviritech payments; newest first, max 50. */
  payments: { date: string; label: string; amount: number; status: string }[];
  /** Daily activity over the last 90 days. */
  activity: DailyPoint[];
  /** Max 50. */
  users: { name: string | null; role: string | null; email: string | null }[];
  /** Newest first, max 30. */
  history: { date: string; text: string }[];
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
