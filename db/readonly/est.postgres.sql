-- Read-only login for aviri-control on EST's Supabase database.
-- Run in that project's SQL editor. Replace the password first; don't commit it.

create role aviri_control_ro with login password 'CHANGE-ME-long-random-password';
alter role aviri_control_ro set default_transaction_read_only = on;
alter role aviri_control_ro set statement_timeout = '15s';

grant usage on schema public to aviri_control_ro;
grant select on
  public.estates,
  public.profiles,
  public.access_codes,
  public.visitor_logs,
  public.transactions
to aviri_control_ro;

-- Row level security would hide every row from a new role. Let this role read all rows.
create policy aviri_control_read on public.estates      for select to aviri_control_ro using (true);
create policy aviri_control_read on public.profiles     for select to aviri_control_ro using (true);
create policy aviri_control_read on public.access_codes for select to aviri_control_ro using (true);
create policy aviri_control_read on public.visitor_logs for select to aviri_control_ro using (true);
create policy aviri_control_read on public.transactions for select to aviri_control_ro using (true);

-- Connection string for EST_DATABASE_URL (Supabase pooler, session mode):
-- postgresql://aviri_control_ro.<project-ref>:<password>@<pooler-host>:5432/postgres
