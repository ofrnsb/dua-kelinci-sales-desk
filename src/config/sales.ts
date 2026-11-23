// The numbers the sales desk runs on: the export's columns, how region spellings fold together, what makes an outlet
// weak, and Telegram's limits. Every threshold the dashboard, the summary and the agent use lives here.

/** The export's header, in order. A file with any other header is refused rather than guessed at. */
export const SALES_COLUMNS = [
  "date", "invoice_no", "region", "branch", "outlet_id", "outlet_name", "outlet_type", "salesman", "brand", "sku",
  "qty_carton", "price_per_carton_idr", "gross_sales_idr", "discount_idr", "net_sales_idr",
] as const;
export type SalesColumn = (typeof SALES_COLUMNS)[number];

/** The sales regions as the company names them. Any spelling that folds to one of these (case, spaces, a short form) is that region. */
export const REGIONS = ["Jabodetabek", "Jawa Barat", "Jawa Tengah", "Jawa Timur", "Sumatera", "Kalimantan"] as const;
export const REGION_ALIASES: Record<string, (typeof REGIONS)[number]> = {
  jabar: "Jawa Barat", jateng: "Jawa Tengah", jatim: "Jawa Timur", jabodetabek: "Jabodetabek", jakarta: "Jabodetabek",
  sumatra: "Sumatera", kalimantan: "Kalimantan",
};

/** Returns are their own invoice series in the export. */
export const RETURN_INVOICE = /^RTR/i;
export const OUTLET_ID = /^OUT\d{3,6}$/;
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const WEAK = {
  /** How many outlets the dashboard and the summary flag. */
  count: 5,
  /** An outlet with no invoice in this many days before the export's last day has lapsed. */
  lapsedDays: 14,
  /** A month-on-month fall at least this steep is called out as a reason. */
  dropShare: 0.3,
  /** Buying fewer than this share of the range is called out as a reason. */
  narrowRangeShare: 0.5,
  /** Below this share of the median the summary says "far below". */
  farBelow: 0.5,
} as const;

export const TELEGRAM = {
  api: "https://api.telegram.org",
  /** Telegram's limit for one message. */
  maxChars: 4096,
  timeoutMs: 10_000,
} as const;
