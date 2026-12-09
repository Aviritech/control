# CEO Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn aviri-control into a CEO dashboard. It answers three questions: is the business growing, who should I call, and where does Aviritech's money come from and leak. The CEO clicks from the overview into product pages and then customer pages, and can switch between a Calm and a Command theme.

**Architecture:** Each connector is split in two:
- a query part that runs read-only SQL or Mongo queries, or calls the Spring stats endpoint;
- a pure `shape…(raw, now)` part that builds `ProjectData`. The shape part is unit-tested with fixture rows.

New pure modules handle month windows and call-list ranking. Customer pages use a new per-customer connector function, `customer…(url, id)`, cached for 5 minutes. The HRMS and Inventory Spring `ControlStatsController`s gain the new queries and a `/customer/{id}` route.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind 4, Recharts, `pg`, `mongodb`, and Vitest (new, for the pure modules). The backends are Spring Boot 2.6 on Java 11 with JUnit 5 and Mockito (from `spring-boot-starter-test`).

**Spec:** `docs/superpowers/specs/2026-12-09-ceo-dashboard-design.md`. Read it first. It holds the per-product revenue and leak tables this plan refers to as "spec §Money in" and "spec §Money leaking".

## Global Constraints

- **Read-only, always.** Never write to a product. New Postgres tables need `grant select` and an RLS `create policy … using (true)` line in `db/readonly/<product>.postgres.sql`.
- **"Money" means Aviritech revenue only.** Pass-through money must never be counted in revenue: rent, estate dues, shop sales, payroll, residents' bill payments.
- **HRMS, EST and Aviri Team** show **"Not billing yet"**, never ₦0.
- **Month comparison:** month to date vs the same number of days last month, in UTC. If last month is shorter, cap the day at last month's final day.
- **Call reasons and labels:** `owes` = "Owes money", `at_risk` = "At risk", `grow` = "Ready to grow". The overview list is capped at 50.
- **Call-list rules:**
  - HRMS and EST create only `at_risk` (activity dropped).
  - EST failed resident payments never create call rows.
  - A PropTech customer is the paying `User` (`Payment.payerId`), with their organisation shown alongside.
- **Personal data** (names, phones, emails) is shown only to `requireAdmin()` callers. It must never appear in `metric_snapshots`, error strings or `console.error` output.
- **Java endpoints:** they accept no SQL or filters. The only input is a numeric `{id}`. Keep the same `X-Control-Token` check and the 404 when no token is configured. Queries run inside `@Transactional(readOnly = true)` with a 15-second query timeout.
- **Connector timeout:** each connector stays within the existing 25-second timeout. Every list query has a `limit`.

## Review Focus

1. **Month edges.** On the 1st of a month, and on the 31st when last month had 30 days or fewer, the comparison must neither crash nor divide by zero. When previous = 0, show "new" instead of "+∞%". *(Task 1 tests.)*
2. **No contact on file.** A customer whose owner has no phone or email shows "No contact on file", not blank cells or a crash. *(Task 3 test, Task 11 page.)*
3. **Bad or unknown customer id in the URL.** It must give a 404 page, not a 500. A non-numeric id on HRMS or Inventory makes Java return 400. *(Tasks 4, 5 Java tests; Task 10 test.)*
4. **One product down.** If one product is erroring or unconfigured, the overview's call list and money still render from the others. Errors and "Not billing yet" look different. *(Task 12 test.)*
5. **Personal data must not leak into snapshots or errors.** The `saveSnapshots` payload has no contact fields, and a connector error message never includes row data. *(Task 2 test.)*

---

## File structure

