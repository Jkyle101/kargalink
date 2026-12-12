-- Run once on databases that already have the users table.
ALTER TABLE users ADD COLUMN role ENUM('driver','dispatcher','admin','office_staff') NOT NULL DEFAULT 'driver' AFTER password_hash;
