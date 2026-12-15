import "server-only";
import { activityDropped, rankCalls } from "../call-list";
import { formatNaira, humanize } from "../format";
import type { MonthCompare } from "../months";
import { fillSeries, isoOrNull, num } from "../series";
import { fetchCustomerStats, fetchStats, one, rows, type StatsPayload } from "../stats-api";
import type {
  CallCandidate,
  CallReason,
  Contact,
  CustomerDetail,
  LeakItem,
  ProjectData,
} from "../types";
import { CustomerNotFound } from "./errors";

// Numbers come from the inventory backend's /control/stats endpoint (ControlStatsController),
// which runs the read-only queries against its own MySQL and returns raw rows.
//
// Aviritech revenue = confirmed flutterwave_txn_verify rows (shop subscription payments).
// Shop sales (unit_cost * quantity, the same formula as the shop dashboard) are the shops'
// own money; they stay as KPIs, clearly labelled, and never count as revenue.

const TOKEN_ENV = "INVENTORY_STATS_TOKEN";
const DAY_MS = 86_400_000;
/** Ended trials older than this are left off the call list (still counted as a leak). */
const TRIAL_CALL_DAYS = 30;
const ROLE_LABEL: Record<number, string> = { 3: "Admin", 2: "Manager", 1: "Staff" };
/** Defaults the backend writes into inventory_user name columns when a part is missing. */
const NAME_PLACEHOLDERS = new Set(["no first name", "no middle name", "no last name"]);

type Row = Record<string, unknown>;

function str(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === "" ? null : text;
}

function personName(first: unknown, last: unknown): string | null {
  const parts = [str(first), str(last)].filter(
    (p): p is string => p !== null && !NAME_PLACEHOLDERS.has(p.toLowerCase()),
  );
  return parts.length ? parts.join(" ") : null;
}

/** Whole days from today (UTC) to a YYYY-MM-DD date; negative = in the past. */
function daysUntil(date: unknown, now: Date): number | null {
  const text = str(date);
  if (!text) return null;
  const [y, m, d] = text.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((Date.UTC(y, m - 1, d) - today) / DAY_MS);
}

function pair(current: unknown, previous: unknown): MonthCompare {
  return { current: num(current), previous: num(previous) };
}

/** Positive amount or null. */
function money(value: unknown): number | null {
  const n = num(value);
  return n > 0 ? n : null;
}

/** The shop's earliest admin user, falling back to the contact details on the shop itself. */
function contactOf(row: Row | undefined): Contact {
  if (!row) return { name: null, phone: null, email: null };
  return {
    name: personName(row.first_name, row.last_name) ?? str(row.shop_contact),
    phone: str(row.phone_number) ?? str(row.shop_phone),
    email: str(row.email) ?? str(row.shop_email),
  };
}

function overdue(days: number | null): string {
  if (days === null) return "";
  if (days === 0) return " · ended today";
  return days < 0 ? ` · ${-days} days ago` : ` · ends in ${days} days`;
}

