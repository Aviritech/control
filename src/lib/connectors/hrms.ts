import "server-only";
import { fillSeries, isoOrNull, num } from "../series";
import { fetchStats, one, rows } from "../stats-api";
import type { ProjectData } from "../types";

// Numbers come from HRMS's /api/control/stats endpoint (ControlStatsController in the
// HRMS backend), which runs the read-only queries against its own MySQL.
// Enums are stored as strings (@Enumerated(EnumType.STRING)).

export async function hrms(url: string): Promise<ProjectData> {
  const stats = await fetchStats(url, "HRMS_STATS_TOKEN");
  const orgs = one(stats, "orgs");
  const employees = one(stats, "employees");
  const payroll = one(stats, "payroll");
  const leave = one(stats, "leave");
  const signups = rows<{ day: string; value: unknown }>(stats, "signups");
  const plans = rows<{ label: string; value: unknown }>(stats, "plans");
  const billing = rows<{ label: string; value: unknown }>(stats, "billing");
  const employeeStatus = rows<{ label: string; value: unknown }>(stats, "employeeStatus");
  const tenantRows = rows(stats, "tenantRows");

  return {
    totalUsers: num(employees.total),
    newUsers30d: num(employees.new30),
    usersLabel: "Employees",
    tenantLabel: "Organisations",
    tenants: num(orgs.total),
    activeTenants: num(orgs.active),
    money30d: null,
    moneyAllTime: null,
    moneyLabel: null,
    kpis: [
      { label: "Currently employed", value: num(employees.employed) },
      { label: "New organisations (30d)", value: num(orgs.new30) },
      { label: "Net payroll paid by clients (30d)", value: num(payroll.net), format: "decimal", hint: `${num(payroll.runs)} payslips · client money, not platform revenue` },
      { label: "Pending leave requests", value: num(leave.pending) },
      { label: "On leave today", value: num(leave.on_leave_today) },
    ],
    signups: fillSeries(signups),
    money: [],
    breakdowns: [
      { title: "Organisations by plan", rows: plans.map((r) => ({ label: r.label, value: num(r.value) })) },
      { title: "Organisations by billing status", rows: billing.map((r) => ({ label: r.label, value: num(r.value) })) },
      { title: "Employees by status", rows: employeeStatus.map((r) => ({ label: r.label, value: num(r.value) })) },
    ],
    tenantRows: tenantRows.map((r) => ({
      id: String(r.id),
      name: String(r.name ?? "Unnamed organisation"),
      createdAt: isoOrNull(r.created_at),
      active: r.status === "ACTIVE",
      detail: [r.subscription_plan, r.billing_status, r.renewal_date ? `renews ${String(r.renewal_date).slice(0, 10)}` : null]
        .filter(Boolean)
        .join(" · "),
      metric: num(r.employees),
    })),
    tenantMetricLabel: "Employees",
    notes: [
      "HRMS organisations have a plan and billing status but no subscription amount, so there's no money figure for the platform.",
      "\"Users\" here are employee records.",
    ],
  };
}
