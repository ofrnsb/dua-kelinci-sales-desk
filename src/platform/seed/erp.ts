// Builds the working sales database from the read-only export: cleaned invoice lines with typed columns and keys,
// the outlets and products they name, and every change cleaning made. Every reset rebuilds it from the export.
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { DATA_PACK_SALES, ERP_DB, ERP_TABLES as T } from "../../config/erp.ts";
import { cleanSales } from "../../domain/sales/clean.ts";

const SCHEMA = `
CREATE TABLE ${T.outlets} (
  outlet_id TEXT PRIMARY KEY, outlet_name TEXT NOT NULL, outlet_type TEXT NOT NULL, branch TEXT NOT NULL, region TEXT NOT NULL);
CREATE TABLE ${T.products} (
  sku TEXT PRIMARY KEY, brand TEXT NOT NULL, price_per_carton_idr INTEGER NOT NULL);
CREATE TABLE ${T.lines} (
  line_id INTEGER PRIMARY KEY, invoice_date TEXT NOT NULL, invoice_no TEXT NOT NULL, region TEXT NOT NULL, branch TEXT NOT NULL,
  outlet_id TEXT NOT NULL REFERENCES ${T.outlets}, salesman TEXT, brand TEXT NOT NULL, sku TEXT NOT NULL REFERENCES ${T.products},
  qty_carton INTEGER NOT NULL, price_per_carton_idr INTEGER NOT NULL, gross_sales_idr INTEGER NOT NULL, discount_idr INTEGER NOT NULL,
  net_sales_idr INTEGER NOT NULL, is_return INTEGER NOT NULL CHECK (is_return IN (0, 1)));
CREATE INDEX ${T.lines}_region ON ${T.lines} (region, brand);
CREATE INDEX ${T.lines}_outlet ON ${T.lines} (outlet_id, invoice_date);
CREATE TABLE ${T.issues} (
  issue_id INTEGER PRIMARY KEY, source_row INTEGER NOT NULL, kind TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL, region TEXT);
CREATE TABLE ${T.imports} (
  source_file TEXT NOT NULL, rows_read INTEGER NOT NULL, lines_counted INTEGER NOT NULL, imported_at TEXT NOT NULL);
`;

function removeDatabase(file: string): void {
  for (const f of [file, `${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true });
}

/** Rebuilds the working database from the export at `source` into `target`. Returns the absolute path of the database. */
export function seedErp(target = ERP_DB, source = DATA_PACK_SALES): string {
  const { lines, issues, rowsRead } = cleanSales(fs.readFileSync(path.resolve(source), "utf8"));
  const file = path.resolve(target);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  removeDatabase(file);
  const db = new Database(file);
  try {
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    db.exec(SCHEMA);
    const outlet = db.prepare(`INSERT INTO ${T.outlets} VALUES (?, ?, ?, ?, ?) ON CONFLICT (outlet_id) DO UPDATE SET outlet_name = excluded.outlet_name, outlet_type = excluded.outlet_type, branch = excluded.branch, region = excluded.region`);
    const product = db.prepare(`INSERT INTO ${T.products} VALUES (?, ?, ?) ON CONFLICT (sku) DO UPDATE SET brand = excluded.brand, price_per_carton_idr = excluded.price_per_carton_idr`);
    const line = db.prepare(`INSERT INTO ${T.lines} VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const productOnce = db.prepare(`INSERT OR IGNORE INTO ${T.products} VALUES (?, ?, ?)`);
    const issue = db.prepare(`INSERT INTO ${T.issues} (source_row, kind, action, detail, region) VALUES (?, ?, ?, ?, ?)`);
    db.transaction(() => {
      // Lines are in date order, so an outlet's and a product's latest line names them.
      for (const l of [...lines].sort((a, b) => a.date.localeCompare(b.date) || a.row - b.row)) {
        outlet.run(l.outletId, l.outletName, l.outletType, l.branch, l.region);
        (l.isReturn ? productOnce : product).run(l.sku, l.brand, l.price);
      }
      for (const l of lines) {
        line.run(l.row, l.date, l.invoiceNo, l.region, l.branch, l.outletId, l.salesman, l.brand, l.sku, l.qty, l.price, l.gross, l.discount, l.net, l.isReturn ? 1 : 0);
      }
      for (const i of issues) issue.run(i.row, i.kind, i.action, i.detail, i.region);
      db.prepare(`INSERT INTO ${T.imports} VALUES (?, ?, ?, ?)`).run(path.basename(source), rowsRead, lines.length, new Date().toISOString());
    })();
  } finally {
    db.close();
  }
  return file;
}
