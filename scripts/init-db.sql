-- Run as a PostgreSQL superuser, then update appsettings connection string if needed.
CREATE USER roastery WITH PASSWORD 'roastery';
CREATE DATABASE roastery OWNER roastery;
GRANT ALL PRIVILEGES ON DATABASE roastery TO roastery;
