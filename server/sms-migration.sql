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
