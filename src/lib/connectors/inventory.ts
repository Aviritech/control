import "server-only";
import { withMysql } from "../db/mysql";
import { fillSeries, isoOrNull, num, windowStart } from "../series";
import type { ProjectData } from "../types";

// Tables come from the inventory backend's JPA entities (snake_case naming).
// Sales value uses the same formula as the backend's own dashboard
// (SalesRepository.sumRevenueByShopId): product_history.unit_cost * sales.quantity.
const SALES_VALUE = "ph.unit_cost * s.quantity";

export async function inventory(url: string): Promise<ProjectData> {
  const since = windowStart();

  return withMysql(url, async (q) => {
    const shops = await q.one(
      `select count(*) as total,
              coalesce(sum(is_active), 0) as active,
              coalesce(sum(time_created >= ?), 0) as new30,
              coalesce(sum(subscription_type = 'FREE_TRIAL'), 0) as trial,
              coalesce(sum(case when subscription_status = 'ACTIVE' then subscription_amount end), 0) as sub_value
         from shop`,
      [since],
    );
    const users = await q.one(
      `select count(*) as total,
              coalesce(sum(time_created >= ?), 0) as new30,
              coalesce(sum(active_status = 1), 0) as active
         from inventory_user`,
      [since],
    );
    const customers = await q.one(`select count(*) as total from customer`);
    const products = await q.one(`select count(*) as total from product where is_active = 1`);
    const sales = await q.one(
      `select coalesce(sum(${SALES_VALUE}), 0) as all_time,
              coalesce(sum(case when s.time_edited >= ? then ${SALES_VALUE} end), 0) as last30,
              coalesce(sum(s.time_edited >= ?), 0) as count30
         from sales s join product_history ph on s.product_id = ph.id`,
      [since, since],
    );

    const signups = await q.rows<{ day: string; value: string }>(
      `select date_format(time_created, '%Y-%m-%d') as day, count(*) as value
         from inventory_user where time_created >= ? group by 1`,
      [since],
    );
    const moneySeries = await q.rows<{ day: string; value: string }>(
      `select date_format(s.time_edited, '%Y-%m-%d') as day, coalesce(sum(${SALES_VALUE}), 0) as value
         from sales s join product_history ph on s.product_id = ph.id
        where s.time_edited >= ?
        group by 1`,
      [since],
    );
    const subStatus = await q.rows<{ label: string; value: string }>(
      `select coalesce(subscription_status, 'NONE') as label, count(*) as value
         from shop group by 1 order by 2 desc`,
    );
    const subType = await q.rows<{ label: string; value: string }>(
      `select coalesce(subscription_type, 'NONE') as label, count(*) as value
         from shop group by 1 order by 2 desc`,
    );
    const shopType = await q.rows<{ label: string; value: string }>(
      `select coalesce(nullif(trim(shop_type), ''), 'Not set') as label, count(*) as value
         from shop group by 1 order by 2 desc limit 10`,
    );
    const tenantRows = await q.rows(
      // is_active is BIT(1), which mysql2 returns as a Buffer; compare in SQL to get 0/1.
      `select sh.id, sh.shop_name, sh.shop_type, (sh.is_active = 1) as is_active, sh.subscription_type,
              sh.subscription_status, sh.subscription_end_date, sh.time_created,
              coalesce(sv.value, 0) as sales30,
              coalesce(u.n, 0) as users
         from shop sh
         left join (
           select s.shop_id, sum(${SALES_VALUE}) as value
             from sales s join product_history ph on s.product_id = ph.id
            where s.time_edited >= ?
            group by s.shop_id
         ) sv on sv.shop_id = sh.id
         left join (select shop_id, count(*) as n from inventory_user group by shop_id) u on u.shop_id = sh.id
        order by sales30 desc, sh.time_created desc
        limit 100`,
      [since],
    );

    return {
      totalUsers: num(users.total),
      newUsers30d: num(users.new30),
      usersLabel: "Shop users",
      tenantLabel: "Shops",
      tenants: num(shops.total),
      activeTenants: num(shops.active),
      money30d: num(sales.last30),
      moneyAllTime: num(sales.all_time),
      moneyLabel: "Sales recorded by shops",
      kpis: [
        { label: "Active shop users", value: num(users.active) },
        { label: "New shops (30d)", value: num(shops.new30) },
        { label: "Shops on free trial", value: num(shops.trial) },
        { label: "Active subscription value", value: num(shops.sub_value), format: "naira", hint: "sum of subscription_amount on ACTIVE shops" },
        { label: "Sales lines (30d)", value: num(sales.count30) },
        { label: "Active products", value: num(products.total) },
        { label: "Customers", value: num(customers.total) },
      ],
      signups: fillSeries(signups),
      money: fillSeries(moneySeries),
      breakdowns: [
        { title: "Shops by subscription status", rows: subStatus.map((r) => ({ label: r.label, value: num(r.value) })) },
        { title: "Shops by plan", rows: subType.map((r) => ({ label: r.label, value: num(r.value) })) },
        { title: "Shops by type", rows: shopType.map((r) => ({ label: r.label, value: num(r.value) })) },
      ],
      tenantRows: tenantRows.map((r) => ({
        id: String(r.id),
        name: String(r.shop_name ?? "Unnamed shop"),
        createdAt: isoOrNull(r.time_created),
        active: num(r.is_active) === 1,
        detail: [
          r.shop_type,
          r.subscription_type,
          r.subscription_status,
          r.subscription_end_date ? `ends ${String(r.subscription_end_date).slice(0, 10)}` : null,
          `${num(r.users)} users`,
        ]
          .filter(Boolean)
          .join(" · "),
        metric: num(r.sales30),
      })),
      tenantMetricLabel: "Sales (30d, ₦)",
      notes: [
        "Sales value is shops' own sales, computed the same way as the shop dashboard (unit cost × quantity). It is not platform revenue.",
        "Inventory stores money as plain numbers with no currency; they're shown as naira.",
      ],
    };
  });
}