| File | Responsibility |
|---|---|
| `src/lib/months.ts` (new) | Month-to-date windows and month-over-month comparison |
| `src/lib/call-list.ts` (new) | Activity-drop rule, call ranking and cap |
| `src/lib/types.ts` (modify) | New `ProjectData` fields, `CustomerDetail`, `CallCandidate` and others |
| `src/lib/connectors/<product>.ts` (modify ×6) | Query part, pure `shape<Product>()`, and `customer<Product>()` |
| `src/lib/connectors/index.ts` (modify) | Registry, plus `fetchCustomer()` |
| `src/lib/data.ts` (modify) | Cached `getCustomer()` |
| `src/lib/theme.ts` (new) | Theme cookie read/write |
| `src/components/ceo.tsx` (new) | `Delta`, `RevenueStatus`, `CallTable`, `ContactCell`, `LeakList` |
| `src/components/theme-switch.tsx` (new) | Calm/Command toggle |
| `src/app/(dashboard)/page.tsx` (rewrite) | Overview |
| `src/app/(dashboard)/projects/[key]/page.tsx` (modify) | Product page |
| `src/app/(dashboard)/projects/[key]/customers/[id]/page.tsx` (new) | Customer page |
| `src/app/(dashboard)/tenants/page.tsx` (modify) | Links and new columns |
| `…/HRMS/hrms/…/controller/ControlStatsController.java` (modify) and its test (new) | HRMS endpoint |
| `…/INVENTORY/aviritechinventory/…/controller/ControlStatsController.java` (modify) and its test (new) | Inventory endpoint |
| `db/readonly/{artisan-hub,est,proptech}.postgres.sql` (modify) | New grants and policies |

Shape-function tests sit next to their code: `src/lib/**/*.test.ts`.

---

### Task 1: Test runner and month windows

**Files:**
- Modify: `package.json` (add `vitest` as a dev dependency and `"test": "vitest run"`)
- Create: `vitest.config.ts` (node environment, alias `@` → `src`, and alias `server-only` to an empty module so connector shape functions can be imported)
- Create: `src/lib/months.ts`, `src/lib/months.test.ts`

**Interfaces:**
- Produces:
  - `type MonthWindows = { currentStart: Date; currentEnd: Date; previousStart: Date; previousEnd: Date }`. All are UTC; `*End` is exclusive.
  - `monthWindows(now: Date): MonthWindows`
  - `type MonthCompare = { current: number; previous: number }`
  - `compare(c: MonthCompare): { pct: number | null; direction: "up" | "down" | "flat" | "new" }`

- [ ] **Step 1: Write the failing tests** in `months.test.ts`:
  - `monthWindows(new Date("2026-12-09T15:00Z"))` gives `currentStart` 2026-12-01T00:00Z, `currentEnd` 2026-12-10T00:00Z, `previousStart` 2026-11-01T00:00Z, `previousEnd` 2026-11-10T00:00Z.
  - On `2026-03-31T10:00Z`, `previousEnd` is 2026-03-01T00:00Z (all of February, capped) and `currentEnd` is 2026-04-01T00:00Z.
  - On `2026-01-01T00:30Z`, the previous window is 2025-12-01 to 2025-12-02.
  - `compare({current: 12, previous: 10})` gives `{pct: 20, direction: "up"}`.
  - `compare({current: 5, previous: 0})` gives `{pct: null, direction: "new"}`.
  - `compare({current: 0, previous: 0})` gives `{pct: 0, direction: "flat"}`.
  - `compare({current: 4, previous: 8})` gives `{pct: -50, direction: "down"}`.
- [ ] **Step 2:** Run `npm test -- months`. Expected: FAIL (the module is missing).
- [ ] **Step 3:** Implement `src/lib/months.ts`. Round `pct` to 1 decimal place.
- [ ] **Step 4:** Run `npm test -- months`. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -m "Add month-to-date windows and comparison"`

### Task 2: Types and call-list ranking

**Files:**
- Modify: `src/lib/types.ts`
- Create: `src/lib/call-list.ts`, `src/lib/call-list.test.ts`
- Modify: `src/lib/snapshots.ts`. Keep it writing only the existing numeric columns. `money_30d` and `money_all_time` now hold Aviritech revenue and are null when not billing. Add one line to the README later (Task 13).

**Interfaces:**
- Produces (in `types.ts`, added to the existing types):
```ts
export type Contact = { name: string | null; phone: string | null; email: string | null };
export type CallReason = "owes" | "at_risk" | "grow";
export type CallCandidate = {
  customerId: string; name: string; reason: CallReason;
  detail: string;               // e.g. "Owes ₦180,000 · 45 days overdue"
  amountAtStake: number | null; // naira, Aviritech money only
  urgencyDays: number | null;   // days until expiry/trial end; negative = overdue
  contact: Contact;
};
export type Revenue =
  | { status: "billing"; month: MonthCompare; allTime: number; daily: DailyPoint[];
      byType: { label: string; value: number }[];
      topCustomers: { customerId: string; name: string; value: number }[] }
  | { status: "not_billing"; base: Breakdown };   // e.g. organisations by plan
