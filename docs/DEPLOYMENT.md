# Roastery deployment & updates

Target: **local / LAN installs** where a shop PC (or small office server) runs Roastery next to PostgreSQL. Updates can be delivered as a zip on USB or a shared folder — no cloud required.

## Release packaging (vendor / builder PC)

Needs .NET 10 SDK + Node.js 22+.

```powershell
# From repo root — builds UI, publishes self-contained win-x64, zips artifacts\
.\scripts\publish-release.ps1

# Explicit version (also bump Directory.Build.props for the next cut)
.\scripts\publish-release.ps1 -Version 1.0.1
```

Output:

- `artifacts/roastery-<version>-win-x64/` — extracted layout
- `artifacts/roastery-<version>-win-x64.zip` — **give this to the client**

Self-contained means the client does **not** need the .NET runtime installed. For a smaller package (runtime must be preinstalled):

```powershell
.\scripts\publish-release.ps1 -FrameworkDependent
```

## Client: first install

1. Install PostgreSQL 16+ on the same machine or LAN.
2. Create DB/user once:

   ```powershell
   psql -U postgres -f scripts\init-db.sql
   ```

3. Extract the release zip to a stable path, e.g. `C:\Roastery`.
4. Edit `app\appsettings.Production.json`:
   - `ConnectionStrings:Default`
   - `Seed:AdminPassword` (used only when seeding the first admin)
5. Start:

   ```powershell
   .\scripts\start.ps1
   ```

6. Open `http://localhost:5080` (or `http://SERVER-IP:5080` from tills on the LAN).

Optional auto-start:

```powershell
# Elevated PowerShell
.\scripts\install-service.ps1
```

## Client: manual update

1. Receive `roastery-<new>-win-x64.zip`.
2. (Recommended) backup the database:

   ```powershell
   .\scripts\backup-db.ps1
   ```

3. Apply the package from the **existing** install folder:

   ```powershell
   .\scripts\update.ps1 -PackageZip "D:\Incoming\roastery-1.0.1-win-x64.zip"
   ```

What update does:

| Step | Behavior |
|------|----------|
| Stop | Stops service or background process |
| Backup | Copies current `app\` under `backups\<timestamp>\` |
| Replace | Swaps binaries / wwwroot |
| Keep config | Restores `appsettings.Production.json` |
| Start | Starts again; **SQL migrations run on startup** |

Verify:

- `http://localhost:5080/api/version`
- `http://localhost:5080/health`

## Configuration notes

| Setting | Purpose |
|---------|---------|
| `Hosting:RequireHttpsCookies` | `false` for plain HTTP LAN; `true` behind HTTPS reverse proxy |
| `ASPNETCORE_URLS` | Default `http://0.0.0.0:5080` (set in `start.ps1` / service) |
| `Database:SkipMigrationOnStartup` | Leave `false` so updates migrate automatically |

## Operations cheatsheet

```powershell
.\scripts\start.ps1
.\scripts\stop.ps1
.\scripts\backup-db.ps1
.\scripts\update.ps1 -PackageZip ".\roastery-1.0.1-win-x64.zip"
```

Logs (non-service mode): `logs\roastery-YYYYMMDD.log`

## Security reminders

- Change the default DB password and admin seed password before going live.
- Do not expose PostgreSQL or the Roastery port to the public internet without a hardened reverse proxy / VPN.
- Keep zip packages on a trusted channel (signed share, USB from known source).
