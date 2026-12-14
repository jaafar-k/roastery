# Roastery Project Status

Last updated: 2026-12-13

## Design direction

- Warm roasted-coffee UI: espresso accents, tan secondary, rounded cards.
- Type: Outfit + Noto Sans Arabic + IBM Plex Mono.
- Dark espresso sidebar; POS is full-bleed (no padded dashboard chrome).
- First-class EN/AR: RTL document dir, logical CSS (`text-start`), language switcher, UTF-8 BOM CSV, print-window PDF with Arabic fonts.

## Completed

| Phase | Scope |
|-------|--------|
| 1 Foundation | Modular monolith, migrations, cookie auth + CSRF + roles, UI shell, EN/AR i18n, static hosting |
| 2 Products & Inventory | Categories/products, grams/pieces units, immutable stock ledger, WAC costing |
| 3 Purchases & Suppliers | Supplier balances, transactional purchase receive + idempotency |
| 4 Recipes & Production | Versioned recipes, batch production with ingredient consume + finished stock |
| 5 POS & Sales (core) | Keyboard POS, barcode add, cart, cash/account checkout, sale cancel/reversal |
| 6 Customers (core) | Customer accounts, payments reducing balance |
| Arabic / i18n | Full catalogs, RTL UI, Settings + Reports with CSV/PDF export |
| Mobile + PWA | Responsive shell/drawer, touch POS, installable standalone PWA |
| Client deploy | Self-contained zip, start/stop/update scripts, /api/version |
| Row detail CRUD | Clickable rows, drawer edit, hover delete (soft) for master data |

## Pending

- Hardware agent (scale / ESC-POS)
- Scheduled automatic backups (manual `backup-db.ps1` exists)
- Full integration/E2E suite against real PostgreSQL
- Multi-line purchase/recipe editors polish
- Receipt printing / browser print fallback

### Must-have soon
- Pay suppliers later — balances exist, but there’s no - “record supplier payment” flow like customers have.
- Returns / refunds — only full sale cancel; no partial - return or refund.
- Receipts — no print/reprint after checkout.
- Staff admin in the UI — users/roles exist in the API; you - can’t add a cashier or reset passwords from Settings.
- Backups — script only; no in-app backup/restore or schedule.
### Important for closing the books
- Real reports — especially profit/COGS/margin (you already - store cost on sales).
- Tax/VAT — if you need it on invoices.
### Nice later
- Fix/void production batches and purchase returns
- Stronger audit log
- True offline sale queue
- Scale / ESC-POS / label printing

## Test results

| Suite | Result |
|-------|--------|
| Backend unit (11) | Passed |
| Frontend Vitest (3) | Passed |
| Frontend production build | Passed |
| Arabic RTL UI screenshots | `docs/screenshots/arabic-*.png` |

## Run locally

1. Install PostgreSQL 16+ and accept UAC if prompted.
2. As superuser: `psql -f scripts/init-db.sql`
3. `dotnet run --project backend/src/Roastery.Api` → http://localhost:5080
4. Dev UI: `cd frontend && npm run dev` → http://localhost:5173

Default login: `admin` / `Admin123!`
