import "server-only";
import { withPostgres } from "../db/postgres";
import { fillSeries, isoOrNull, num, windowStart } from "../series";
import type { ProjectData } from "../types";

export async function est(url: string): Promise<ProjectData> {
  const since = windowStart();

  return withPostgres(url, async (q) => {
    const users = await q.one(
      `select count(*) as total,
              count(*) filter (where created_at >= $1) as new30,
              count(*) filter (where is_active) as active
         from profiles`,
      [since],
    );
    const estates = await q.one(
      `select count(*) as total,
              (select count(distinct estate_id) from visitor_logs where created_at >= $1) as active
         from estates`,
      [since],
    );
    const money = await q.one(
      `select coalesce(sum(amount), 0) as all_time,
              coalesce(sum(amount) filter (where created_at >= $1), 0) as last30,
              count(*) filter (where created_at >= $1) as count30
         from transactions
        where status = 'success' and coalesce(currency, 'NGN') = 'NGN'`,
      [since],
    );
    const failed = await q.one(
      `select count(*) as n from transactions where status = 'failed' and created_at >= $1`,
      [since],
    );
    const gate = await q.one(
      `select count(*) filter (where action = 'entry') as entries,
              count(*) filter (where action = 'exit') as exits
         from visitor_logs where created_at >= $1`,
      [since],
    );
    const codes = await q.one(
      `select count(*) as n from access_codes
        where is_active and (expires_at is null or expires_at > now())`,
    );

    const signups = await q.rows<{ day: string; value: string }>(
      `select to_char(created_at, 'YYYY-MM-DD') as day, count(*) as value
         from profiles where created_at >= $1 group by 1`,
      [since],
    );
    const moneySeries = await q.rows<{ day: string; value: string }>(
      `select to_char(created_at, 'YYYY-MM-DD') as day, coalesce(sum(amount), 0) as value
         from transactions
        where status = 'success' and coalesce(currency, 'NGN') = 'NGN' and created_at >= $1
        group by 1`,
      [since],
    );
    const roles = await q.rows<{ label: string; value: string }>(
      `select coalesce(role, 'unknown') as label, count(*) as value from profiles group by 1 order by 2 desc`,
    );
    const billTypes = await q.rows<{ label: string; value: string }>(
      `select coalesce(type, 'other') as label, coalesce(sum(amount), 0) as value
         from transactions
        where status = 'success' and created_at >= $1
        group by 1 order by 2 desc`,
      [since],
    );
    const tenantRows = await q.rows(
      `select e.id, e.name, e.created_at,
              (select count(*) from profiles p where p.estate_id = e.id and p.role = 'resident') as residents,
              (select count(*) from visitor_logs v
                where v.estate_id = e.id and v.action = 'entry' and v.created_at >= $1) as entries30,
              (select coalesce(sum(t.amount), 0) from transactions t
                where t.estate_id = e.id and t.status = 'success' and t.created_at >= $1) as money30
         from estates e
        order by entries30 desc, e.created_at desc
        limit 100`,
      [since],
    );

    return {
      totalUsers: num(users.total),
      newUsers30d: num(users.new30),
      usersLabel: "Profiles",
      tenantLabel: "Estates",
      tenants: num(estates.total),
      activeTenants: num(estates.active),
      money30d: num(money.last30),
      moneyAllTime: num(money.all_time),
      moneyLabel: "Successful bill payments",
      kpis: [
        { label: "Active profiles", value: num(users.active) },
        { label: "Gate entries (30d)", value: num(gate.entries) },
        { label: "Gate exits (30d)", value: num(gate.exits) },
        { label: "Live access codes", value: num(codes.n) },
        { label: "Payments (30d)", value: num(money.count30) },
        { label: "Failed payments (30d)", value: num(failed.n) },
      ],
      signups: fillSeries(signups),
      money: fillSeries(moneySeries),
      breakdowns: [
        { title: "Profiles by role", rows: roles.map((r) => ({ label: r.label, value: num(r.value) })) },
        { title: "Payments by bill type (30d, ₦)", rows: billTypes.map((r) => ({ label: r.label, value: num(r.value) })) },
      ],
      tenantRows: tenantRows.map((r) => ({
        id: String(r.id),
        name: String(r.name ?? "Unnamed estate"),
        createdAt: isoOrNull(r.created_at),
        active: num(r.entries30) > 0,
        detail: `${num(r.residents)} resident${num(r.residents) === 1 ? "" : "s"} · ₦${num(r.money30).toLocaleString("en-NG")} paid (30d)`,
        metric: num(r.entries30),
      })),
      tenantMetricLabel: "Gate entries (30d)",
      notes: ["An estate counts as active if it logged at least one gate entry or exit in the last 30 days."],
    };
  });
}
