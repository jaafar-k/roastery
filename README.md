# Roastery Management & POS

Local-first point of sale and back-office for coffee roasting rooms: sell from a till, track stock with weighted-average cost, roast from recipes, and keep dual-currency books (USD + LBP) without cloud lock-in.

![Login](docs/screenshots/01-login.png)

## Screenshots

| | |
|:---:|:---:|
| ![Dashboard](docs/screenshots/02-dashboard.png) | ![POS](docs/screenshots/03-pos.png) |
| *Dashboard — today, receivables, daily profit* | *POS — till, catalog, dual-currency checkout* |
| ![Products](docs/screenshots/04-products.png) | ![Inventory](docs/screenshots/05-inventory.png) |
| *Products — SKUs, sell prices, on-hand stock* | *Inventory — WAC, value, low-stock* |
| ![Purchases](docs/screenshots/06-purchases.png) | ![Recipes](docs/screenshots/07-recipes.png) |
| *Purchases — receive stock + supplier balances* | *Recipes & production — versions and batches* |
| ![Customers](docs/screenshots/08-customers.png) | ![Money](docs/screenshots/09-money.png) |
| *Customers — accounts receivable & payments* | *Money — till, cash book, expenses* |
| ![Sales](docs/screenshots/10-sales.png) | ![Reports](docs/screenshots/11-reports.png) |
| *Sales history — paid vs unpaid* | *Reports — filtered exports (CSV / PDF)* |

## What it does

- **POS** — barcode/search, weight & piece items, discounts, USD/LBP tender, account charge, customer prepays, cash till open/close
- **Inventory** — stock ledger, weighted-average cost (storage units: grams / pieces), adjustments, low-stock alerts
- **Purchases** — receive goods, update stock and supplier balances in one step
- **Recipes & production** — versioned recipes; batches consume greens and post finished stock with true cost
- **Customers & sales** — walk-in or account sales, balances, record payments
- **Money** — cash drawer expected vs counted, expenses (till or not), day cash book
- **Reports** — date-filtered sales/inventory summaries with CSV and PDF export
- **Ops** — EN/AR UI, roles & permissions, recycle bin, offline-capable PWA, cookie auth + CSRF

## Tech stack

| Layer | Choice |
| --- | --- |
| API | ASP.NET Core 10 Minimal APIs, Dapper, Npgsql |
| UI | React 19, Vite, TypeScript, Tailwind CSS 4, TanStack Query, i18next |
| Database | PostgreSQL 16+ |
| Auth | HTTP-only cookies, BCrypt passwords, role permissions |
| Packaging | Self-contained Windows zip (`publish-release.ps1`) |

## Setup

### Requirements

- .NET 10 SDK
- Node.js 22+ (dev / frontend build)
- PostgreSQL 16+

### 1. Database

```sql
CREATE USER roastery WITH PASSWORD 'roastery';
CREATE DATABASE roastery OWNER roastery;
```

Connection string defaults live in `backend/src/Roastery.Api/appsettings.json`:

```
Host=localhost;Port=5432;Database=roastery;Username=roastery;Password=roastery
```

### 2. Backend

```powershell
dotnet run --project backend/src/Roastery.Api
```

- API: http://localhost:5080  
- Health: http://localhost:5080/health  

On startup the API applies SQL migrations and demo seed data.

**Login:** `admin` / `Admin123!`  
(Override with `Seed:AdminPassword` if you recreate the admin user.)

### 3. Frontend (development)

```powershell
cd frontend
npm install
npm run dev
```

Vite: http://localhost:5173 (proxies `/api` to the backend).

### 4. Serve UI from the API

```powershell
.\scripts\build-frontend.ps1
dotnet run --project backend/src/Roastery.Api
```

The API hosts the built app from `wwwroot`.

### 5. Shop release package (Windows)

```powershell
.\scripts\publish-release.ps1
```

Produces `artifacts/roastery-<version>-win-x64.zip` with start/stop/update scripts. Details: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Project layout

```
backend/src/Roastery.Api/   API + embedded SQL migrations
backend/tests/              xUnit tests
frontend/                   React + Vite UI
deploy/client/              Scripts inside client zips
scripts/                    Build & publish helpers
docs/                       Deployment notes + screenshots
```

## Tests

```powershell
dotnet test
cd frontend
npm test
```

## Security notes

- Passwords hashed with BCrypt
- Browser sessions use HTTP-only cookies; mutating requests need `X-CSRF-TOKEN`
- Do not expose PostgreSQL to the public internet
- Change the default DB password and admin seed password before production

## License inventory

See [DEPENDENCIES.md](DEPENDENCIES.md).