export function shapeInventory(raw: StatsPayload, now: Date): ProjectData {
  const shops = one(raw, "shops");
  const users = one(raw, "users");
  const customers = one(raw, "customers");
  const products = one(raw, "products");
  const sales = one(raw, "sales");
  const signups = rows<{ day: string; value: unknown }>(raw, "signups");
  const subStatus = rows<{ label: string; value: unknown }>(raw, "subStatus");
  const subType = rows<{ label: string; value: unknown }>(raw, "subType");
  const shopType = rows<{ label: string; value: unknown }>(raw, "shopType");
  const tenantRows = rows(raw, "tenantRows");

  const revenueMonth = one(raw, "revenueMonth");
  const revenueAllTime = one(raw, "revenueAllTime");
  const revenueDaily = rows<{ day: string; value: unknown }>(raw, "revenueDaily");
  const revenueByPlan = rows<{ label: string; value: unknown }>(raw, "revenueByPlan");
  const topPayers = rows(raw, "topPayers");
  const g = one(raw, "growthMonth");
  const failedCheckouts = rows(raw, "failedCheckouts");
  const lapsed = rows(raw, "lapsed");
  const trialEnded = rows(raw, "trialEnded");
  const expiringSoon = rows(raw, "expiringSoon");
  const activityByShop = rows(raw, "activityByShop");
  const contactRows = rows(raw, "contacts");

  const contacts = new Map(contactRows.map((r) => [String(r.shop_id), r]));
  const contact = (id: string) => contactOf(contacts.get(id));
  const call = (
    id: unknown,
    name: unknown,
    reason: CallReason,
    detail: string,
    amountAtStake: number | null,
    urgencyDays: number | null,
  ): CallCandidate => {
    const customerId = String(id);
    return {
      customerId,
      name: str(name) ?? "Unnamed shop",
      reason,
      detail,
      amountAtStake,
      urgencyDays,
      contact: contact(customerId),
    };
  };

  // ---- Leaks and owes-money calls ----
  // A failed checkout has no amount (it's only stored on success), so value it at the
  // shop's plan price, or its last paid amount when no plan price is set.
  const candidates: CallCandidate[] = [];
  let failedAmount = 0;
  for (const r of failedCheckouts) {
    const amount = money(r.subscription_amount) ?? money(r.last_paid);
    failedAmount += amount ?? 0;
    const attempts = num(r.attempts);
    candidates.push(
      call(
        r.shop_id,
        r.shop_name,
        "owes",
        `Checkout not completed${amount ? ` · ${formatNaira(amount)}` : ""} · ${attempts} attempt${attempts === 1 ? "" : "s"}`,
        amount,
        null,
      ),
    );
  }

  let lapsedAmount = 0;
  for (const r of lapsed) {
    const amount = money(r.subscription_amount);
    lapsedAmount += amount ?? 0;
    const days = daysUntil(r.subscription_end_date, now);
    candidates.push(
      call(
        r.shop_id,
        r.shop_name,
        "owes",
        `${amount ? `Owes ${formatNaira(amount)}` : "Owes renewal"} · ${humanize(String(r.subscription_status))}${overdue(days)}`,
        amount,
        days,
      ),
    );
  }

  // ---- At-risk calls ----
  for (const r of expiringSoon) {
    const days = daysUntil(r.subscription_end_date, now);
    const plan = r.subscription_type === "FREE_TRIAL" ? "Trial" : "Subscription";
    candidates.push(
      call(r.shop_id, r.shop_name, "at_risk", `${plan}${days === 0 ? " ends today" : ` ends in ${days} days`}`, null, days),
    );
  }
  for (const r of trialEnded) {
    const days = daysUntil(r.subscription_end_date, now);
    if (days === null || days < -TRIAL_CALL_DAYS) continue;
    candidates.push(call(r.shop_id, r.shop_name, "at_risk", `Trial ended unpaid${overdue(days)}`, null, days));
  }
  for (const r of activityByShop) {
    const m = pair(r.cur, r.prev);
    if (activityDropped(m)) {
      candidates.push(
        call(r.shop_id, r.shop_name, "at_risk", `Sales lines down: ${m.current} vs ${m.previous} last month`, null, null),
      );
    }
  }

  // ---- Ready to grow: a free-trial shop in the top quartile of sales lines this month ----
  const busy = activityByShop.filter((r) => num(r.cur) > 0).sort((a, b) => num(b.cur) - num(a.cur));
  const topQuartile = busy.slice(0, Math.ceil(busy.length / 4));
  for (const r of topQuartile) {
    if (r.subscription_type !== "FREE_TRIAL") continue;
    candidates.push(
      call(r.shop_id, r.shop_name, "grow", `On a free trial · ${num(r.cur)} sales lines this month (top 25%)`, null, null),
    );
  }

  // One row per shop, keeping its most important reason, in call-list order.
  const callList: CallCandidate[] = rankCalls(
    candidates.map((c) => ({ ...c, project: "inventory" as const })),
    Number.POSITIVE_INFINITY,
  ).map(({ project: _project, ...c }) => c);
  const reasonByShop = new Map(callList.map((c) => [c.customerId, c.reason]));

  const leaks: LeakItem[] = [
    {
      label: "Failed checkouts (30d)",
      count: failedCheckouts.length,
      amount: failedAmount,
      customerIds: failedCheckouts.map((r) => String(r.shop_id)),
    },
    {
      label: "Lapsed subscriptions",
      count: lapsed.length,
      amount: lapsedAmount,
      customerIds: lapsed.map((r) => String(r.shop_id)),
    },
    {
      label: "Trials ended unpaid",
      count: trialEnded.length,
      amount: null,
      customerIds: trialEnded.map((r) => String(r.shop_id)),
    },
  ];

  const revenue30d = revenueDaily.reduce((sum, r) => sum + num(r.value), 0);
  const missingAmount = num(revenueAllTime.missing_amount);
  const missingShop = num(revenueAllTime.missing_shop);

  return {
    totalUsers: num(users.total),
    newUsers30d: num(users.new30),
    usersLabel: "Shop users",
    tenantLabel: "Shops",
    tenants: num(shops.total),
    activeTenants: num(shops.active),
    money30d: revenue30d,
    moneyAllTime: num(revenueAllTime.total),
    moneyLabel: "Subscription revenue",
    kpis: [
      { label: "Active shop users", value: num(users.active) },
      { label: "New shops (30d)", value: num(shops.new30) },
      { label: "Shops on free trial", value: num(shops.trial) },
      { label: "Active subscription value", value: num(shops.sub_value), format: "naira", hint: "sum of subscription_amount on ACTIVE shops" },
      { label: "Sales recorded by shops (not Aviritech revenue)", value: num(sales.last30), format: "naira", hint: "last 30 days; shops' own sales" },
      { label: "Sales lines (30d)", value: num(sales.count30) },
      { label: "Active products", value: num(products.total) },
      { label: "Customers", value: num(customers.total) },
    ],
    signups: fillSeries(signups),
    money: fillSeries(revenueDaily),
    breakdowns: [
      { title: "Shops by subscription status", rows: subStatus.map((r) => ({ label: r.label, value: num(r.value) })) },
      { title: "Shops by plan", rows: subType.map((r) => ({ label: r.label, value: num(r.value) })) },
      { title: "Shops by type", rows: shopType.map((r) => ({ label: r.label, value: num(r.value) })) },
    ],
    tenantRows: tenantRows.map((r) => {
      const id = String(r.id);
      return {
        id,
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
        revenue: num(r.revenue),
        reason: reasonByShop.get(id) ?? null,
        customerId: id,
      };
    }),
    tenantMetricLabel: "Shop sales (30d, ₦)",
    notes: [
      "Revenue is confirmed Flutterwave subscription payments (flutterwave_txn_verify), in naira.",
      `Older payment records may lack an amount or shop, so revenue undercounts${
        missingAmount || missingShop
          ? ` (${missingAmount} confirmed payments with no amount, ${missingShop} with no shop)`
          : ""
      }.`,
      "Failed checkouts undercount: abandoned checkouts that never come back from Flutterwave leave no row. A failed checkout is valued at the shop's plan price.",
      "Shop sales are the shops' own money (unit cost × quantity), shown for activity only. They are not Aviritech revenue.",
    ],
    growth: {
      newUsers: pair(g.new_users_cur, g.new_users_prev),
      newCustomers: pair(g.new_shops_cur, g.new_shops_prev),
      activeCustomers: pair(g.active_shops_cur, g.active_shops_prev),
      payingCustomers: pair(g.paying_shops_cur, g.paying_shops_prev),
    },
    revenue: {
      status: "billing",
      month: pair(revenueMonth.cur, revenueMonth.prev),
      allTime: num(revenueAllTime.total),
      daily: fillSeries(revenueDaily),
      byType: revenueByPlan.map((r) => ({ label: String(r.label), value: num(r.value) })),
      topCustomers: topPayers.map((r) => ({
        customerId: String(r.shop_id),
        name: str(r.shop_name) ?? "Unnamed shop",
        value: num(r.value),
      })),
    },
    leaks,
    failedPayments: null,
    callList,
  };
}

