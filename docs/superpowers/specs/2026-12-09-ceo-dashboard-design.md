# CEO dashboard: growth, who to call, money

Date: 2026-12-09
Status: awaiting approval

## Why

aviri-control is Aviritech's read-only super-admin dashboard over six products
(Artisan Hub, Aviri Team, EST, HRMS, Inventory, PropTech). Today it shows a few
headline numbers per product. The CEO wants to open it and answer three questions:

1. **Is the business growing?**
2. **Which customers should I call?**
3. **Where is our money coming from, and where is it leaking?**

There should be an overview that answers all three at a glance, and the CEO should
be able to click in to see more: product → customer.

"Money" means **what Aviritech itself earns**: subscriptions, platform fees and
commissions, and pack sales. It does **not** mean money flowing through a product, such
as rent to landlords, estate dues, shops' own sales or client payroll.

## Goals

- An overview page with three sections: **Growing?**, **Who to call**, **Money**
  (money in plus money leaking), covering all six products.
- Every headline number compares **this month with last month** (calendar months,
  UTC), with a clear up or down marker and a trend line. Keep the existing "last 30
  days" figures only where they're still useful.
- **Who to call**: one ranked list across all products. Each row gives the customer,
  the product, a **reason**, and the **contact details** (name, phone, email) of the
  customer's owner or admin. Reasons:
  - **At risk**: activity dropped month over month, a subscription expires or a
    trial ends within the next 7 days, or a subscription has expired or been suspended.
  - **Owes money**: unpaid or overdue invoices, a past-due billing status, a
    failed or abandoned payment in the last 30 days.
  - **Ready to grow**: heavily used but on a free or lowest plan, or on a trial
    with high activity.
- A **customer page** for any customer (estate, shop, organisation, artisan, room,
  and so on): contact details, plan and subscription state, payments to Aviritech,
  activity over time, users, and recent history. Opened from the call list, product
  pages and All tenants.
- **Product pages** get richer: revenue for that product, leaks, the call list
  filtered to that product, and more breakdowns from the data listed below.
- **Design refresh** with a **Calm / Command** switch in the sidebar:
  - **Calm**: light, roomy, fewer charts. This is today's look, refined.
  - **Command**: dark, compact, with extra charts shown inline (for example,
    revenue by product as bars).
  - Both modes show the same data on the same pages. The choice is remembered per
    browser (cookie or localStorage) and applied before the first render, so the
    page doesn't flash.
  - Mockups of both directions are in `.superpowers/brainstorm/` (overview-direction.html,
    options A and B). Treat them as direction, not pixel specs.

## Non-goals

