# Dua Kelinci Sales Desk: design brief

The Sales Desk turns Dua Kelinci's QAD invoice-line export into what a sales manager acts on: net sales by region and brand, the five outlets that need a visit, and one paragraph they can read in Telegram. It runs on the Simpul platform (a fork of the Harbor Point Order Desk): the sales data is a governed source, each role sees only its own region or brand, the agent answers follow-up questions from the same figures, and nothing is posted to Telegram without a person confirming it.

## User and moment
Monday morning. A Head of Sales, a Head of Region or a Brand Manager has the export in Excel and ten minutes before the weekly call. Today someone pivots the sheet by hand, fixes "Jabar" and "JAWA BARAT" into one region, forgets the duplicate lines, and pastes numbers into a chat. With the Sales Desk they open the page, see last month against the month before, pick their region, and send the paragraph to the managers' group. Anything the page does not show, they ask the agent.

## Core object and verb
The month's net sales, cut by region, brand and outlet, and the outlets that fall short of their peers. The verb is review and act: see where sales moved, decide which outlets a salesman visits this week, tell the team.

## Layout and home
Archetype workbench: the home is the dashboard, the conversation sits under it with the composer docked, the history rail on the left and the weakest outlets in the right panel during a conversation. The home leads with the finding: last month's net sales as a large serif figure with its change from the month before, three small counts (invoices, outlets, returns) beside it. Under it the region filter (six regions as one segmented control, the way managers name them) and a brand picker. Then the region by brand grid (the signature) beside the Telegram paragraph, because those are the two things a manager reads and forwards. Under them the five weakest outlets as rows a manager can act on, then brand and region (or branch, inside one region) as ranked bars, and last the data checks: what cleaning did to which rows. A region the person cannot see is never offered; a Head of Region gets no region control at all.

## Signature
The region by brand grid: one cell per region and brand with last month's net sales, shaded by size in the accent tint, and the change from the month before as a green or red arrow. A row's total and a brand's total close the grid. It answers the first question in the room ("where did October come from?") and the second ("which brand is pulling Jawa Barat down?") in one look.

| State | Grid | Elsewhere |
|---|---|---|
| Whole company | six region rows, eight brand columns, totals row | summary names the biggest region and the movers |
| One region picked | one row; branches take over the bars | summary talks branches |
| One brand picked | one column per region | summary names the brand |
| Head of Region | their region only; no region control | the scope line under the headline says so |
| A cell clicked | the agent is asked about that brand in that region, branch by branch | the answer arrives below with its access trail |
| No sales in the view | grid hidden, an empty state offers all regions | summary says there is no data |

## Density, type and motion
Calm and warm, like a printed sales report: one raised surface on a paper backdrop, cards that rise out of it and parts inside them (grid cells, meters, reasons, the Telegram bubble) that sink into it. Instrument Serif for the headline figure only; Geist for the interface with tabular numerals; Geist Mono for outlet codes and row numbers. Rupiah is written the way the sales team says it (Rp 878,4 jt, Rp 1,7 M) through the workspace locale `id-ID`. Motion carries meaning: rows of the grid and of the weak list come in one after another, the summary crossfades when the view changes, the data rows fold open. Tokens: `--ap-backdrop: #efe9e1`, `--ap-surface: #f5f0e9`, `--ap-accent: #9e1a1d`, `--sp-accg` red gradient, `--ap-radius-card: 28px`, `--ap-density: 1`.

Dials: density 5 (a dashboard has to fit the grid, the summary and the five outlets on a laptop screen without feeling packed), motion 5 (every component enters, settles and responds; nothing moves for decoration), variance 6 (the warm surface, the heat grid and the Telegram bubble move away from the reference kit; the shell stays familiar).

## Persona and voice
A sales analyst who has worked the regions: short, figures first, rupiah and percentages the way managers say them, outlets always named with code and branch because names repeat. Answers in the language the person writes in; the Telegram summary is always Bahasa Indonesia.

## Coverage
Jobs a sales manager brings to the Sales Desk, and the path each takes.

