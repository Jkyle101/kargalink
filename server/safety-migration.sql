-- Additive and repeatable. No existing trip, driver, or message is rewritten.
CREATE TABLE IF NOT EXISTS driver_availability (
 driver_id INT PRIMARY KEY,
 unavailable BOOLEAN NOT NULL DEFAULT FALSE,
 updated_by INT NULL,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE,
 FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS trip_reports (
 id INT AUTO_INCREMENT PRIMARY KEY,
 trip_id INT NOT NULL,
 kind ENUM('Breakdown','Accident','Incident','Cargo damage') NOT NULL,
 severity ENUM('Low','Medium','High','Critical') NOT NULL,
 location VARCHAR(200) NOT NULL,
 description TEXT NOT NULL,
 cargo_affected VARCHAR(500) NOT NULL DEFAULT '',
 reported_by INT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 resolved_by INT NULL,
 resolved_at DATETIME NULL,
 resolution VARCHAR(1000) NULL,
 INDEX (trip_id,created_at),
 INDEX (resolved_at),
 FOREIGN KEY (trip_id) REFERENCES trips(id),
 FOREIGN KEY (reported_by) REFERENCES users(id) ON DELETE SET NULL,
 FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS trip_report_evidence (
 id INT AUTO_INCREMENT PRIMARY KEY,
 report_id INT NOT NULL,
 mime VARCHAR(20) NOT NULL,
 image MEDIUMBLOB NOT NULL,
 FOREIGN KEY (report_id) REFERENCES trip_reports(id)
);
