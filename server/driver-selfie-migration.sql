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
