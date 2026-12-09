import "server-only";
import { fillSeries, isoOrNull, num } from "../series";
import { fetchStats, one, rows } from "../stats-api";
import type { ProjectData } from "../types";

// Numbers come from the inventory backend's /control/stats endpoint (ControlStatsController),
// which runs the read-only queries against its own MySQL. Sales value uses the same formula
// as the backend's own dashboard (SalesRepository.sumRevenueByShopId): unit_cost * quantity.

export async function inventory(url: string): Promise<ProjectData> {
  const stats = await fetchStats(url, "INVENTORY_STATS_TOKEN");
  const shops = one(stats, "shops");
  const users = one(stats, "users");
  const customers = one(stats, "customers");
  const products = one(stats, "products");
  const sales = one(stats, "sales");
  const signups = rows<{ day: string; value: unknown }>(stats, "signups");
  const moneySeries = rows<{ day: string; value: unknown }>(stats, "moneySeries");
  const subStatus = rows<{ label: string; value: unknown }>(stats, "subStatus");
  const subType = rows<{ label: string; value: unknown }>(stats, "subType");
  const shopType = rows<{ label: string; value: unknown }>(stats, "shopType");
  const tenantRows = rows(stats, "tenantRows");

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
}
