-- Read-only login for aviri-control on the Inventory MySQL database (d16118_inventory).
-- Run as an admin user. Replace the password first; don't commit it.
-- On shared hosting, create the user in the hosting panel instead, give it
-- only SELECT, and allow remote access ("Remote MySQL") for it.

CREATE USER 'aviri_control_ro'@'%' IDENTIFIED BY 'CHANGE-ME-long-random-password';

GRANT SELECT ON d16118_inventory.shop            TO 'aviri_control_ro'@'%';
GRANT SELECT ON d16118_inventory.inventory_user  TO 'aviri_control_ro'@'%';
GRANT SELECT ON d16118_inventory.customer        TO 'aviri_control_ro'@'%';
GRANT SELECT ON d16118_inventory.product         TO 'aviri_control_ro'@'%';
GRANT SELECT ON d16118_inventory.product_history TO 'aviri_control_ro'@'%';
GRANT SELECT ON d16118_inventory.sales           TO 'aviri_control_ro'@'%';

-- inventory_user also holds login details. To keep those out of reach, grant
-- column-level SELECT instead of the inventory_user line above:
-- GRANT SELECT (id, shop_id, active_status, time_created) ON d16118_inventory.inventory_user TO 'aviri_control_ro'@'%';

FLUSH PRIVILEGES;

-- Connection string for INVENTORY_DATABASE_URL:
-- mysql://aviri_control_ro:<password>@<mysql-host>:3306/d16118_inventory
