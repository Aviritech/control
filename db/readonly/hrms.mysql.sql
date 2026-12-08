-- Read-only login for aviri-control on the HRMS MySQL database (d16118_silverkuun_hrms).
-- Run as an admin user. Replace the password first; don't commit it.
-- On shared hosting, create the user in the hosting panel instead, give it
-- only SELECT, and allow remote access ("Remote MySQL") for it.

CREATE USER 'aviri_control_ro'@'%' IDENTIFIED BY 'CHANGE-ME-long-random-password';

GRANT SELECT ON d16118_silverkuun_hrms.organizations  TO 'aviri_control_ro'@'%';
GRANT SELECT ON d16118_silverkuun_hrms.company        TO 'aviri_control_ro'@'%';
GRANT SELECT ON d16118_silverkuun_hrms.employees      TO 'aviri_control_ro'@'%';
GRANT SELECT ON d16118_silverkuun_hrms.payroll        TO 'aviri_control_ro'@'%';
GRANT SELECT ON d16118_silverkuun_hrms.leave_requests TO 'aviri_control_ro'@'%';

-- The employees table also holds password hashes and reset tokens. To keep
-- those out of reach, grant column-level SELECT instead of the employees line above:
-- GRANT SELECT (id, company_id, status, created_at) ON d16118_silverkuun_hrms.employees TO 'aviri_control_ro'@'%';

FLUSH PRIVILEGES;

-- Connection string for HRMS_DATABASE_URL:
-- mysql://aviri_control_ro:<password>@<mysql-host>:3306/d16118_silverkuun_hrms
