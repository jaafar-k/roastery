Roastery — local client package
================================

This folder is a self-contained Windows install for one shop PC or a small LAN server.
No .NET SDK or Node.js is required on the client machine.

Requirements
------------
- Windows 10/11 (x64)
- PostgreSQL 16+ installed and reachable (same PC or LAN)
- Port 5080 free (or change ASPNETCORE_URLS in start.ps1)

First install
-------------
1. Create the database (once), as a PostgreSQL superuser:

     psql -f scripts\init-db.sql

   Or run the SQL in scripts\init-db.sql manually.

2. Edit app\appsettings.Production.json
   - ConnectionStrings:Default  → your Postgres host/user/password
   - Seed:AdminPassword         → first admin password (only used when admin is missing)

3. Start the app:

     .\scripts\start.ps1

4. Open http://localhost:5080  (or http://SERVER-IP:5080 from other PCs)
   Login with admin / the Seed password you set.

5. Optional: install as a Windows service (runs at boot):

     .\scripts\install-service.ps1

Manual update (USB / shared folder zip)
---------------------------------------
1. Get the new release zip from your vendor (roastery-*-win-x64.zip).
2. On the client PC:

     .\scripts\update.ps1 -PackageZip "D:\Incoming\roastery-1.0.1-win-x64.zip"

   The updater will:
   - stop the app / service
   - back up the current install under backups\
   - replace app binaries
   - keep your appsettings.Production.json
   - start again (DB migrations run automatically)

Check version
-------------
  http://localhost:5080/api/version
  http://localhost:5080/health

Stop / start
------------
  .\scripts\stop.ps1
  .\scripts\start.ps1

Notes
-----
- Database data is NOT inside this folder — it lives in PostgreSQL.
- Always back up Postgres before major updates (scripts\backup-db.ps1).
- For HTTPS reverse proxy later, set Hosting:RequireHttpsCookies to true.
