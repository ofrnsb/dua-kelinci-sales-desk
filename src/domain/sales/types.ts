// One invoice line after cleaning, what cleaning found, and the shapes the dashboard, summary and agent share.

export type SaleLine = {
  /** The row's line number in the export (header is line 1), so every figure traces back to the file. */
  row: number;
  date: string;
  invoiceNo: string;
  region: string;
  branch: string;
  outletId: string;
  outletName: string;
  outletType: string;
  /** null when the export left it blank. */
  salesman: string | null;
  brand: string;
  sku: string;
  qty: number;
  price: number;
  gross: number;
  discount: number;
  net: number;
  isReturn: boolean;
};

export type IssueKind = "duplicate" | "region_spelling" | "name_spacing" | "missing_salesman" | "return" | "amount_mismatch" | "rejected";
/** What cleaning did with one row: `dropped` rows are not counted, `fixed` rows are counted as corrected, `kept` rows are counted as they are. */
export type Issue = { row: number; kind: IssueKind; action: "dropped" | "fixed" | "kept"; detail: string; region: string | null };

export type Cleaned = { lines: SaleLine[]; issues: Issue[]; rowsRead: number };

export type Scope = { regions: string[] | null; brands: string[] | null };

/** One row of a breakdown: the whole period, the month before the last and the last month, and its share of the period. */
export type Share = { key: string; net: number; prev: number; last: number; change: number | null; share: number };

export type WeakOutlet = {
  outletId: string; name: string; type: string; branch: string; region: string; salesman: string | null;
  net: number; prev: number; last: number; change: number | null;
  invoices: number; skus: number; lastOrder: string; daysSinceOrder: number;
  peerMedian: number; index: number;
  reasons: WeakReason[];
};
export type WeakReason =
  | { kind: "below_peers"; index: number; peerMedian: number; type: string }
  | { kind: "falling"; change: number }
  | { kind: "lapsed"; days: number }
  | { kind: "few_invoices"; invoices: number; peerInvoices: number }
  | { kind: "narrow_range"; skus: number; range: number };

export type Months = { prev: string | null; last: string };

export type Overview = {
  months: Months;
  firstDay: string;
  lastDay: string;
  net: number;
  lastNet: number;
  prevNet: number;
  change: number | null;
  invoices: number;
  outlets: number;
  returns: number;
  byRegion: Share[];
  byBranch: Share[];
  byBrand: Share[];
  /** region -> brand -> net of the last month and the one before, for the region by brand grid. */
  grid: { region: string; brand: string; net: number; prev: number }[];
  weakest: WeakOutlet[];
};
