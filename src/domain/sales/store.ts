// Reads the working sales database within what a person may see: the row filters their team's grant sets (a Head of
// Region sees one region, a Brand Manager one brand) apply to every line, issue and figure before anything is counted.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { ERP_CONNECTION, ERP_DB, ERP_TABLES as T } from "../../config/erp.ts";
import { env } from "../../config/env.ts";
import type { Effective } from "../../platform/contract.ts";
import { scopeOf } from "../../platform/policy.ts";
import { benchmarkOf, type Benchmark } from "./metrics.ts";
import type { Issue, SaleLine } from "./types.ts";

const g = globalThis as unknown as { dkSalesDb?: { db: Database.Database; ino: number } };

/** The working database, reopened when `npm run reset` has rebuilt the file under a running server. */
export function salesDb(): Database.Database {
  const file = path.resolve(env.erpDb ?? ERP_DB);
  const ino = fs.statSync(file).ino;
  if (g.dkSalesDb?.db.open && g.dkSalesDb.ino === ino) return g.dkSalesDb.db;
  g.dkSalesDb?.db.close();
  g.dkSalesDb = { db: new Database(file, { readonly: true, fileMustExist: true }), ino };
  return g.dkSalesDb.db;
}

/** The columns a row filter may name; anything else in a grant is refused rather than put into SQL. */
const FILTERABLE = new Set(["region", "branch", "brand", "outlet_id", "salesman", "sku"]);

type Where = { sql: string; args: string[] };

function where(filters: { column: string; op: "eq" | "in"; value: string | string[] }[], alias: string): Where {
  const parts: string[] = [];
  const args: string[] = [];
  for (const f of filters) {
    if (!FILTERABLE.has(f.column)) throw new Error(`Row filter on ${f.column} is not supported for sales lines.`);
    const values = Array.isArray(f.value) ? f.value : [f.value];
    if (!values.length) { parts.push("0"); continue; }
    parts.push(`${alias}.${f.column} IN (${values.map(() => "?").join(", ")})`);
    args.push(...values);
  }
  return { sql: parts.length ? `WHERE ${parts.join(" AND ")}` : "", args };
}

/** What the person may see, and the company-wide yardstick (only per-type medians and the range, never rows). */
export type Visible = { lines: SaleLine[]; issues: Issue[]; rowsRead: number; filters: string[]; benchmark: Benchmark };

type LineRow = {
  line_id: number; invoice_date: string; invoice_no: string; region: string; branch: string; outlet_id: string; outlet_name: string;
  outlet_type: string; salesman: string | null; brand: string; sku: string; qty_carton: number; price_per_carton_idr: number;
  gross_sales_idr: number; discount_idr: number; net_sales_idr: number; is_return: number;
};

const toLine = (r: LineRow): SaleLine => ({
  row: r.line_id, date: r.invoice_date, invoiceNo: r.invoice_no, region: r.region, branch: r.branch, outletId: r.outlet_id,
  outletName: r.outlet_name, outletType: r.outlet_type, salesman: r.salesman, brand: r.brand, sku: r.sku, qty: r.qty_carton,
  price: r.price_per_carton_idr, gross: r.gross_sales_idr, discount: r.discount_idr, net: r.net_sales_idr, isReturn: r.is_return === 1,
});

/** Everything this person may see, or null when sales data is outside their team's scope. */
export function visibleSales(eff: Effective, db = salesDb()): Visible | null {
  const scope = scopeOf(eff, ERP_CONNECTION.id, T.lines);
  if (!scope) return null;
  const w = where(scope.rowFilters, "l");
  const select = (wh: Where) => (db.prepare(`SELECT l.*, o.outlet_name, o.outlet_type FROM ${T.lines} l JOIN ${T.outlets} o ON o.outlet_id = l.outlet_id ${wh.sql} ORDER BY l.line_id`).all(...wh.args) as LineRow[]).map(toLine);
  const lines = select(w);
  const benchmark = benchmarkOf(scope.rowFilters.length ? select({ sql: "", args: [] }) : lines);
  // A filtered view sees the issues on its own lines; a dropped row has no line, so it follows its region when only the region is filtered.
  const counted = new Set(lines.map((l) => l.row));
  const onlyRegion = scope.rowFilters.every((f) => f.column === "region");
  const regions = new Set(scope.rowFilters.flatMap((f) => (Array.isArray(f.value) ? f.value : [f.value])));
  const issues = (db.prepare(`SELECT source_row, kind, action, detail, region FROM ${T.issues} ORDER BY source_row, issue_id`).all() as { source_row: number; kind: Issue["kind"]; action: Issue["action"]; detail: string; region: string | null }[])
    .filter((i) => !scope.rowFilters.length || counted.has(i.source_row) || (i.action === "dropped" && onlyRegion && i.region !== null && regions.has(i.region)))
    .map((i): Issue => ({ row: i.source_row, kind: i.kind, action: i.action, detail: i.detail, region: i.region }));
  const meta = db.prepare(`SELECT rows_read FROM ${T.imports} ORDER BY imported_at DESC LIMIT 1`).get() as { rows_read: number } | undefined;
  return {
    lines, issues, benchmark, rowsRead: meta?.rows_read ?? lines.length,
    filters: scope.rowFilters.map((f) => `${f.column}: ${Array.isArray(f.value) ? f.value.join(", ") : f.value}`),
  };
}
