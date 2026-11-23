// Dua Kelinci's sales data: where the read-only export lives, where the working database is built from it, and the
// connection the agent reads it through. The working database is rebuilt from the export by `npm run reset`.
export const DATA_PACK_DIR = "data-pack/dua-kelinci";
export const DATA_PACK_SALES = `${DATA_PACK_DIR}/sales.csv`;
export const ERP_DB = "data/systems/dk_sales.sqlite";

export const ERP_CONNECTION = { id: "conn-sales", code: "SALES", name: "Dua Kelinci sales (QAD export)" } as const;

export const ERP_TABLES = {
  lines: "sales_lines",
  outlets: "outlets",
  products: "products",
  issues: "import_issues",
  imports: "sales_imports",
} as const;