| Job | Path | Gate |
|---|---|---|
| Last month against the month before, by region | `sales_overview` | none |
| Which brand moved, where | `sales_overview` with a brand or region | none |
| The outlets that need a visit, and why | `sales_overview` (weakest outlets) | none |
| One outlet in depth: months, brands, products it does not buy, invoices | `outlet_sales` | none |
| Salesman ranking, outlet types, SKUs, invoices | `aggregate_records`, `query_records` | none |
| A specific invoice or line | `get_record`, `query_records` | none |
| The paragraph for Telegram | `sales_summary` | none |
| Send the paragraph to the managers' Telegram chat | `send_sales_summary` (agent) or Send on the dashboard | a person confirms |
| What a word or rule means (net sales, retur, grosir) | `search_policies` | none |
| Ask Regional Sales or Brand Management for something the data cannot answer (a visit report, a promo) | `open_request` | the person confirms, the owning team answers |
| What is waiting for me | `my_work` | none |

## Data
The export is `data-pack/dua-kelinci/sales.csv` as received (1,891 invoice lines, September and October 2026, 15 columns) and is never written. `npm run reset` cleans it into `data/systems/dk_sales.sqlite` with typed columns and keys: `sales_lines`, `outlets`, `products`, and `import_issues` with one row per change. Cleaning, each step recorded:
- Region spellings fold to the six regions (`Jabar`, `JAWA BARAT` and `Jawa Barat` are one region): 10 rows.
- Trailing spaces in outlet names are removed: 4 rows.
- Exact repeats of a line are counted once: 3 rows dropped.
- The return (`RTR900001`, -2 cartons, -Rp 528.000) stays in as negative sales.
- Five lines with no salesman stay blank; they still count for the outlet, region and brand, and the outlet's usual salesman is shown from its other lines.
- Outlet names repeat across branches (three outlets are called Toko Sinar Abadi), so every figure groups by outlet code.

A weak outlet is one with the lowest net sales over the period as a share of the median outlet of its own type (grosir, toko kelontong, warung, minimarket), so a warung is never compared with a wholesaler. The reasons under each outlet are checks against the same peers: a fall of 30% or more month on month, no order in 14 days, fewer than half the invoices of a typical peer, fewer than half the product range. Thresholds live in `src/config/sales.ts`.

## Access
The org tree is the sales organisation: PT Dua Kelinci, National Sales (Head of Sales, every region), Regional Sales with one team per region (a row filter `region = {unit.region}` on sales lines and outlets), and Brand Management (a row filter `brand = {user.brand}`). The dashboard API and every agent tool read through the same filters, so a Head of Region asking for another region gets their own. The Commercial Director is the company admin.

## Palette
Backdrop: warm paper under office light. Accent: a deep chilli red from the brand's packaging, used for the headline change, the primary action, the grid's heat and the weak list. Tones stay semantic: green for growth, red for decline and for the weak outlets, amber for rows cleaning dropped.

## Decisions
- Kept from the Harbor Point fork: sign-in, the org tree with inherited row filters, governed reads with the access trail, confirmations for anything that leaves the system, the hash-chained audit log, the admin console and the agent runtime. Removed: the order inbox, triage pipeline, order rules, email ingest and their screens and tests.
- The summary is built from the figures in code, not written by the model, so it is the same every time, runs on a machine with no AI login, and never holds a number the dashboard does not show. The agent may shorten it in chat; it may not add figures.
- The summary is one paragraph in Bahasa Indonesia, plain text, at most Telegram's 4,096 characters. Sending uses the Bot API with `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`; the dashboard's Send rebuilds the text on the server for the person's view, so the browser cannot post anything else.
- The last month in the export is compared with the month before. The weakest outlets are judged over the whole period, because two months of a warung's small orders are a fairer sample than one.
- The UI is in English like the rest of the platform; amounts and dates follow the workspace locale `id-ID`.
- Every route lives in `src/config/routes.ts`, every number in `src/config/*`, every user-facing word in `src/copy/*`.
