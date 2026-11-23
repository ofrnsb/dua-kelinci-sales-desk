// Reads the sales export and cleans it the way a sales analyst would by hand, but every change is written down:
// region spellings fold to the company's six regions, stray spaces go, exact repeats of a line are dropped, returns
// stay in (they are real negative sales), and a blank salesman stays blank rather than being guessed.
import { ISO_DATE, OUTLET_ID, REGION_ALIASES, REGIONS, RETURN_INVOICE, SALES_COLUMNS } from "../../config/sales.ts";
import { CLEAN as T } from "../../copy/sales.ts";
import type { Cleaned, Issue, SaleLine } from "./types.ts";

/** RFC 4180 rows: quoted fields may hold commas, quotes ("") and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

const squash = (v: string) => v.replace(/\s+/g, " ").trim();
const foldKey = (v: string) => squash(v).toLowerCase();
const CANON = new Map<string, string>([...REGIONS.map((r) => [r.toLowerCase(), r] as const), ...Object.entries(REGION_ALIASES)]);

/** The company's name for a region spelling, or null when it is not one of the six. */
export function canonicalRegion(raw: string): string | null {
  return CANON.get(foldKey(raw)) ?? null;
}

const int = (v: string): number | null => (/^-?\d+$/.test(v.trim()) ? Number(v.trim()) : null);

export class ExportError extends Error {}

/** Cleans the export. Throws ExportError when the file is not this export at all (wrong header); row problems are issues. */
export function cleanSales(text: string): Cleaned {
  const [header, ...body] = parseCsv(text);
  const cols = (header ?? []).map((h) => h.trim().toLowerCase());
  if (cols.join(",") !== SALES_COLUMNS.join(",")) throw new ExportError(T.badHeader(SALES_COLUMNS.join(", ")));

  const lines: SaleLine[] = [];
  const issues: Issue[] = [];
  const seen = new Map<string, number>();
  body.forEach((cells, i) => {
    const row = i + 2;
    if (cells.length !== SALES_COLUMNS.length) { issues.push({ row, kind: "rejected", action: "dropped", detail: T.wrongWidth(cells.length, SALES_COLUMNS.length), region: null }); return; }
    const raw = Object.fromEntries(SALES_COLUMNS.map((c, k) => [c, cells[k]])) as Record<(typeof SALES_COLUMNS)[number], string>;
    const region = canonicalRegion(raw.region);
    const note = (kind: Issue["kind"], action: Issue["action"], detail: string) => issues.push({ row, kind, action, detail, region });

    const key = cells.map(squash).join("\u0001");
    const first = seen.get(key);
    if (first) { note("duplicate", "dropped", T.duplicate(first)); return; }
    seen.set(key, row);

    const [qty, price, gross, discount, net] = [raw.qty_carton, raw.price_per_carton_idr, raw.gross_sales_idr, raw.discount_idr, raw.net_sales_idr].map(int);
    const outletId = squash(raw.outlet_id).toUpperCase();
    if (!ISO_DATE.test(raw.date.trim()) || !OUTLET_ID.test(outletId) || qty === null || price === null || gross === null || discount === null || net === null) {
      note("rejected", "dropped", T.unreadable); return;
    }

    if (region && region !== raw.region) note("region_spelling", "fixed", T.region(raw.region, region));
    if (!region) note("rejected", "kept", T.unknownRegion(raw.region));
    const name = squash(raw.outlet_name);
    if (name !== raw.outlet_name) note("name_spacing", "fixed", T.spacing(name));
    const salesman = squash(raw.salesman) || null;
    if (!salesman) note("missing_salesman", "kept", T.noSalesman);
    const invoiceNo = squash(raw.invoice_no).toUpperCase();
    const isReturn = RETURN_INVOICE.test(invoiceNo) || qty < 0;
    if (isReturn) note("return", "kept", T.returned(qty, net));
    if (qty * price !== gross || gross - discount !== net) note("amount_mismatch", "kept", T.mismatch);

    lines.push({
      row, date: raw.date.trim(), invoiceNo, region: region ?? squash(raw.region), branch: squash(raw.branch), outletId, outletName: name,
      outletType: squash(raw.outlet_type), salesman, brand: squash(raw.brand), sku: squash(raw.sku), qty, price, gross, discount, net, isReturn,
    });
  });
  return { lines, issues, rowsRead: body.length };
}
