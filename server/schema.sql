CREATE DATABASE IF NOT EXISTS kargalink CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE kargalink;
CREATE TABLE IF NOT EXISTS drivers (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, phone VARCHAR(30) NOT NULL, secondary_phone VARCHAR(30) NULL, user_id INT NULL UNIQUE, vehicle_type VARCHAR(50) NULL, vehicle_model VARCHAR(100) NULL, vehicle_plate VARCHAR(30) NULL, latitude DOUBLE NULL, longitude DOUBLE NULL, location_updated_at DATETIME NULL);
CREATE TABLE IF NOT EXISTS trucks (id INT AUTO_INCREMENT PRIMARY KEY, plate VARCHAR(30) NOT NULL UNIQUE, model VARCHAR(100) NOT NULL, vehicle_size VARCHAR(60) NULL, vehicle_type VARCHAR(50) NULL);
CREATE TABLE IF NOT EXISTS trips (id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(30) UNIQUE, pickup VARCHAR(200) NOT NULL, destination VARCHAR(200) NOT NULL, pickup_lat DOUBLE NULL, pickup_lng DOUBLE NULL, destination_lat DOUBLE NULL, destination_lng DOUBLE NULL, cargo TEXT NOT NULL, deadline DATETIME NOT NULL, booking_number VARCHAR(60) NULL, trip_ticket VARCHAR(60) NULL, customer_name VARCHAR(200) NULL, caller_name VARCHAR(200) NULL, scheduled_at DATETIME NULL, is_sample BOOLEAN NOT NULL DEFAULT FALSE, status ENUM('Queued','Assigned','In transit','Delayed','Delivered') NOT NULL DEFAULT 'Queued', driver_id INT NULL, truck_id INT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(driver_id) REFERENCES drivers(id), FOREIGN KEY(truck_id) REFERENCES trucks(id));
CREATE TABLE IF NOT EXISTS trip_history (id INT AUTO_INCREMENT PRIMARY KEY, trip_id INT NOT NULL, event VARCHAR(255) NOT NULL, source VARCHAR(40) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(trip_id) REFERENCES trips(id));
CREATE TABLE IF NOT EXISTS messages (id INT AUTO_INCREMENT PRIMARY KEY, trip_id INT NULL, driver_id INT NULL, direction ENUM('Outgoing','Incoming') NOT NULL, body VARCHAR(500) NOT NULL, result VARCHAR(255) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(trip_id) REFERENCES trips(id), FOREIGN KEY(driver_id) REFERENCES drivers(id));
INSERT INTO trucks (id,plate,model) VALUES (1,'NDA 4821','Isuzu N-Series'),(2,'CBF 7193','Fuso Canter'),(3,'NBR 2305','Hino 300'),(4,'CAA 8642','Isuzu Traviz') ON DUPLICATE KEY UPDATE id=id;
CREATE TABLE IF NOT EXISTS users (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, email VARCHAR(190) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL, role ENUM('driver','dispatcher','admin','office_staff') NOT NULL DEFAULT 'driver', created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS user_sessions (id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, token_hash CHAR(64) NOT NULL UNIQUE, expires_at DATETIME NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS sms_messages (
 id INT AUTO_INCREMENT PRIMARY KEY,
 trip_id INT NULL,
 driver_id INT NULL,
 direction ENUM('Outgoing','Incoming') NOT NULL,
 body VARCHAR(500) NOT NULL,
 status VARCHAR(80) NOT NULL,
 external_id VARCHAR(190) NOT NULL UNIQUE,
 phone VARCHAR(30) NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (trip_id) REFERENCES trips(id),
 FOREIGN KEY (driver_id) REFERENCES drivers(id)
);

CREATE TABLE IF NOT EXISTS driver_selfies (
 driver_id INT PRIMARY KEY,
 mime VARCHAR(20) NOT NULL,
 image MEDIUMBLOB NOT NULL,
 FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS driver_selfie_chunks (
 driver_id INT NOT NULL,
 sequence INT NOT NULL,
 image MEDIUMBLOB NOT NULL,
 PRIMARY KEY (driver_id,sequence),
 FOREIGN KEY (driver_id) REFERENCES driver_selfies(driver_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS invoices (
 id INT AUTO_INCREMENT PRIMARY KEY,
 trip_id INT NOT NULL UNIQUE,
 number VARCHAR(40) NULL UNIQUE,
 document LONGTEXT NOT NULL,
 version INT NOT NULL DEFAULT 1,
 created_by INT NULL,
 updated_by INT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (trip_id) REFERENCES trips(id),
 FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
 FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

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

-- A truck and rider can each have one standing assignment, independent of trips.
CREATE TABLE IF NOT EXISTS truck_assignments (
 truck_id INT PRIMARY KEY,
 driver_id INT NOT NULL UNIQUE,
 assigned_by INT NULL,
 assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (truck_id) REFERENCES trucks(id) ON DELETE CASCADE,
 FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE,
 FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL
);
