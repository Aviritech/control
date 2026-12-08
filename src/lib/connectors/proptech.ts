import "server-only";
import { withPostgres } from "../db/postgres";
import { fillSeries, isoOrNull, num, windowStart } from "../series";
import type { ProjectData } from "../types";

// Prisma tables keep their model names and camelCase columns, so every
// identifier is quoted. "createdAt" is timestamp(3) without time zone, stored as UTC.

export async function proptech(url: string): Promise<ProjectData> {
  const since = windowStart();

  return withPostgres(url, async (q) => {
    const users = await q.one(
      `select count(*) as total,
              count(*) filter (where "createdAt" >= $1) as new30,
              count(*) filter (where status = 'ACTIVE' and "isActive") as active
         from "User"`,
      [since],
    );
    const orgs = await q.one(
      `select count(*) as total, count(*) filter (where "isActive") as active from "Organization"`,
    );
    const properties = await q.one(
      `select count(*) as total,
              count(*) filter (where published) as published,
              count(*) filter (where "createdAt" >= $1) as new30
         from "Property"`,
      [since],
    );
    const leases = await q.one(`select count(*) as active from "Lease" where status = 'ACTIVE'`);
    const invoices = await q.one(
      `select coalesce(sum(balance), 0) as outstanding,
              count(*) filter (where status = 'OVERDUE'
                                  or (status in ('PENDING', 'PARTIALLY_PAID') and "dueDate" < now())) as overdue
         from "RentInvoice"
        where status in ('PENDING', 'PARTIALLY_PAID', 'OVERDUE')`,
    );
    const money = await q.one(
      `select coalesce(sum(amount), 0) as all_time,
              coalesce(sum(amount) filter (where "createdAt" >= $1), 0) as last30,
              count(*) filter (where "createdAt" >= $1) as count30
         from "Payment"
        where status = 'SUCCESS' and currency = 'NGN'`,
      [since],
    );

    const signups = await q.rows<{ day: string; value: string }>(
      `select to_char("createdAt", 'YYYY-MM-DD') as day, count(*) as value
         from "User" where "createdAt" >= $1 group by 1`,
      [since],
    );
    const moneySeries = await q.rows<{ day: string; value: string }>(
      `select to_char("createdAt", 'YYYY-MM-DD') as day, coalesce(sum(amount), 0) as value
         from "Payment"
        where status = 'SUCCESS' and currency = 'NGN' and "createdAt" >= $1
        group by 1`,
      [since],
    );
    const roles = await q.rows<{ label: string; value: string }>(
      `select r.name as label, count(distinct ur."userId") as value
         from "UserRole" ur join "Role" r on r.id = ur."roleId"
        group by 1 order by 2 desc`,
    );
    const propertyStatus = await q.rows<{ label: string; value: string }>(
      `select status::text as label, count(*) as value from "Property" group by 1 order by 2 desc`,
    );
    const paymentPurpose = await q.rows<{ label: string; value: string }>(
      `select purpose::text as label, coalesce(sum(amount), 0) as value
         from "Payment"
        where status = 'SUCCESS' and currency = 'NGN' and "createdAt" >= $1
        group by 1 order by 2 desc`,
      [since],
    );
    const tenantRows = await q.rows(
      `select o.id, o.name, o.type::text as type, o."isActive", o."createdAt",
              (select count(*) from "User" u where u."organizationId" = o.id) as users,
              (select count(*) from "Property" p where p."organizationId" = o.id) as properties
         from "Organization" o
        order by properties desc, o."createdAt" desc
        limit 100`,
    );

    return {
      totalUsers: num(users.total),
      newUsers30d: num(users.new30),
      usersLabel: "Users",
      tenantLabel: "Organisations",
      tenants: num(orgs.total),
      activeTenants: num(orgs.active),
      money30d: num(money.last30),
      moneyAllTime: num(money.all_time),
      moneyLabel: "Successful payments",
      kpis: [
        { label: "Active users", value: num(users.active) },
        { label: "Properties", value: num(properties.total) },
        { label: "Published properties", value: num(properties.published) },
        { label: "New properties (30d)", value: num(properties.new30) },
        { label: "Active leases", value: num(leases.active) },
        { label: "Outstanding rent", value: num(invoices.outstanding), format: "naira" },
        { label: "Overdue rent invoices", value: num(invoices.overdue) },
        { label: "Payments (30d)", value: num(money.count30) },
      ],
      signups: fillSeries(signups),
      money: fillSeries(moneySeries),
      breakdowns: [
        { title: "Users by role", rows: roles.map((r) => ({ label: r.label, value: num(r.value) })) },
        { title: "Properties by status", rows: propertyStatus.map((r) => ({ label: r.label, value: num(r.value) })) },
        { title: "Payments by purpose (30d, ₦)", rows: paymentPurpose.map((r) => ({ label: r.label, value: num(r.value) })) },
      ],
      tenantRows: tenantRows.map((r) => ({
        id: String(r.id),
        name: String(r.name ?? "Unnamed organisation"),
        createdAt: isoOrNull(r.createdAt),
        active: Boolean(r.isActive),
        detail: `${String(r.type ?? "").toLowerCase().replace(/_/g, " ")} · ${num(r.users)} users`,
        metric: num(r.properties),
      })),
      tenantMetricLabel: "Properties",
      notes: ["Money counts NGN payments with status SUCCESS only."],
    };
  });
}