- Building billing into HRMS, EST or Aviri Team (it's planned, but outside this work).
- Fixing product bugs found along the way (see "Found along the way").
- Writing anything to any product. aviri-control stays strictly read-only.
- Long-term history beyond what the products keep. The existing daily
  `metric_snapshots` keeps feeding the long-term trend chart, and nothing more.
- Estimating revenue nobody has paid. No price lists for unpriced plans.

## Anti-goals (it fails if…)

- It shows a number that looks like Aviritech's revenue but is really
  pass-through money.
- A product that doesn't bill yet shows **₦0** and looks like it's failing. It must
  say **"Not billing yet"**.
- The call list is noise: dozens of rows with no clear reason, or reasons the CEO
  can't act on.
- Contact details or other personal data leak to anyone outside
  `SUPER_ADMIN_EMAILS`, or into logs, error messages or the snapshot table.
- One slow or broken product breaks the overview. The existing behaviour, where each
  product fails independently, must stay.

## Constraints

- **Stack**: Next.js 16 App Router, React 19, Tailwind 4, Recharts, Supabase auth,
  deployed on Vercel. The connectors live in `src/lib/connectors/`. Data is cached for 5
  minutes per product with tag-based refresh (`src/lib/data.ts`).
- **Read-only access**: Postgres projects (Artisan Hub, EST, PropTech) use the
  read-only role from `db/readonly/*.postgres.sql`. New tables or columns need new
  `grant select` lines **and** RLS policies in those scripts, and the user has to re-run
  them. Aviri Team (MongoDB) uses a read-any-database user.
- **HRMS and Inventory** are read only through the Spring endpoints
  (`ControlStatsController`, `X-Control-Token`; see README). These endpoints are
  **not deployed yet**, so they can change freely now. Both backends run Spring Boot
  2.6 on Java 11 with MySQL/MariaDB 11.4, and the timestamps they store are UTC.
  Each new query goes into the Java controller. The caller must never send SQL or
  free-form filters; the only parameter allowed is a numeric customer ID.
- Personal data is shown only to signed-in super admins and must never be cached
  anywhere public. The Next.js data cache is per-deployment and server-side, which
  is fine. Don't put contact details in `metric_snapshots`.
- Each connector must stay within its 25-second timeout. Queries should use indexed
  columns where they can, and every list needs a limit.

## Approaches considered

- **A. Extend the live connectors (chosen).** Each connector, and each Java
  endpoint, gets queries for revenue, leaks, call candidates and contact details.
  The overview combines them. Month-over-month comparisons are calculated live from
  the products' own timestamps. Customer pages run a per-customer query when opened.
  The data stays fresh (the 5-minute cache) and there's no second copy of
  personal data.
- **B. Copy into aviri-control's own database on a schedule.** Gives fast pages,
  search across products, and history kept for good. Rejected for now: it means a
  second copy of all personal data to secure, the data goes stale between copies
  (Vercel's free plan runs crons only once a day), and it's a lot more to build. It
  can be added on top of A later.
- **Ruled out:** changing the products themselves (it's out of scope).

## Data: what each product contributes

### Money in (Aviritech revenue)

| Product | Source | Filter | Date | Notes |
|---|---|---|---|---|
| Inventory | `flutterwave_txn_verify.amount` | `confirmed_verify = true` | `time_created` | Naira, NGN only. Older rows may have NULL amount or shop_id, which undercounts; mention this in a note. Per shop via `shop_id`. |
| PropTech | `Payment.amount` | `status='SUCCESS'` and (`purpose` in `LEASE_CONTRACT_GENERATION`, `PROPERTY_ACTIVATION`, or (`purpose='SERVICE_PAYMENT'` with description prefixes: "Property sale listing submission fee", "LandVault verification and certification fee", "Lease contract generation fee for inspection")) | `updatedAt` | Plus `InspectionFeeAllocation.platformAmount` (the platform's share of inspection fees). Exclude RENT, UTILITY_BILL, PROPERTY_PURCHASE, INVESTMENT and INSPECTION gross. Check `currency`: count only NGN in naira totals, and list other currencies separately if any exist. Description matching is fragile; keep the prefixes in one constant. Schema: `Proptech--Mono-repo/Smart-Property-/server/prisma/schema.prisma`. |
| Artisan Hub | `credit_transactions` | `type='purchase'` | `created_at` | No amount column; price each row by `credits` using `CREDIT_PACKS` (5 = ₦3,500, 20 = ₦12,000, 50 = ₦28,000). This already exists in the connector. |
| HRMS | none | n/a | n/a | **Not billing yet.** Show organisations by plan and paid vs free counts as the base future revenue will come from. |
| EST | none | n/a | n/a | **Not billing yet** (billing per residence is planned). Show residences per estate as the future billing base. |
| Aviri Team | none | n/a | n/a | **Not billing yet** (plans per organisation are planned). Show teams/rooms and users. There's no organisation model yet. |

The revenue breakdowns: by product, by type within a product (for example, PropTech
fee types or Inventory plan), and top customers by what they paid Aviritech.

### Money leaking

| Product | Signal |
|---|---|
| Inventory | `flutterwave_txn_verify.confirmed_verify = false` (failed or abandoned checkout, with amount); `shop.subscription_status` in EXPIRED, PENDING_PAYMENT, SUSPENDED; `FREE_TRIAL` with `subscription_end_date < today` (trial ended unpaid). Value at risk = that shop's last paid amount, or its plan price from `subscription_amount`. |
| PropTech | `Payment` with revenue purposes and status PENDING (older than 24 hours), FAILED or CANCELLED; `Invoice` not SUCCESS and past `dueDate`; `Refund`. |
| EST | `transactions.status` in `pending` (older than 24 hours) or `failed`. This is residents' money, not Aviritech's, so show it as **failed payments** (a product-health and customer-pain signal), **not** in the leaking ₦ total. |
| HRMS | `billing_status` in PAST_DUE or CANCELED; `renewal_date < today`. Count only; there's no amount. |
| Artisan Hub | No stored signal (failed checkouts leave no row). Show "not tracked". |
| Aviri Team | n/a |

The leaking total in ₦ includes only Aviritech money (Inventory and PropTech). Every
leak links to the customer it belongs to.

### Growth

**Comparison rule (designer's call):** "this month vs last month" means **month to date
vs the same number of days last month** (for example 1–9 December vs 1–9 November).
Comparing a partial month with a whole one would show nearly everything as "down"
and flood the call list. The same rule is used for activity-dropped checks.

Per product, this month vs last month: new users, new customers (tenants), active
customers, and paying customers where that applies (Inventory: shops with an ACTIVE
paid subscription; PropTech: customers with a fee payment this month; Artisan Hub:
artisans who bought a pack this month). Keep daily series for the charts.

### Customers and contacts

A "customer" is the product's tenant: estate (EST), shop (Inventory), organisation
(HRMS), artisan (Artisan Hub) and room or team (Aviri Team).

**PropTech (decided by the user): whoever paid is the customer.** A PropTech
customer is a `User` who has paid Aviritech a fee (`Payment.payerId`) or who has a
revenue-purpose payment or `Invoice.customerId` (for leaks). If they belong to one,
show their organisation alongside. Their contact details are their own. This means all
PropTech revenue is attributed to someone, and the person contacted about a failed
payment is the person who made it. The customer page id is the user id.
`InspectionFeeAllocation.platformAmount` is attributed to the payer of the
inspection payment it came from. The PropTech tenant list on All tenants shows
organisations, as it does today, plus paying users. For each one,
work out the **primary contact**: the owner or admin user's name, phone and email,
taken from the product's own user/profile table. The builder finds the right
relationship in each schema (for example the estate admin profile, the shop's admin
`inventory_user`, the organisation's admin employee or user, or the room owner). If a
product has no clear owner, use the earliest admin-role user and note that.

Activity signal for "activity dropped" and "heavy use": pick one per product that
reflects real use, such as gate entries per estate, sales lines per shop, active
employees or payroll runs per organisation, bookings per artisan, leases or payments
per PropTech organisation, or completed tasks or daily logs per room. Compare this
month with last month.

### Call-list rules per product (designer's calls)

- **HRMS:** plan and billing fields are set by hand, and HRMS doesn't bill yet, so
  they **don't create call reasons**. HRMS organisations go on the call list only
  for **At risk: activity dropped**. Their plan and billing status still appear on
  the customer and product pages. Revisit once HRMS billing ships.
- **EST:** failed resident payments **don't put an estate on the call list**. They
  are residents' money, and they would crowd out rows about Aviritech's own money.
  They appear on the EST product page and the estate's customer page as failed
  payments. Estates go on the call list only for **At risk: activity dropped**.
- **Inventory failed checkouts:** a `flutterwave_txn_verify` row is saved before
  verification, and `amount` is only filled in on success. Value a failure at the
  shop's plan price (`subscription_amount`). Ignore an unconfirmed row if the shop
  has a confirmed payment after it. Abandoned checkouts that never come back from
  Flutterwave leave no row, so add a note that this signal undercounts.

## Pages

- **Overview** (`/`): the Growing? / Who to call / Money sections. Products that
  aren't reporting stay listed at the top, as they are today.
- **Product** (`/projects/[key]`): today's content plus revenue, leaks, the
  product's call list, and richer breakdowns.
- **Customer** (new, `/projects/[key]/customers/[id]`): everything listed under
  Goals. Fetched when opened, cached for 5 minutes per customer, and refreshable.
- **All tenants** (`/tenants`): rows link to the customer page. Add revenue-to-Aviritech
  and call-reason columns where they're available.
- **Sidebar**: the Calm / Command switch.

## Java endpoints (HRMS, Inventory)

- Extend `GET /…/control/stats` with the new revenue, leak, growth, contact and
  call-candidate queries.
- Add `GET /…/control/stats/customer/{id}`, which takes a numeric id (validate it,
  return 400 otherwise) and runs fixed per-customer queries. Same token check, same
  read-only transaction, same 404-when-unconfigured behaviour.
- The TypeScript side keeps all formatting and ranking. Java returns raw rows only.

## Found along the way (separate work, not in scope)

- Inventory: `calculateSubscriptionAmount` ignores the billing period, so
  BI_WEEKLY and ANNUAL cost the same.
- EST: levy money collected for estates lands in Aviritech's Flutterwave
  balance, and there's no payout logic.
- PropTech: the airtime-to-cash fee is calculated but never stored, so it can't
  be reported.

## Left to the builder

- The exact ranking within the call list (for example owes-money first, then
  at-risk, then grow; and within each group by ₦ at stake, then urgency), plus a
  sensible cap (around 50 on the overview, with the full list on product pages).
- Exact thresholds ("activity dropped" = down 50% or more month over month with
  at least a minimum base; "heavy use" per product).
- Chart choices, spacing and component structure for the two modes, following
  the existing tokens in `globals.css` and the dataviz rules already used.
- Exact SQL and Mongo queries and indexes. Grants and RLS lines needed in
  `db/readonly/*.postgres.sql`.
- How the theme switch is stored (a cookie, so the server can render the right
  theme, is preferred).
