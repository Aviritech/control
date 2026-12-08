import "server-only";
import { withMysql } from "../db/mysql";
import { fillSeries, isoOrNull, num, windowStart } from "../series";
import type { ProjectData } from "../types";

// Tables come from HRMS's JPA entities (Spring's default snake_case naming).
// Enums are stored as strings (@Enumerated(EnumType.STRING)).

export async function hrms(url: string): Promise<ProjectData> {
  const since = windowStart();

  return withMysql(url, async (q) => {
    const orgs = await q.one(
      `select count(*) as total,
              coalesce(sum(status = 'ACTIVE'), 0) as active,
              coalesce(sum(created_at >= ?), 0) as new30
         from organizations`,
      [since],
    );
    const employees = await q.one(
      `select count(*) as total,
              coalesce(sum(created_at >= ?), 0) as new30,
              coalesce(sum(status in ('ACTIVE', 'PROBATION', 'ON_LEAVE')), 0) as employed
         from employees`,
      [since],
    );
    const payroll = await q.one(
      `select coalesce(sum(net_salary), 0) as net, count(*) as runs
         from payroll where status = 'PAID' and payment_date >= ?`,
      [since],
    );
    const leave = await q.one(
      `select coalesce(sum(status = 'PENDING'), 0) as pending,
              coalesce(sum(status = 'APPROVED' and start_date <= curdate() and end_date >= curdate()), 0) as on_leave_today
         from leave_requests`,
    );

    const signups = await q.rows<{ day: string; value: string }>(
      `select date_format(created_at, '%Y-%m-%d') as day, count(*) as value
         from employees where created_at >= ? group by 1`,
      [since],
    );
    const plans = await q.rows<{ label: string; value: string }>(
      `select coalesce(subscription_plan, 'NONE') as label, count(*) as value
         from organizations group by 1 order by 2 desc`,
    );
    const billing = await q.rows<{ label: string; value: string }>(
      `select coalesce(billing_status, 'NONE') as label, count(*) as value
         from organizations group by 1 order by 2 desc`,
    );
    const employeeStatus = await q.rows<{ label: string; value: string }>(
      `select coalesce(status, 'UNKNOWN') as label, count(*) as value
         from employees group by 1 order by 2 desc`,
    );
    const tenantRows = await q.rows(
      `select o.id, o.name, o.status, o.subscription_plan, o.billing_status, o.renewal_date, o.created_at,
              coalesce(e.n, 0) as employees
         from organizations o
         left join (
           select c.organization_id, count(*) as n
             from employees emp join company c on c.id = emp.company_id
            group by c.organization_id
         ) e on e.organization_id = o.id
        order by employees desc, o.created_at desc
        limit 100`,
    );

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
  });
}
