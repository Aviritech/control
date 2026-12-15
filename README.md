# Aviri Control

Super admin analytics across six Aviritech projects, all in one place:

| Project | Database | What it reports |
|---|---|---|
| Artisan Hub | Supabase Postgres | Profiles, artisans, bookings, reviews, credit-pack purchases (₦) |
| Aviri Team | MongoDB | Users, active users, streaks, tasks, focus hours, rooms |
| EST Estates | Supabase Postgres | Estates, residents, gate entries, access codes, bill payments (₦) |
| HRMS | MySQL (via backend API) | Organisations, plans, billing status, employees, payroll, leave |
| Inventory | MySQL (via backend API) | Shops, subscriptions, shop users, sales value (₦), products |
| PropTech | Supabase Postgres | Organisations, users by role, properties, leases, rent, payments (₦) |

Pages:
- **Overview:** totals across all projects, new users and money per day, one card per project, and users over time from the daily snapshots.
- **Projects:** one page per project with key numbers, charts, breakdowns and its top tenants.
- **All tenants:** every estate, shop, organisation, room and artisan in one searchable list.

It only **reads** data. It never changes anything in the six projects.

## How it works

- **Reading the projects:** each project has a connector in `src/lib/connectors/`. For the Postgres and MongoDB projects it queries the database directly, logged in as a **read-only database user**; Postgres queries also run inside a `READ ONLY` transaction that is always rolled back.
- **HRMS and Inventory** are different: their MySQL host blocks remote connections, so each Spring backend has a `ControlStatsController` (`GET /api/control/stats` on HRMS, `GET /control/stats` on Inventory). It runs a fixed set of SELECTs in a read-only transaction and returns the raw rows; the connector formats them. It needs the shared secret in the `X-Control-Token` header and answers 404 if the backend has no `aviri.control.token` set.
- **Caching:** numbers are cached for 5 minutes. **Refresh** on any page fetches them again straight away. A project that fails to load isn't cached, so the next page load tries again.
- **Failures:** if one project's database is down or not configured, that project shows "Error" or "Not set up" and everything else keeps working.
- **Sign-in:** uses aviri-control's own Supabase project, and only emails listed in `SUPER_ADMIN_EMAILS` get in. Any other account is signed straight back out.
- **Daily snapshots:** a cron job saves each project's headline numbers once a day to `metric_snapshots`, which feeds the trend chart.

## Setup

### 1. Create aviri-control's own Supabase project

1. Create a new Supabase project. Don't reuse a project's database.
2. Run `supabase/migrations/0001_metric_snapshots.sql` in its SQL editor.
3. Under **Authentication → Sign In / Providers**, turn off **Allow new users to sign up**.
4. Under **Authentication → Users → Add user**, create an account for each super admin.

### 2. Create a read-only user in each project's database

The scripts are in `db/readonly/`. Replace the placeholder password in each before you run it, and don't commit the real one.

| Project | Script | Where to run it |
|---|---|---|
| Artisan Hub | `artisan-hub.postgres.sql` | Artisan Hub's Supabase SQL editor |
| EST | `est.postgres.sql` | EST's Supabase SQL editor |
| PropTech | `proptech.postgres.sql` | PropTech's Supabase SQL editor |
| Aviri Team | `aviri-team.mongodb.js` | MongoDB Atlas, or mongosh |

Network access the user has to allow:
- **MongoDB Atlas (Aviri Team):** add `0.0.0.0/0` under Network Access.
- **Supabase (Artisan Hub, EST, PropTech):** use the pooler connection string in **session mode** (port 5432). The username is `aviri_control_ro.<project-ref>`.

### 2b. HRMS and Inventory: turn on the stats endpoints

No database user is needed. For each backend:

1. Generate a long random token (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Use a different one per backend.
2. Give it to the backend as `aviri.control.token` (an `AVIRI_CONTROL_TOKEN` environment variable, or a line in the server's `application.properties`; don't commit it), then rebuild and redeploy.
3. Set the same value in aviri-control as `HRMS_STATS_TOKEN` / `INVENTORY_STATS_TOKEN`, with `HRMS_STATS_URL` / `INVENTORY_STATS_URL` pointing at the endpoint.

Check it: `curl -H "X-Control-Token: <token>" https://silverkuun-hrms-core.aviritech.com/api/control/stats` should return JSON; without the header it returns 401.

### 3. Environment variables

Copy `.env.example` to `.env.local` for local development, or set the same variables in Vercel. Every variable is described in that file.

### 4. Deploy to Vercel

1. Import the `aviri-control` folder as a Vercel project.
2. Set the environment variables.
3. Deploy.

`vercel.json` schedules `/api/cron/snapshot` daily at 23:00 UTC (midnight in Lagos). Vercel signs each cron call with `CRON_SECRET`. To take a snapshot by hand:

```sh
curl -H "Authorization: Bearer $CRON_SECRET" https://<your-domain>/api/cron/snapshot
```

The trend chart appears once there are snapshots from two different days.

## Local development

```sh
npm install
npm run dev
```

## How the numbers are worked out

- **"30d":** the last 30 calendar days including today, using UTC days.
- **Money:** money that passed through each product, in ₦.

| Project | What "money" means |
|---|---|
| Artisan Hub | Credit-pack purchases. The database stores credits, not naira, so each purchase is priced by pack size (5 = ₦3,500, 20 = ₦12,000, 50 = ₦28,000). Keep `CREDIT_PACKS` in `src/lib/connectors/artisan-hub.ts` in sync with artisan hub's `credit-packs.ts`. |
| EST | Successful bill payments in NGN. |
| PropTech | Payments with status `SUCCESS` in NGN. |
| Inventory | Shops' own sales, worked out the same way as the shop dashboard (unit cost × quantity). It is not platform revenue. |
| HRMS and Aviri Team | No money figure. HRMS has plans but no subscription amounts. Aviri Team handles no payments. |

Each project page has a "How these numbers are worked out" section with its own details.

## Adding a project

1. Add it to `PROJECTS` in `src/lib/projects.ts`. Its position there decides its chart colour.
2. Write a connector that returns `ProjectData` (`src/lib/types.ts`).
3. Register the connector in `src/lib/connectors/index.ts`.
4. Add a read-only user script to `db/readonly/` and the variable to `.env.example`.

The chart palette has 8 colours, so up to 8 projects keep distinct colours.