export type LeakItem = { label: string; count: number; amount: number | null; customerIds: string[] };
export type Growth = { newUsers: MonthCompare; newCustomers: MonthCompare;
                       activeCustomers: MonthCompare; payingCustomers: MonthCompare | null };
// ProjectData gains: growth: Growth; revenue: Revenue; leaks: LeakItem[];
//                    failedPayments: LeakItem | null; callList: CallCandidate[];
// The existing money30d/moneyAllTime/moneyLabel/money now mean Aviritech revenue (null when not_billing).
// TenantRow gains: revenue: number | null; reason: CallReason | null.
export type CustomerDetail = {
  id: string; name: string; contact: Contact; organisation: string | null;
  plan: string | null; status: string | null;
  facts: Kpi[];
  payments: { date: string; label: string; amount: number; status: string }[]; // Aviritech payments; newest first, max 50
  activity: DailyPoint[];                  // daily activity over the last 90 days
  users: { name: string | null; role: string | null; email: string | null }[]; // max 50
  history: { date: string; text: string }[];                                     // newest first, max 30
  notes: string[];
};
```
- Produces (in `call-list.ts`):
  - `activityDropped(m: MonthCompare, minBase = 5): boolean`. True when `previous >= minBase` and `current <= previous * 0.5`.
  - `type RankedCall = CallCandidate & { project: ProjectKey }`
  - `rankCalls(rows: RankedCall[], cap = 50): RankedCall[]`. Order:
    1. by reason: owes, then at_risk, then grow;
    2. then `amountAtStake` descending, with nulls last;
    3. then `urgencyDays` ascending, with nulls last;
    4. then `name`.

    A `customerId` + `project` pair appears once, keeping its highest-ranked reason.
  - `REASON_LABEL: Record<CallReason, string>`

- [ ] **Step 1: Write the failing tests** in `call-list.test.ts`:
  - `activityDropped({current: 4, previous: 10})` → true.
  - `activityDropped({current: 6, previous: 10})` → false.
  - `activityDropped({current: 0, previous: 3})` → false (below the base).
  - `rankCalls` puts an `owes` row ahead of an `at_risk` row with a bigger amount.
  - Within `owes`, ₦180k comes before ₦20k.
  - A duplicate customer with both `grow` and `owes` keeps only `owes`.
  - The cap of 2 on 3 rows returns 2.
  - **Review focus 5:** add `snapshots.test.ts`, which mocks the Supabase client and checks that the rows `saveSnapshots` passes to `upsert` have exactly the columns of the `metric_snapshots` migration and no `contact` or `callList` key.
- [ ] **Step 2:** Run `npm test -- call-list snapshots`. Expected: FAIL.
- [ ] **Step 3:** Add the types, implement `call-list.ts`, and adjust `snapshots.ts` if needed.
- [ ] **Step 4:** Run `npm test`. Expected: PASS. `npx tsc --noEmit` will now fail in the connectors because the new fields are missing. That is expected until Tasks 4–9. Temporarily add the new `ProjectData` fields as optional (`?`), then make them required in Task 12.
- [ ] **Step 5:** Commit: `git commit -m "Add CEO dashboard types and call ranking"`

### Task 3: Theme switch and shared CEO components

**Files:**
- Create: `src/lib/theme.ts`, `src/components/theme-switch.tsx`, `src/components/ceo.tsx`, `src/components/ceo.test.tsx` (Vitest with `@testing-library/react` and the `jsdom` environment for this file only)
- Modify: `src/app/layout.tsx`, `src/app/globals.css`, `src/app/(dashboard)/layout.tsx` (put the switch in the sidebar above the user email)

**Interfaces:**
- Produces:
  - `type Theme = "calm" | "command"`
  - `getTheme(): Promise<Theme>`: reads the `theme` cookie in a server component; the default is `"calm"`.
  - `setTheme(t: Theme)`: a server action that sets the cookie for 1 year (`sameSite: lax`, path `/`).
  - `<ThemeSwitch current={Theme} />`
  - `<Delta value={MonthCompare} />`
  - `<RevenueStatus revenue={Revenue} />`: shows "Not billing yet" plus the base breakdown when not billing.
  - `<ContactCell contact={Contact} />`: renders `tel:` and `mailto:` links, or "No contact on file".
  - `<CallTable rows={RankedCall[]} showProject={boolean} />`: rows link to `/projects/[project]/customers/[customerId]`.
  - `<LeakList items={LeakItem[]} />`

- [ ] **Step 1: Write the failing tests** in `ceo.test.tsx`:
  - `Delta` with `{12, 10}` renders "▲ 20%".
  - `Delta` with `{5, 0}` renders "new".
  - `ContactCell` with all nulls renders "No contact on file".
  - `ContactCell` with phone "0803…" renders a link with `href="tel:0803…"`.
  - `RevenueStatus` with `not_billing` renders "Not billing yet" and never "₦0".
- [ ] **Step 2:** Run `npm test -- ceo`. Expected: FAIL.
- [ ] **Step 3:** Implement. Theme behaviour:
  - The root layout sets `<html data-theme={theme}>`, so there's no flash on load.
  - `globals.css` replaces the `prefers-color-scheme` block with `[data-theme="command"]`, which uses today's dark token values plus a density variable, `--pad`: `1.25rem` in calm, `0.75rem` in command. Cards use `var(--pad)`.
  - Charts that are command-only (revenue-by-product bars on the overview) render only when `theme === "command"`.
  - Follow the mockups in `.superpowers/brainstorm/*/content/overview-direction.html`, options A and B.
- [ ] **Step 4:** Run `npm test` and `npm run build`. Expected: PASS, and the build compiles. Check by hand with `npm run dev`: toggling switches the look, and the choice survives a reload.
- [ ] **Step 5:** Commit: `git commit -m "Add Calm/Command theme switch and CEO components"`

### Task 4: Inventory: Java endpoint, connector and customer

**Files:**
- Modify: `C:/Users/Eaais/Documents/AVIRI/INVENTORY/aviritechinventory/src/main/java/com/myminervahub/aviritechinvnmgr/controller/ControlStatsController.java`
- Create: `…/aviritechinventory/src/test/java/com/myminervahub/aviritechinvnmgr/controller/ControlStatsControllerTest.java`
- Modify: `src/lib/connectors/inventory.ts`
- Create: `src/lib/connectors/inventory.test.ts`, plus `src/lib/connectors/fixtures/inventory.json` (a sample stats payload)

**Interfaces:**
- Java:
  - Add a package-private constructor `ControlStatsController(JdbcTemplate jdbc, String token)` for tests. The public constructor delegates to it.
  - Add `GET /control/stats/customer/{id}`:
    - an id that doesn't match `^[0-9]{1,18}$` gives 400;
    - an unknown shop gives 404;
    - otherwise it returns a JSON map.
  - Add keys to `GET /control/stats`, each a list or single row:
    - `revenueMonth` (current and previous MTD sums of confirmed `flutterwave_txn_verify.amount`)
    - `revenueAllTime`
    - `revenueDaily`
    - `revenueByPlan` (by `shop_type`)
    - `topPayers` (shop id, name, sum; limit 10)
    - `growthMonth` (new users, new shops, active shops and paying shops for both windows)
    - `failedCheckouts`: unconfirmed rows with no later confirmed row for the same shop, in the last 30 days, with shop id and `subscription_amount`
    - `lapsed`: `subscription_status` in EXPIRED, PENDING_PAYMENT, SUSPENDED, with end date and amount
    - `trialEnded`: `FREE_TRIAL` with `subscription_end_date < curdate()`
    - `expiringSoon`: active or trial, ending within 7 days
    - `activityByShop`: sales lines per shop for both windows
    - `contacts`: per shop, the earliest-created admin `inventory_user` (name, phone, email). Read the `InventoryUser` and `Shop` entities for the column names, and the role column for admin.

    Java computes the window boundaries the same way as `monthWindows` (UTC).
  - The customer route returns: `shop`, `contact`, `payments` (all `flutterwave_txn_verify` rows for the shop, newest first, limit 50), `activity` (daily sales lines for the last 90 days), `users` (limit 50) and `history` (subscription changes if they're recorded; otherwise payments plus shop creation).
- TS:
  - `shapeInventory(raw: StatsPayload, now: Date): ProjectData`
  - `customerInventory(url: string, id: string): Promise<CustomerDetail>`. It throws `CustomerNotFound` (from Task 10; define the class in `src/lib/connectors/errors.ts` here if Task 10 isn't done yet) on 404 or 400.
  - Call reasons:
    - `owes`: a failed checkout or lapsed subscription. Amount = `subscription_amount`.
    - `at_risk`: expiring within 7 days, a trial ended, or `activityDropped`. Urgency = days to end.
    - `grow`: a `FREE_TRIAL` shop in the top quartile of sales lines this month.
  - `failedPayments` = null (the failed checkouts are already in `leaks`).

- [ ] **Step 1: Write the failing Java tests** (JUnit 5, Mockito `JdbcTemplate`):
  - `statsReturns404WhenTokenUnset`
  - `statsReturns401OnWrongToken`
  - `customerReturns400OnNonNumericId` (`"1 or 1=1"`)
  - `customerReturns404WhenShopMissing` (the mock returns an empty list)
- [ ] **Step 2:** Run `./mvnw -q test -Dtest=ControlStatsControllerTest` in the Inventory backend. Expected: FAIL.
- [ ] **Step 3:** Implement the Java changes. Run the test again. Expected: PASS. Also run `./mvnw -q -o compile`.
- [ ] **Step 4: Write the failing TS tests** in `inventory.test.ts`, using the fixture:
  - `revenue.status === "billing"`, and `revenue.month` equals the fixture's sums.
  - A lapsed shop with `subscription_amount` 15000 becomes an `owes` call with `amountAtStake` 15000.
  - A shop with an unconfirmed row followed by a confirmed one is **not** in `failedCheckouts`. This is filtered in SQL; the fixture reflects the SQL output, so assert the connector doesn't add it back.
  - `money30d` comes from revenue, not sales.
  - The notes include the undercount note.
- [ ] **Step 5:** Implement `shapeInventory` and `customerInventory`. Keep the existing sales figures as KPIs labelled "Sales recorded by shops (not Aviritech revenue)". Run `npm test -- inventory`. Expected: PASS.
- [ ] **Step 6:** Commit in both repos. In aviri-control: `git commit -m "Inventory: revenue, leaks, call list, customer page data"`. In the Inventory backend, add only the two controller files: `git add <controller> <test> && git commit -m "Control stats: revenue, leaks, customer route"`.

### Task 5: HRMS: Java endpoint, connector and customer

Same structure as Task 4.

**Files:**
- `C:/Users/Eaais/Documents/AVIRI/HRMS/hrms/src/main/java/com/myminervahub/hrms/controller/ControlStatsController.java`, plus a test at `…/hrms/src/test/java/com/myminervahub/hrms/controller/ControlStatsControllerTest.java`
- `src/lib/connectors/hrms.ts`, `hrms.test.ts`, `fixtures/hrms.json`

**Interfaces:**
- Java route: `GET /api/control/stats/customer/{id}`. Add `SecurityConfig` permit for `/api/control/stats/**` (replacing the exact-path permit).
- New stats keys:
  - `growthMonth` (new employees, new organisations, active organisations, both windows)
  - `planBase` (organisations by plan, plus paid vs free counts)
  - `activityByOrg`: per organisation for both windows, using payroll rows + leave requests + new employees as the activity count
  - `contacts`: per organisation, its admin employee (name, phone, email). Find the admin role in `Employee`/`User` entities, `OrganizationService` and `PlatformAdminInitializer`. Select only those columns.
- Customer route: `organization`, `contact`, `facts` (employees, companies, payroll runs this month), `activity` (90 days), `users` (employees: name, role/title, email; limit 50), `history` (recent payroll and leave events).
- TS: `shapeHrms(raw, now)` gives `revenue = { status: "not_billing", base: <organisations by plan> }`, `leaks = []`, `failedPayments = null`, and `callList` of `at_risk` rows from `activityDropped` only. Also `customerHrms(url, id)`.

- [ ] **Step 1:** Write failing Java tests, the same four as Task 4 with `organization` in place of shop.
- [ ] **Step 2:** Run `./mvnw -q test -Dtest=ControlStatsControllerTest`. Expected: FAIL. Then implement, run again, and expect PASS.
- [ ] **Step 3: Write failing TS tests:**
  - `revenue.status === "not_billing"`;
  - an organisation with a `PAST_DUE` billing status creates **no** call row;
  - an organisation whose activity went from 10 to 3 creates one `at_risk` row.
- [ ] **Step 4:** Implement. Run `npm test -- hrms`. Expected: PASS.
- [ ] **Step 5:** Commit in both repos (HRMS: add only the controller, its test and `SecurityConfig.java`).

### Task 6: PropTech connector and customer

**Files:**
- Modify: `src/lib/connectors/proptech.ts`, `db/readonly/proptech.postgres.sql`
- Create: `src/lib/connectors/proptech.test.ts`

**Interfaces:**
- `PROPTECH_FEE_DESCRIPTION_PREFIXES` (exported const), with the three prefixes from spec §Money in.
- `PROPTECH_FEE_PURPOSES = ["LEASE_CONTRACT_GENERATION", "PROPERTY_ACTIVATION"]`
- `queryProptech(q: PgQuery, w: MonthWindows): Promise<ProptechRaw>`
- `shapeProptech(raw: ProptechRaw, now: Date): ProjectData`. `ProptechRaw` is a plain object of row arrays, defined in this file.
- `customerProptech(url, id)`. The id is a `User.id`; validate it with `^[A-Za-z0-9_-]{1,64}$`, otherwise throw `CustomerNotFound`.

Rules:
- Revenue = `SUCCESS` payments matching the purposes or the description prefixes, plus `InspectionFeeAllocation.platformAmount` (attributed to the payer of its inspection payment).
- Use NGN only in the naira totals. If any other currency exists, add a note that lists it.
- `owes` = revenue-purpose payments PENDING for more than 24h, or FAILED/CANCELLED in the last 30 days, plus overdue `Invoice` rows with `customerId`. Amount = the payment amount.
- `at_risk` = a payer whose fee payments dropped (`activityDropped` on count).
- `grow` = users with 3 or more properties listed and no LandVault fee paid.
- The tenant list keeps organisations and adds paying users with `revenue`.

Grants: add `select` and policies for `"InspectionFeeAllocation"`, `"Invoice"`, `"Refund"` and `"FlutterwaveTransaction"`, plus any other table these queries read. Check each table's RLS state the same way the existing script comments do.

- [ ] **Step 1: Write failing tests** for `shapeProptech`, using fixture rows:
  - a RENT payment is excluded from revenue;
  - a `SERVICE_PAYMENT` with "LandVault verification and certification fee: x" is included;
  - a USD fee is excluded from `revenue.month` and a note mentions USD;
  - a FAILED lease-contract payment becomes an `owes` call for its payer, showing the payer's organisation in `detail`.
- [ ] **Step 2:** Run `npm test -- proptech`. Expected: FAIL. Then implement and expect PASS.
- [ ] **Step 3:** Commit: `git commit -m "PropTech: Aviritech fees, leaks, payer customers"`

### Task 7: Artisan Hub connector and customer

**Files:** `src/lib/connectors/artisan-hub.ts`, `artisan-hub.test.ts`, `db/readonly/artisan-hub.postgres.sql`

**Interfaces:**
- `queryArtisanHub(q, w)` and `shapeArtisanHub(raw, now)`. Revenue comes from `credit_transactions` `type='purchase'`, priced with the existing `CREDIT_PACKS`.
- `customerArtisanHub(url, id)`. The id is the artisan profile id (uuid; validate it).
- Leaks: one `LeakItem` with the label "Failed checkouts: not tracked by Artisan Hub", count 0 and amount null.
- Calls:
  - `at_risk` = bookings dropped (`activityDropped`), or credits balance 0 with bookings last month;
  - `grow` = most-booked artisans who have never bought a pack.
  - Contact = the artisan's profile phone and email.
- Grants: `artisan_services`, `portfolio_images` (count only), and any table the queries use that isn't granted yet.

- [ ] **Step 1: Write failing tests:**
  - a `spend` row is not revenue;
  - a `purchase` of 20 credits = ₦12,000;
  - an artisan with 0 credits and 6 bookings last month becomes `at_risk`.
- [ ] **Step 2:** Implement until `npm test -- artisan-hub` passes.
- [ ] **Step 3:** Commit.

### Task 8: EST connector and customer

**Files:** `src/lib/connectors/est.ts`, `est.test.ts`, `db/readonly/est.postgres.sql`

**Interfaces:**
- `queryEst(q, w)`, `shapeEst(raw, now)` and `customerEst(url, id)` (estate uuid).
- `revenue = { status: "not_billing", base: residences per estate }`. The builder works out how residences are counted from `profiles` (resident role + unit/address field) and documents it in `notes`.
- `failedPayments` = residents' failed or >24h pending `transactions` (count and amount). It is never added to `leaks` and never creates call rows.
- Calls: only `at_risk`, from `activityDropped` on gate entries (`visitor_logs`) per estate.
- Contact = the estate admin profile (find the admin role and estate link in `profiles`).
- Today's resident-payment money figures move to KPIs labelled "Paid by residents (not Aviritech revenue)".

- [ ] **Step 1: Write failing tests:**
  - `revenue.status === "not_billing"`;
  - 5 failed transactions produce `failedPayments.count === 5`, while `callList` and `leaks` are empty;
  - gate entries that went from 40 to 10 produce one `at_risk` row.
- [ ] **Step 2:** Implement until `npm test -- est` passes.
- [ ] **Step 3:** Commit.

### Task 9: Aviri Team connector and customer

**Files:** `src/lib/connectors/aviri-team.ts`, `aviri-team.test.ts`

**Interfaces:**
- `queryAviriTeam(db, w)`, `shapeAviriTeam(raw, now)`, and `customerAviriTeam(url, id)`, where id is a Room ObjectId; validate `^[a-f0-9]{24}$`.
- A customer is a Room. `revenue = not_billing`, with base = rooms by member count.
- Calls: `at_risk` only, from `activityDropped` on completed tasks plus daily logs per room.
- Contact = the room owner's `User` (name, email; and phone if the model has one).

- [ ] **Step 1: Write failing tests:**
  - not billing;
  - a room going from 20 activities to 5 is `at_risk`, with the owner's email as contact.
- [ ] **Step 2:** Implement until `npm test -- aviri-team` passes.
- [ ] **Step 3:** Commit.

### Task 10: Customer data plumbing

**Files:** `src/lib/connectors/errors.ts` (create, if Task 4 didn't), `src/lib/connectors/index.ts`, `src/lib/data.ts`, `src/lib/connectors/index.test.ts`

**Interfaces:**
- `class CustomerNotFound extends Error`
- `fetchCustomer(key: ProjectKey, id: string): Promise<CustomerDetail | null>`. It returns `null` on `CustomerNotFound`, throws other errors after `describeError`, and has a 25-second timeout.
- `getCustomer(key, id)`: calls `requireAdmin()` and caches with `unstable_cache` under `["customer-v1", key, id]` with `revalidate: CACHE_SECONDS` and tags `["customers", \`customer:${key}:${id}\`]`. It never caches errors (use the same pattern as `cachedReports`).
- Bump the report cache key to `"project-report-v2"`, since the shape changed.

- [ ] **Step 1: Write a failing test:** `fetchCustomer("inventory", "abc")` resolves to `null` when the connector throws `CustomerNotFound`. Mock the connector module.
- [ ] **Step 2:** Implement until `npm test -- index` passes.
- [ ] **Step 3:** Commit.

### Task 11: Customer page

**Files:** `src/app/(dashboard)/projects/[key]/customers/[id]/page.tsx`. Also update `src/app/(dashboard)/actions.ts` so the refresh action can revalidate `customer:${key}:${id}`.

**Interfaces:**
- Consumes `getCustomer` and the components from Task 3.
- An unknown project key or `null` gives `notFound()`.

**Layout:** a header (name, product, organisation, plan/status badge, Refresh); a contact card using `ContactCell`; a facts row; payments to Aviritech (a table, or "No payments to Aviritech" / "Not billing yet"); a 90-day activity chart; a users table; history.

- [ ] **Step 1:** Implement the page. Run `npm run build`. Expected: it compiles.
- [ ] **Step 2: Manual check** with `npm run dev` and `.env.local` set:
  - open a customer from each configured product;
  - `/projects/inventory/customers/abc` shows the 404 page;
  - a customer with no contact shows "No contact on file".
- [ ] **Step 3:** Commit.

### Task 12: Overview, product page and tenants

**Files:** `src/app/(dashboard)/page.tsx`, `projects/[key]/page.tsx`, `tenants/page.tsx`, `src/app/(dashboard)/overview.test.ts`. Make the new `ProjectData` fields required in `types.ts`.

**Interfaces:**
- `buildOverview(reports: ProjectReport[]): { growth: Growth; revenue: { month: MonthCompare; byProduct: { key: ProjectKey; value: number }[]; notBilling: ProjectKey[] }; leaking: { amount: number; items: (LeakItem & { project: ProjectKey })[] }; calls: RankedCall[] }`. A pure function in `src/lib/overview.ts`; the page renders its result.

**The three pages:**
- **Overview:**
  - Growing? — `Delta`s and sparklines;
  - Money — revenue month with `Delta`, a revenue-by-product list, "Not billing yet" product chips, and the leaking ₦ total plus `LeakList`;
  - Who to call — `CallTable`, capped at 50.

  Keep the not-reporting banner and the users-over-time snapshot chart. Command mode adds the revenue-by-product bar chart.
- **Product page:** today's content, plus `RevenueStatus`, leaks (and failed payments for EST), and the product's full call list (uncapped, `showProject={false}`).
- **Tenants:** names link to the customer page; add a "Revenue to Aviritech" column and a reason chip.

- [ ] **Step 1: Write failing tests** for `buildOverview`:
  - **review focus 4:** with one report `status:"error"` and one `"unconfigured"`, it still returns calls and revenue from the OK reports;
  - `notBilling` lists HRMS, EST and Aviri Team when their revenue is not billing;
  - `leaking.amount` excludes EST `failedPayments`.
- [ ] **Step 2:** Implement until `npm test -- overview` passes. Then run `npm run build` and expect it to compile.
- [ ] **Step 3: Manual check in both themes:** the overview reads clearly at 1280px and 390px wide, every call row opens its customer page, and Refresh works.
- [ ] **Step 4:** Commit.

### Task 13: Docs and final verification

**Files:** `README.md`, `.env.example` (no new variables expected; confirm)

- [ ] **Step 1:** Update the README:
  - the pages (overview sections, customer page, theme switch);
  - "money = Aviritech revenue" and the per-product table;
  - "re-run the updated `db/readonly/*.postgres.sql` scripts";
  - the new Java routes;
  - the snapshot `money_*` meaning change;
  - "Found along the way" items, linked to the spec.
- [ ] **Step 2:** Run `npm test && npm run lint && npm run build`, `./mvnw -q test` in both backends, and `git status` in all three repos. Expected: everything passes. Only the intended files have changed, and the backends' pre-existing uncommitted files are untouched.
- [ ] **Step 3:** Commit: `git commit -m "Document CEO dashboard"`
