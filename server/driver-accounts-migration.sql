-- Run once on existing installations after the role migration.
ALTER TABLE drivers ADD COLUMN user_id INT NULL UNIQUE;
INSERT INTO drivers (name, phone, user_id)
SELECT u.name, '', u.id FROM users u WHERE u.role='driver' AND NOT EXISTS (SELECT 1 FROM drivers d WHERE d.user_id=u.id);
