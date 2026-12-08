import "server-only";
import { withPostgres } from "../db/postgres";
import { fillSeries, isoOrNull, num, windowStart } from "../series";
import type { ProjectData } from "../types";

// Mirrors artisan hub's src/lib/credit-packs.ts. credit_transactions stores the
// number of credits bought, not the naira paid, so purchases are priced by pack
// size. Keep this in sync if the packs change.
const CREDIT_PACKS = [
  { credits: 5, amountNaira: 3500 },
  { credits: 20, amountNaira: 12000 },
  { credits: 50, amountNaira: 28000 },
];
const PACK_PRICE_SQL = `case credits ${CREDIT_PACKS.map(
  (p) => `when ${p.credits} then ${p.amountNaira}`,
).join(" ")} else null end`;

export async function artisanHub(url: string): Promise<ProjectData> {
  const since = windowStart();

  return withPostgres(url, async (q) => {
    const users = await q.one(
      `select count(*) as total,
              count(*) filter (where created_at >= $1) as new30,
              count(*) filter (where role = 'artisan') as artisans,
              count(*) filter (where role = 'customer') as customers
         from profiles`,
      [since],
    );
    const artisans = await q.one(
      `select count(*) as total,
              count(*) filter (where is_available) as available,
              count(*) filter (where id_verified) as verified
         from artisan_profiles`,
    );
    const bookings = await q.one(
      `select count(*) as total,
              count(*) filter (where created_at >= $1) as new30,
              count(*) filter (where status = 'completed') as completed
         from bookings`,
      [since],
    );
    const reviews = await q.one(
      `select count(*) as total, coalesce(avg(rating), 0) as avg from reviews`,
    );
    const pendingVerifications = await q.one(
      `select count(*) as n from id_verification_requests where status = 'pending'`,
    );
    const money = await q.one(
      `select coalesce(sum(${PACK_PRICE_SQL}), 0) as all_time,
              coalesce(sum(${PACK_PRICE_SQL}) filter (where created_at >= $1), 0) as last30,
              count(*) filter (where ${PACK_PRICE_SQL} is null) as unpriced
         from credit_transactions
        where type = 'purchase'`,
      [since],
    );

    const signups = await q.rows<{ day: string; value: string }>(
      `select to_char(created_at, 'YYYY-MM-DD') as day, count(*) as value
         from profiles where created_at >= $1 group by 1`,
      [since],
    );
    const moneySeries = await q.rows<{ day: string; value: string }>(
      `select to_char(created_at, 'YYYY-MM-DD') as day, coalesce(sum(${PACK_PRICE_SQL}), 0) as value
         from credit_transactions
        where type = 'purchase' and created_at >= $1
        group by 1`,
      [since],
    );
    const bookingStatus = await q.rows<{ label: string; value: string }>(
      `select status::text as label, count(*) as value from bookings group by 1 order by 2 desc`,
    );
    const categories = await q.rows<{ label: string; value: string }>(
      `select c.name as label, count(*) as value
         from artisan_profiles a join categories c on c.id = a.category_id
        group by 1 order by 2 desc limit 10`,
    );
    const cities = await q.rows<{ label: string; value: string }>(
      `select coalesce(nullif(trim(city), ''), 'Not set') as label, count(*) as value
         from artisan_profiles group by 1 order by 2 desc limit 10`,
    );
    const tenantRows = await q.rows(
      `select a.profile_id as id,
              coalesce(nullif(a.business_name, ''), p.full_name) as name,
              a.created_at, a.is_available, a.id_verified, a.city, a.credit_balance,
              c.name as category,
              (select count(*) from bookings b
                where b.artisan_profile_id = a.profile_id and b.created_at >= $1) as bookings30
         from artisan_profiles a
         join profiles p on p.id = a.profile_id
         left join categories c on c.id = a.category_id
        order by bookings30 desc, a.created_at desc
        limit 100`,
      [since],
    );

    const unpriced = num(money.unpriced);
    const notes = [
      "Money is credit-pack purchases, priced from the pack sizes in artisan hub's credit-packs.ts (the database stores credits, not naira).",
    ];
    if (unpriced > 0) {
      notes.push(
        `${unpriced} purchase(s) don't match a known pack size and are left out of the money totals.`,
      );
    }

    return {
      totalUsers: num(users.total),
      newUsers30d: num(users.new30),
      usersLabel: "Profiles",
      tenantLabel: "Artisans",
      tenants: num(artisans.total),
      activeTenants: num(artisans.available),
      money30d: num(money.last30),
      moneyAllTime: num(money.all_time),
      moneyLabel: "Credit purchases",
      kpis: [
        { label: "Customers", value: num(users.customers) },
        { label: "Artisans", value: num(users.artisans) },
        { label: "ID-verified artisans", value: num(artisans.verified) },
        { label: "Pending ID verifications", value: num(pendingVerifications.n) },
        { label: "Bookings (30d)", value: num(bookings.new30) },
        { label: "Bookings (all time)", value: num(bookings.total) },
        { label: "Completed bookings", value: num(bookings.completed) },
        { label: "Average rating", value: num(reviews.avg), format: "decimal", hint: `${num(reviews.total)} reviews` },
      ],
      signups: fillSeries(signups),
      money: fillSeries(moneySeries),
      breakdowns: [
        { title: "Bookings by status", rows: bookingStatus.map((r) => ({ label: r.label, value: num(r.value) })) },
        { title: "Artisans by category", rows: categories.map((r) => ({ label: r.label, value: num(r.value) })) },
        { title: "Artisans by city", rows: cities.map((r) => ({ label: r.label, value: num(r.value) })) },
      ],
      tenantRows: tenantRows.map((r) => ({
        id: String(r.id),
        name: String(r.name ?? "Unnamed artisan"),
        createdAt: isoOrNull(r.created_at),
        active: Boolean(r.is_available),
        detail: [r.category, r.city, r.id_verified ? "verified" : "unverified", `${num(r.credit_balance)} credits`]
          .filter(Boolean)
          .join(" · "),
        metric: num(r.bookings30),
      })),
      tenantMetricLabel: "Bookings (30d)",
      notes,
    };
  });
}
