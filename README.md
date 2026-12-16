# StockWise

Smart inventory management and decision support for SMEs in Burundi.
**Know what you have. Know what you are losing. Know what you need to purchase.**

The design is in [docs/](docs/README.md). This README covers running the code.

## Stack

pnpm monorepo: `apps/api` (NestJS 11, Prisma 7, PostgreSQL 16), `apps/web` (React 19, Vite 7, Tailwind 4, TanStack Query, react-i18next FR/EN) and `packages/shared` (Zod schemas, permission keys, error codes used by both).

## Getting started

Requirements: Node 22+, pnpm 10 (`npm i -g pnpm`), Docker.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env     # then set JWT_ACCESS_SECRET
pnpm db:up                                  # Postgres on :5434 and Mailpit (http://localhost:8025)
pnpm db:migrate                             # applies init + integrity_guards
pnpm db:seed                                # roles, permissions and the demo shop (~1 min)
pnpm dev                                    # API on :3000, web on http://localhost:5173
```

Postgres is published on **5434** so it doesn't clash with a locally installed Postgres (5432, or 5433 when a second one is installed).

Demo logins (password `Demo2026!`) for *Boutique Ubuntu*, a Bujumbura shop with 75 days of history:

| Email | Role |
|---|---|
| owner@demo.stockwise.bi | Owner |
| manager@demo.stockwise.bi | Manager |
| cashier@demo.stockwise.bi | Employee |

`SEED_DEMO=false pnpm db:seed` seeds only roles and permissions (use this in production).

## Run the whole app in Docker

No Node or pnpm needed on your machine, and nothing touches the online Neon / Render / Netlify setup. Docker builds the API and web images and runs them with the local Postgres:

```bash
pnpm app:up       # or: docker compose --profile app up -d --build
```

Open **http://localhost:8080**. The first start takes a few minutes (image build, then migrations and the demo shop). After that it starts in seconds.

| Command | What it does |
|---|---|
| `pnpm app:up` | Build (if the code changed) and start Postgres, Mailpit, the API and the web app |
| `pnpm app:logs` | Follow the API and web logs |
| `pnpm app:down` | Stop everything (the data stays in the `pgdata` volume) |
| `docker compose --profile app down -v` | Stop and **delete** the local database, to start fresh |

- Same database as `pnpm dev`: both use the Postgres container on port 5434, so data you create in one mode shows up in the other.
- After pulling new code, run `pnpm app:up` again: it rebuilds and applies new migrations on start.
- **From a phone on your Wi-Fi:** create a `.env` file next to `docker-compose.yml` with your computer's address, for example `WEB_ORIGINS=http://localhost:8080,http://192.168.1.20:8080`, run `pnpm app:up`, then open `http://192.168.1.20:8080` on the phone. Without it, login works but a page reload signs you out.
- `SEED_DEMO=false` in that same `.env` starts with an empty shop (roles and permissions only).
- Emails (password reset, invitations) land in Mailpit: http://localhost:8025.

## Tests

```bash
pnpm --filter @stockwise/api test     # unit + e2e against the stockwise_test database
pnpm --filter @stockwise/web test
pnpm --filter @stockwise/shared test
pnpm typecheck
```

The API e2e suites include the tenant isolation suite (`test/isolation.e2e-spec.ts`, grow it with every endpoint) and the concurrency test from docs/01 §7.4 (20 parallel stock-outs on 10 units: exactly 10 succeed). CI runs everything on each PR (`.github/workflows/ci.yml`).

## Deploying

For a free demo or first pilot (Neon + Render + Netlify), follow [docs/08-deploy-free-tier.md](docs/08-deploy-free-tier.md). The config is in `render.yaml`, `netlify.toml` and `neon.ts`. Keep the uptime ping on `/api/v1/health/live`, not `/api/v1/health`, so the free database can sleep.

## Status

**Done** (backlog IDs from docs/07):

- P1-4 monorepo, Docker Compose, CI · P1-5 schema (25 models), migrations, integrity guards (append-only ledger trigger, CHECKs, partial unique indexes), idempotent seed
- P2-1 registration · P2-2 login, rotating refresh tokens with reuse detection, logout, `/me` · P2-3 tenant context, guards, Prisma tenant guard-rail · P2-4 isolation suite · P2-7 audit log, auth throttling
- P2-8 app shell (sidebar / mobile bottom bar, permission-aware nav, FR/EN, money/date formatting) · P2-9 login & register screens · P2-10 categories · P2-11 products (search, filters, SKU suggestion, cost fields hidden by role) · P2-12 business settings
- P3-1 stock engine (row locks, WAC, negative-stock rule, events after commit) · P3-2 concurrency test + reconciliation · P3-3 opening balance · P3-4 document references · P3-5 suppliers · P3-13 adjustments, write-offs, stock count API · P3-14 product ledger + global movements page
- P3-6 purchase orders (draft, order, cancel) · P3-7 receiving goods (partial/full, idempotent) · P3-8 supplier returns
- P3-9 point of sale (search/scan, cart, discounts, payment, idempotent completion) · P3-10 receipts (80 mm / A4) · P3-11 sales history and detail (employees see their own) · P3-12 voids and customer returns (Manager+)
- P4-1 sales velocity (7/30/90 days) and valuation now and `asOf` · part of P4-2: dashboard KPIs (net sales today and this month, pending purchases, products to reorder; employees see their own sales)
- P5-3 reorder point, quantity and confidence (docs/04 §3–6, worked example as a unit test) · P5-4 reorder page grouped by supplier with FR/EN "Pourquoi ?" explanations and one-click draft purchases (`POST /purchases/from-recommendations`), plus the reorder card on the product page. The owner's minimum stock is a floor for the reorder point (docs/04 §3). An "Order" button on the product page creates a one-line purchase (draft or ordered) pre-filled with the default supplier, last cost and suggested quantity.
- P4-5 reports framework (pdfmake PDF in a worker thread, Excel-friendly CSV, FR/EN, audited `report.export`) · P4-6 first three reports: sales performance (by day/week/month, payment method, seller, category, product, with margin for cost roles), stock valuation (now or `asOf`), inventory summary. `/reports` page with on-screen view, chart and downloads. Business plan feature: in the database, `UPDATE businesses SET plan = 'BUSINESS'` for a shop that should see it.
- Deployment: free tier on Neon + Render + Netlify (docs/08), and the whole app in Docker locally (`pnpm app:up`)

**Next**, see the roadmap: P2-6 invitations and members, P5-1/P5-2 alerts engine and bell, P3-15 Playwright flow #1, the remaining reports (product movements, purchase history, user activity), anomaly rules R1–R2 (P5-6), then credit sales, multiple units, CSV import and WhatsApp receipts. P2-5 password reset moves to after the defence.

**Known follow-ups**

- Swagger (`/api/docs`) and structured logs (`nestjs-pino`) aren't wired yet.
- The web bundle is ~190 KB gzipped; moving the shared schemas to `zod/mini` would cut it substantially.
- Stock-count UI (the API exists), and the open questions in docs/07 §5.
