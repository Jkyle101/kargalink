-- Apply after billing-migration.sql. Safe to repeat; existing delivered trips and invoices remain valid.
ALTER TABLE trips MODIFY COLUMN status ENUM('Queued','Assigned','Accepted','In transit','Delayed','Arrived','Delivery reported','Delivered') NOT NULL DEFAULT 'Queued';
CREATE TABLE IF NOT EXISTS delivery_verifications (
 trip_id INT PRIMARY KEY,
 verified_by INT NULL,
 verified_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (trip_id) REFERENCES trips(id),
 FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS billing_records (
 id INT AUTO_INCREMENT PRIMARY KEY,
 trip_id INT NOT NULL UNIQUE,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (trip_id) REFERENCES trips(id)
);
-- Preserve billing access for deliveries completed before the verification workflow.
INSERT IGNORE INTO billing_records (trip_id) SELECT id FROM trips WHERE status='Delivered';
