// Every sentence the sales features say: what cleaning did to a row, the dashboard's labels, why an outlet is weak,
// the Telegram summary (in Bahasa Indonesia, the language its readers work in) and the agent tools' words.
import type { IssueKind, WeakReason } from "../domain/sales/types.ts";

const nf = (o: Intl.NumberFormatOptions = {}) => new Intl.NumberFormat("id-ID", o);

/** Rupiah as a sales manager says it: Rp878,4 juta, Rp1,73 miliar, Rp528 ribu. */
export function rupiah(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (a >= 1e9) return `${sign}Rp${nf({ maximumFractionDigits: 2 }).format(a / 1e9)} miliar`;
  if (a >= 1e6) return `${sign}Rp${nf({ maximumFractionDigits: 1 }).format(a / 1e6)} juta`;
  if (a >= 1e3) return `${sign}Rp${nf({ maximumFractionDigits: 0 }).format(a / 1e3)} ribu`;
  return `${sign}Rp${nf().format(a)}`;
}
const pct = (x: number) => `${nf({ maximumFractionDigits: 1 }).format(Math.abs(x) * 100)}%`;
/** "+92,4%", "−13,9%". */
export const signedId = (x: number | null) => (x === null ? "" : `${x >= 0 ? "+" : "−"}${pct(x)}`);
/** "naik 2,8%", "turun 13,9%", "stabil". */
export const trendId = (x: number | null) => (x === null ? "" : Math.abs(x) < 0.005 ? "stabil" : `${x > 0 ? "naik" : "turun"} ${pct(x)}`);
const MONTHS_ID = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
export const monthId = (ym: string) => `${MONTHS_ID[Number(ym.slice(5, 7)) - 1] ?? ym} ${ym.slice(0, 4)}`;
const listId = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} dan ${xs[xs.length - 1]}`);

export const CLEAN = {
  badHeader: (cols: string) => `This is not the sales export: the first line must be exactly ${cols}.`,
  wrongWidth: (got: number, want: number) => `${got} fields instead of ${want}; the row is not counted.`,
  duplicate: (first: number) => `An exact repeat of row ${first}; counted once.`,
  unreadable: "A date, outlet code or amount could not be read; the row is not counted.",
  region: (from: string, to: string) => `Region "${from}" read as ${to}.`,
  unknownRegion: (r: string) => `"${r}" is not one of the six sales regions; it is shown as written.`,
  spacing: (name: string) => `Extra spaces removed from "${name}".`,
  noSalesman: "No salesman on this line; it still counts for the outlet, region and brand.",
  returned: (qty: number, net: number) => `A return of ${Math.abs(qty)} cartons (${rupiah(net)}); it lowers net sales.`,
  mismatch: "Quantity × price, less discount, does not equal net sales; net sales is used as written.",
} as const;

export const ISSUE_LABEL: Record<IssueKind, string> = {
  duplicate: "Repeated lines removed",
  region_spelling: "Region spellings merged",
  name_spacing: "Outlet names tidied",
  missing_salesman: "Lines without a salesman",
  return: "Returns counted",
  amount_mismatch: "Amounts that do not add up",
  rejected: "Rows not counted",
};

/** Why an outlet is on the weak list, in the words a Head of Sales uses. `money` formats rupiah for the screen. */
export function reasonText(r: WeakReason, money: (n: number) => string): string {
  switch (r.kind) {
    case "below_peers": return `${Math.round(r.index * 100)}% of a typical ${r.type} (${money(r.peerMedian)})`;
    case "falling": return `Down ${Math.round(Math.abs(r.change) * 100)}% on the month before`;
    case "lapsed": return `No order in the last ${r.days} days`;
    case "few_invoices": return `${r.invoices} invoices; a typical outlet of its kind has ${Math.round(r.peerInvoices)}`;
    case "narrow_range": return `Buys ${r.skus} of ${r.range} products`;
  }
}

export const SUMMARY_ID = {
  company: "Dua Kelinci",
  /** Opening: the scope, the month, net sales and its trend. */
  opening: (scope: string, month: string, net: string, trend: string, prevMonth: string | null, prevNet: string) =>
    `Ringkasan penjualan ${scope}, ${month}: net sales ${net}${prevMonth && trend ? `, ${trend} dari ${prevMonth} (${prevNet})` : ""}.`,
  biggest: (what: "Region" | "Branch", name: string, net: string, trend: string) => `${what} terbesar ${name} (${net}${trend ? `, ${trend}` : ""})`,
  movers: (up: string | null, upTrend: string, down: string | null, downTrend: string) =>
    [up && `${up} tumbuh paling cepat (${upTrend})`, down && `${down} turun paling dalam (${downTrend})`].filter(Boolean).join(" dan "),
  brand: (name: string, share: string, up: string | null, upTrend: string, down: string | null, downTrend: string) =>
    `Brand terbesar ${name} (${share} dari net sales bulan ini)` +
    (up || down ? `; ${[up && `${up} naik paling kencang (${upTrend})`, down && `${down} paling melemah (${downTrend})`].filter(Boolean).join(", ")}` : "") + ".",
  weakest: (n: number, outlets: string[], total: string, gap: "far" | "below" | "lowest") =>
    `${n === 1 ? "Outlet terlemah" : `${n} outlet terlemah`} selama periode ini: ${listId(outlets)}; total ${total}, ${{ far: "jauh di bawah outlet sejenis", below: "di bawah outlet sejenis", lowest: "paling rendah dibanding outlet sejenis" }[gap]}, jadi minta salesman-nya kunjungi minggu ini.`,
  outlet: (name: string, id: string, branch: string) => `${name} (${id}, ${branch})`,
  notes: (parts: string[]) => (parts.length ? `Catatan data: ${listId(parts)}.` : ""),
  duplicates: (n: number) => `${n} baris dobel dibuang`,
  returns: (n: number, total: string) => `${n} retur senilai ${total} ikut mengurangi net sales`,
  noSalesman: (n: number) => `${n} baris tanpa nama salesman`,
  empty: (scope: string) => `Belum ada data penjualan untuk ${scope}.`,
} as const;

export const SALES_UI = {
  title: "Sales by region and brand",
  period: (from: string, to: string, total: string) => `${total} from ${from} to ${to}`,
  netSales: "Net sales",
  total: (m: string) => `Total, ${m}`,
  vsPrev: (m: string) => `vs ${m}`,
  invoices: "Invoices",
  outlets: "Outlets",
  returns: "Returns",
  region: "Region",
  branch: "Branch",
  brand: "Brand",
  allRegions: "All regions",
  allBrands: "All brands",
  scopeNote: (s: string) => `Your view: ${s} only`,
  share: "Share",
  change: "Change",
  noPrev: "new",
  grid: "Region by brand, last month",
  gridCaption: (last: string, prev: string | null) => (prev ? `Net sales in ${last}; the arrow is the change from ${prev}.` : `Net sales in ${last}.`),
  weakest: (n: number) => `${n} weakest outlets`,
  weakestCaption: "Lowest net sales against outlets of the same type, over the whole period.",
  noWeak: "No outlets in this view.",
  askOutlet: "Ask the agent",
  askOutletPrompt: (name: string, id: string) => `Why is ${name} (${id}) one of the weakest outlets, and what should its salesman do this week?`,
  askCell: (region: string, brand: string) => `How is ${brand} doing in ${region}, branch by branch, and which outlets are pulling it down?`,
  lastOrder: (d: string) => `Last order ${d}`,
  salesman: (s: string | null) => (s ? `Salesman ${s}` : "No salesman recorded"),
  summary: "Telegram summary",
  summaryCaption: "One paragraph for a sales manager, for the view above.",
  copy: "Copy",
  copied: "Copied",
  send: "Send to Telegram",
  sending: "Sending",
  sent: (chat: string) => `Sent to ${chat}`,
  telegramOff: "Sending to Telegram isn't connected yet. Copy the summary and paste it into the managers' group.",
  telegramFailed: "Telegram did not take the message",
  quality: "Data checks",
  showRows: "Show rows",
  hideRows: "Hide rows",
  qualityLine: (read: number, counted: number) => `${read} rows read, ${counted} counted`,
  qualityRows: (n: number) => `${n} rows`,
  qualityRow: (row: number) => `Row ${row}`,
  loadFailed: "Could not load the sales figures",
  empty: { title: "No sales in this view", body: "Pick another region or brand to see its sales." },
} as const;

export const SALES_LINES_LABEL = "Sales lines";

export const SALES_TOOLS = {
  outOfScope: "Sales data is outside this team's scope.",
  overview: {
    description: "Net sales for the period and its last two months, by region, branch and brand, with the five weakest outlets. Optional region and brand narrow it. Use it before any statement about totals, trends or weak outlets.",
    region: "One of the six sales regions, exactly as the company names it (for example Jawa Barat).",
    brand: "A brand name, for example Sukro.",
    running: "Reading sales figures",
    done: "Read sales figures",
  },
  outlet: {
    description: "One outlet's sales: month by month, by brand and SKU, its invoices and salesman, and how it compares with outlets of its type.",
    id: "The outlet code, for example OUT1045. Outlet names repeat across branches, so always use the code.",
    running: (id: string) => `Reading outlet ${id}`,
    done: (id: string) => `Read outlet ${id}`,
    unknown: (id: string) => `No outlet ${id} in the sales data you may see.`,
  },
  summary: {
    description: "The one-paragraph Telegram summary for a sales manager, in Bahasa Indonesia, built from the same figures as the dashboard. Optional region narrows it.",
    running: "Writing the summary",
    done: "Wrote the summary",
  },
  send: {
    description: "Propose sending a summary to the sales managers' Telegram chat. Nothing is sent until the person presses Confirm.",
    text: "The exact message, plain text, at most 4096 characters.",
    running: "Preparing the Telegram message",
    done: "Telegram message ready to confirm",
    title: "Send the summary to Telegram",
    consequence: "Everyone in the sales managers' Telegram chat reads it.",
    off: "Sending to Telegram isn't connected on this installation; give the person the text to copy and paste into the group instead.",
    receipt: { chat: "Chat", message: "Message", sent: "Sent" },
  },
} as const;