export async function inventory(url: string): Promise<ProjectData> {
  return shapeInventory(await fetchStats(url, TOKEN_ENV), new Date());
}

const HISTORY_TEXT: Record<string, (r: Row) => string> = {
  payment: (r) => `Paid ${formatNaira(num(r.amount))}${str(r.detail) ? ` (${str(r.detail)})` : ""}`,
  checkout_unconfirmed: () => "Checkout started but not confirmed",
  subscription_started: (r) => `Current subscription started: ${humanize(String(r.detail ?? "unknown plan"))}`,
  shop_created: () => "Shop created",
};

export async function customerInventory(url: string, id: string): Promise<CustomerDetail> {
  if (!/^[0-9]{1,18}$/.test(id)) throw new CustomerNotFound();
  const raw = await fetchCustomerStats(`${url.replace(/\/+$/, "")}/customer/${encodeURIComponent(id)}`, TOKEN_ENV);
  if (!raw) throw new CustomerNotFound();

  const shop = one(raw, "shop");
  const admin = raw.contact && typeof raw.contact === "object" && !Array.isArray(raw.contact) ? raw.contact : undefined;
  const payments = rows(raw, "payments");
  const activity = rows<{ day: string; value: unknown }>(raw, "activity");
  const users = rows(raw, "users");
  const history = rows(raw, "history");

  const planPrice = money(shop.subscription_amount);
  const paid = payments.filter((p) => num(p.confirmed) === 1);
  const endsIn = daysUntil(shop.subscription_end_date, new Date());

  return {
    id: String(shop.id),
    name: str(shop.shop_name) ?? "Unnamed shop",
    contact: contactOf({
      ...(admin ?? {}),
      shop_contact: shop.contact_name,
      shop_phone: shop.telephone,
      shop_email: shop.email,
    }),
    organisation: null,
    plan: str(shop.subscription_type),
    status: str(shop.subscription_status),
    facts: [
      { label: "Plan price", value: planPrice, format: "naira", hint: "subscription_amount" },
      {
        label: "Paid to Aviritech",
        value: paid.reduce((sum, p) => sum + num(p.amount), 0),
        format: "naira",
        hint: "confirmed payments among the latest 50 attempts",
      },
      { label: "Days to subscription end", value: endsIn, hint: "negative = already ended" },
      { label: "Sales lines (90d)", value: activity.reduce((sum, r) => sum + num(r.value), 0) },
      { label: "Users", value: users.length },
    ],
    payments: payments.map((p) => {
      const confirmed = num(p.confirmed) === 1;
      const seats = num(p.number_of_users);
      return {
        date: isoOrNull(p.time_created) ?? "",
        label: [str(p.shop_type) ?? "Subscription", seats ? `${seats} users` : null].filter(Boolean).join(" · "),
        // An unconfirmed checkout has no stored amount; show what the shop's plan costs.
        amount: confirmed ? num(p.amount) : (planPrice ?? 0),
        status: confirmed ? "paid" : "unconfirmed",
      };
    }),
    activity: fillSeries(activity, 90),
    users: users.map((u) => ({
      name: personName(u.first_name, u.last_name),
      role: ROLE_LABEL[num(u.role)] ?? null,
      email: str(u.email),
    })),
    history: history
      .map((h) => ({
        date: isoOrNull(h.happened_at) ?? "",
        text: (HISTORY_TEXT[String(h.event)] ?? (() => humanize(String(h.event))))(h),
      }))
      .slice(0, 30),
    notes: [
      "Subscription changes aren't recorded, so history shows payment attempts, the current subscription's start and when the shop was created.",
      "An unconfirmed checkout is valued at the shop's plan price; abandoned checkouts that never come back from Flutterwave leave no record.",
    ],
  };
}
