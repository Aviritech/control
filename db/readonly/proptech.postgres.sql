-- Read-only login for aviri-control on PROPTECH's Supabase database.
-- Run in that project's SQL editor. Replace the password first; don't commit it.

create role aviri_control_ro with login password 'CHANGE-ME-long-random-password';
alter role aviri_control_ro set default_transaction_read_only = on;
alter role aviri_control_ro set statement_timeout = '15s';

grant usage on schema public to aviri_control_ro;
grant select on
  public."User",
  public."Organization",
  public."Property",
  public."Lease",
  public."RentInvoice",
  public."Payment",
  public."UserRole",
  public."Role"
to aviri_control_ro;

-- Prisma doesn't turn on row level security, so no policies are needed.
-- If RLS was turned on for any of these tables in the Supabase dashboard, add:
--   create policy aviri_control_read on public."<Table>" for select to aviri_control_ro using (true);

-- Connection string for PROPTECH_DATABASE_URL (Supabase pooler, session mode):
-- postgresql://aviri_control_ro.<project-ref>:<password>@<pooler-host>:5432/postgres
