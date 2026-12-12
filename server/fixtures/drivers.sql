-- Test-only driver records; never imported by application setup.
INSERT INTO drivers (id,name,phone) VALUES (1,'Juan Dela Cruz','0917 555 0101'),(2,'Marco Santos','0917 555 0102'),(3,'Andres Reyes','0917 555 0103'),(4,'Paolo Garcia','0917 555 0104') ON DUPLICATE KEY UPDATE id=id;
