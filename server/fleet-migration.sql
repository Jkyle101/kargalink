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
