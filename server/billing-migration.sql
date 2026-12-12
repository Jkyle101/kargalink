-- Safe to re-run; existing accounts and trip data are preserved.
ALTER TABLE users MODIFY COLUMN role ENUM('driver','dispatcher','admin','office_staff') NOT NULL DEFAULT 'driver';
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
