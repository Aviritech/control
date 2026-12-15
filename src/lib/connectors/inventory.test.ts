import { afterEach, describe, expect, it, vi } from "vitest";
import type { StatsPayload } from "../stats-api";
import { CustomerNotFound } from "./errors";
import fixture from "./fixtures/inventory.json";
import { customerInventory, shapeInventory } from "./inventory";

const NOW = new Date("2026-12-10T12:00:00Z");
const raw = fixture as unknown as StatsPayload;
const data = shapeInventory(raw, NOW);

describe("shapeInventory", () => {
  it("reports billing revenue with the fixture's month sums", () => {
    expect(data.revenue?.status).toBe("billing");
    if (data.revenue?.status !== "billing") throw new Error("not billing");
    expect(data.revenue.month).toEqual({ current: 35000, previous: 25000 });
    expect(data.revenue.allTime).toBe(95000);
    expect(data.revenue.byType[0]).toEqual({ label: "Inventory", value: 80000 });
    expect(data.revenue.topCustomers[0]).toEqual({ customerId: "1", name: "Mama Put Stores", value: 45000 });
  });

  it("makes a lapsed ₦15,000 shop an owes call worth 15000", () => {
    const call = data.callList?.find((c) => c.customerId === "2");
    expect(call?.reason).toBe("owes");
    expect(call?.amountAtStake).toBe(15000);
    expect(call?.urgencyDays).toBe(-20);
    // No admin user on file: falls back to the shop's own contact details.
    expect(call?.contact).toEqual({ name: "Bayo Ade", phone: "08030000002", email: "shop2@example.com" });
  });

  it("values a failed checkout at the shop's subscription_amount", () => {
    const call = data.callList?.find((c) => c.customerId === "5");
    expect(call?.reason).toBe("owes");
    expect(call?.amountAtStake).toBe(25000);
    const leak = data.leaks?.find((l) => l.label.startsWith("Failed checkouts"));
    expect(leak).toMatchObject({ count: 1, amount: 25000, customerIds: ["5"] });
  });

  it("doesn't add back a shop whose unconfirmed checkout was followed by a confirmed one", () => {
    // Shop 3 retried and paid, so the SQL left it out of failedCheckouts.
    const owes = data.callList?.filter((c) => c.reason === "owes").map((c) => c.customerId);
    expect(owes).not.toContain("3");
    for (const leak of data.leaks ?? []) expect(leak.customerIds).not.toContain("3");
    // It still shows up for its own reason: sales lines fell from 20 to 4.
    expect(data.callList?.find((c) => c.customerId === "3")?.reason).toBe("at_risk");
  });

  it("takes money30d from revenue, not shop sales", () => {
    expect(data.money30d).toBe(45000);
    expect(data.moneyAllTime).toBe(95000);
    expect(data.money30d).not.toBe(750000);
    const salesKpi = data.kpis.find((k) => k.label === "Sales recorded by shops (not Aviritech revenue)");
    expect(salesKpi?.value).toBe(750000);
  });

  it("includes the undercount note", () => {
    expect(data.notes.some((n) => /undercount/i.test(n) && /checkout/i.test(n))).toBe(true);
  });

  it("puts failed checkouts in leaks, not failedPayments", () => {
    expect(data.failedPayments).toBeNull();
  });

  it("flags expiring, ended-trial and growing shops", () => {
    const byId = new Map(data.callList?.map((c) => [c.customerId, c]));
    expect(byId.get("1")).toMatchObject({ reason: "at_risk", urgencyDays: 3 });
    expect(byId.get("6")).toMatchObject({ reason: "at_risk", urgencyDays: -9 });
    expect(byId.get("4")?.reason).toBe("grow");
    expect(byId.get("1")?.contact).toEqual({ name: "Ada Obi", phone: "08031111111", email: "ada@example.com" });
  });

  it("builds growth from both windows", () => {
    expect(data.growth).toEqual({
      newUsers: { current: 3, previous: 5 },
      newCustomers: { current: 1, previous: 1 },
      activeCustomers: { current: 3, previous: 4 },
      payingCustomers: { current: 2, previous: 2 },
    });
  });

  it("links tenant rows to the shop's customer page", () => {
    const row = data.tenantRows.find((r) => r.id === "2");
    expect(row).toMatchObject({ customerId: "2", revenue: 15000, reason: "owes" });
  });
});

describe("customerInventory", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("throws CustomerNotFound for a non-numeric id without calling the backend", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("INVENTORY_STATS_TOKEN", "t");
    await expect(customerInventory("https://x/control/stats", "1 or 1=1")).rejects.toBeInstanceOf(CustomerNotFound);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws CustomerNotFound on a 404", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    vi.stubEnv("INVENTORY_STATS_TOKEN", "t");
    await expect(customerInventory("https://x/control/stats", "42")).rejects.toBeInstanceOf(CustomerNotFound);
  });

  it("shapes the customer payload", async () => {
    const body = {
      shop: {
        id: 2, shop_name: "Lapsed Ltd", subscription_type: "MONTHLY", subscription_status: "EXPIRED",
        subscription_amount: 15000, subscription_end_date: "2026-11-20", time_created: "2026-02-01T10:00:00Z",
        contact_name: "Bayo Ade", telephone: "08030000002", email: "shop2@example.com",
      },
      contact: null,
      payments: [
        { id: 9, time_created: "2026-11-25T10:00:00Z", amount: null, confirmed: 0, shop_type: null, number_of_users: 0 },
        { id: 8, time_created: "2026-10-20T10:00:00Z", amount: 15000, confirmed: 1, shop_type: "Inventory", number_of_users: 2 },
      ],
      activity: [],
      users: [{ first_name: "Bayo", last_name: "No Last Name", email: "b@example.com", role: 3, active_status: 1 }],
      history: [{ happened_at: "2026-10-20T10:00:00Z", event: "payment", amount: 15000, detail: "Inventory" }],
    };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(body));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("INVENTORY_STATS_TOKEN", "t");

    const c = await customerInventory("https://x/control/stats/", "2");
    expect(fetchMock.mock.calls[0][0]).toBe("https://x/control/stats/customer/2");
    expect(c.name).toBe("Lapsed Ltd");
    expect(c.contact).toEqual({ name: "Bayo Ade", phone: "08030000002", email: "shop2@example.com" });
    expect(c.payments[0]).toMatchObject({ amount: 15000, status: "unconfirmed" });
    expect(c.payments[1]).toMatchObject({ amount: 15000, status: "paid" });
    expect(c.users[0]).toEqual({ name: "Bayo", role: "Admin", email: "b@example.com" });
    expect(c.history[0].text).toContain("₦15,000");
    expect(c.activity).toHaveLength(90);
  });
});
