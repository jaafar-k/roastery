-- Run as a PostgreSQL superuser (once per server).
CREATE USER roastery WITH PASSWORD 'roastery';
CREATE DATABASE roastery OWNER roastery;
GRANT ALL PRIVILEGES ON DATABASE roastery TO roastery;
