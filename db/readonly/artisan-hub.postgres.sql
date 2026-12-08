-- Read-only login for aviri-control on ARTISAN HUB's Supabase database.
-- Run in that project's SQL editor. Replace the password first; don't commit it.

create role aviri_control_ro with login password 'CHANGE-ME-long-random-password';
alter role aviri_control_ro set default_transaction_read_only = on;
alter role aviri_control_ro set statement_timeout = '15s';

grant usage on schema public to aviri_control_ro;
grant select on
  public.profiles,
  public.artisan_profiles,
  public.categories,
  public.bookings,
  public.reviews,
  public.id_verification_requests,
  public.credit_transactions
to aviri_control_ro;

-- These tables have row level security, which would hide every row from a new
-- role. Let this role read all rows (read only; nothing else changes).
create policy aviri_control_read on public.profiles                 for select to aviri_control_ro using (true);
create policy aviri_control_read on public.artisan_profiles         for select to aviri_control_ro using (true);
create policy aviri_control_read on public.categories               for select to aviri_control_ro using (true);
create policy aviri_control_read on public.bookings                 for select to aviri_control_ro using (true);
create policy aviri_control_read on public.reviews                  for select to aviri_control_ro using (true);
create policy aviri_control_read on public.id_verification_requests for select to aviri_control_ro using (true);
create policy aviri_control_read on public.credit_transactions      for select to aviri_control_ro using (true);

-- Connection string for ARTISAN_HUB_DATABASE_URL (Supabase pooler, session mode).
-- Find host and project ref under Project Settings → Database → Connection string:
-- postgresql://aviri_control_ro.<project-ref>:<password>@<pooler-host>:5432/postgres
