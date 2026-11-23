# Dua Kelinci Sales Desk

A web app that reads Dua Kelinci's sales export and shows net sales by region and brand, flags the five weakest outlets, and writes a one-paragraph summary a sales manager can read in Telegram. An agent sits under the dashboard for the follow-up questions ("why is OUT1045 weak?", "rank the salesmen in Jawa Timur"), and every role sees only its own region or brand.

**Live:** https://harborpoint.dodanko.com. On the live site each person signs in with the account password (sent with the application) and their own Anthropic API key, so the deployed agent never runs on a shared login. The key is stored encrypted and forgotten at sign-out.

## Run it

Needs Node 22.18 or newer (the tests run TypeScript directly).

```
npm install
cp .env.example .env.local
npm run reset          # cleans data-pack/dua-kelinci/sales.csv into a SQLite database and seeds the accounts
npm run dev            # http://127.0.0.1:3150
```

Sign in with any account below. The password is `SIMPUL_SEED_PASSWORD` from `.env.local` (`dua-kelinci-demo-2026` in the example file).

| Account | Role | Sees |
|---|---|---|
| `ratna.kusuma@duakelinci.example` | Head of Sales | every region and brand |
| `agus.setiawan@duakelinci.example` | Head of Region, Jawa Barat | Jawa Barat only |
| `dewi.anggraini@duakelinci.example` | Head of Region, Jawa Timur | Jawa Timur only |
| `bima.prakoso@duakelinci.example` | Brand Manager, Sukro | Sukro only, every region |
| `hendro.wibowo@duakelinci.example` | Commercial Director, admin | everything, plus `/admin` (users, access, audit log) |

The dashboard, the summary and the data checks work without any AI login. Locally, the agent under the dashboard uses this machine's Claude Code login, so no API key is needed; `APP_CLAUDE_PROFILES` in `.env.local` can list several logins to rotate through when one reaches its usage limit. To send the summary to Telegram, add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` to `.env.local` and restart. Without them, **Copy** puts the paragraph on the clipboard.

## What the build test asked for

| Asked | Where |
|---|---|
| Sales by region and brand | The home: last month's net sales against the month before, a region by brand grid (each cell is last month with its change), and ranked bars by brand and by region. Picking a region switches the bars to its branches. |
| Flag the 5 weakest outlets | Under the grid, each with the reasons and a button that asks the agent what the salesman should do. |
| A one-paragraph summary for Telegram | Beside the grid, in Bahasa Indonesia, for exactly the view on screen. **Copy**, or **Send to Telegram** when a bot is set up. |

The summary for the whole company reads:

> Ringkasan penjualan Dua Kelinci, Oktober 2026: net sales Rp878,4 juta, naik 3,6% dari September (Rp847,5 juta). Region terbesar Jabodetabek (Rp256,8 juta, naik 7,5%); Jawa Timur tumbuh paling cepat (+92,4%) dan Jawa Barat turun paling dalam (−13,9%). Brand terbesar Kacang Dua Kelinci (43% dari net sales bulan ini); Deka naik paling kencang (+35,9%), Pilus paling melemah (−12,2%). 5 outlet terlemah selama periode ini: Toko Sinar Abadi (OUT1003, Jakarta Barat), Toko Mulia (OUT1026, Solo), Toko Anugerah (OUT1045, Banjarmasin), Toko Mandiri (OUT1042, Palembang) dan Warung Maju Lancar (OUT1035, Malang); total Rp4,9 juta, jauh di bawah outlet sejenis, jadi minta salesman-nya kunjungi minggu ini. Catatan data: 3 baris dobel dibuang, 1 retur senilai Rp528 ribu ikut mengurangi net sales dan 5 baris tanpa nama salesman.

## What the data needed

The sample has the problems a real export has. Each fix is recorded per row in the `import_issues` table and shown under **Data checks** on the dashboard:

- **Region spellings.** `Jabar`, `JAWA BARAT` and `Jawa Barat` are one region; `JABODETABEK` and `JAWA TIMUR` likewise (10 rows).
- **Exact duplicate lines.** Three lines appear twice with every field equal. They are counted once (1,891 rows read, 1,888 counted).
- **A return.** `RTR900001` is -2 cartons, -Rp528.000. It stays in, because a return is real negative sales.
- **No salesman.** Five lines have a blank salesman. They still count for the outlet, region and brand. Nothing is guessed, and the outlet card shows the salesman from its other lines.
- **Trailing spaces** in four outlet names.
- **Repeated outlet names.** Three different outlets are called Toko Sinar Abadi, so every figure groups by `outlet_id`, never by name.

## How "weakest" is decided

An outlet's net sales over September and October, divided by the median of outlets **of the same type** (grosir, toko kelontong, warung, minimarket). A warung selling Rp5 juta is normal; a grosir selling Rp5 juta is not. The five lowest are flagged. The reasons are checks against the same peers: a month-on-month fall of 30% or more, no order in 14 days, fewer than half a typical peer's invoices, fewer than half the product range. The five flagged outlets sell 4 to 9% of a typical peer, and the next outlet up is at 35%, so the list is not a close call. Every threshold is in `src/config/sales.ts`.

Assumptions:
- "Sales" means net sales (gross less discount).
- October, the export's last month, is compared with September.
- Weak outlets are judged over the whole period, because one month of a warung's orders is too small a sample.
- Medians come from everything the person may see. A Head of Region's outlets are compared within their region, and the Head of Sales picking a region still compares against the whole company.

## How it is built

It is a fork of my agent platform Simpul, cut down to what a sales team needs: Next.js, SQLite and the Claude Agent SDK. This repository started as my Harbor Point Order Desk, an agent that works a distributor's order inbox; the commit before this one is that build, and this one replaces its order domain with Dua Kelinci's sales data while keeping the platform (sign-in, access per team, audit log, agent runtime, deployment).

| Part | Where |
|---|---|
| Reading and cleaning the export | `src/domain/sales/clean.ts` |
| Figures, weakest outlets | `src/domain/sales/metrics.ts` |
| Telegram paragraph (built from the figures, not written by a model) | `src/domain/sales/summary.ts`, words in `src/copy/sales.ts` |
| Telegram Bot API | `src/domain/sales/telegram.ts`, `POST /api/sales/telegram` |
| Region and brand scope (row filters from the person's team) | `src/domain/sales/store.ts`, teams in `src/platform/seed/tenant.ts` |
| Dashboard | `src/components/sales/`, `GET /api/sales` |
| Agent tools `sales_overview`, `outlet_sales`, `sales_summary`, `send_sales_summary` | `src/domain/sales/tools.ts`; briefing in `src/copy/agent.ts` |
| Sign-in, audit log, admin console, agent runtime | `src/platform/`, `src/lib/` |

The summary is assembled in code from the same numbers as the dashboard. It comes out the same every time, runs on a machine with no AI login, and can never quote a figure the screen does not show. The agent can send it to Telegram only through a proposal the person confirms, and every send is written to the audit log.

## Deployment

Every push to the `harbor-point` branch runs `.github/workflows/deploy.yml`:

1. **check** on a clean GitHub runner: `npm ci`, typecheck, unit tests, production build.
2. **deploy** on a self-hosted runner on my server, which connects out to GitHub, so the server opens no inbound port. The commit is copied into the app folder (its `data/` and environment file are never touched), installed, built and restarted as a systemd user service, and the job fails unless the app answers. The first deploy of a new data model runs `npm run reset`.

The server side is in `deploy/erion/` (`deploy.sh`, the service file, and `bootstrap.sh` for the one-time setup). The app is published through a Cloudflare Tunnel and runs with `SIMPUL_AGENT_KEY_REQUIRED=true`.

## Checks

```
npm test         # unit tests, including the cleaning and ranking above on the real file
npm run verify   # typecheck, tests, build, then the end-to-end flow against the running dev server (real agent turns)
```

`VERIFY_AGENT=0 npm run verify` skips the agent turns.
