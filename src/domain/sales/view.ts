// What one person sees for one choice of region and brand: the figures, the weakest outlets judged against everything
// they may see, the Telegram paragraph for exactly that view, and what cleaning did to the rows behind it.
import { REGIONS } from "../../config/sales.ts";
import { SUMMARY_ID } from "../../copy/sales.ts";
import type { Effective } from "../../platform/contract.ts";
import { overview } from "./metrics.ts";
import { visibleSales } from "./store.ts";
import { summaryText } from "./summary.ts";
import { telegramReady } from "./telegram.ts";
import type { Issue, IssueKind, Overview } from "./types.ts";

export type Choice = { region?: string | null; brand?: string | null };

export type SalesView = Overview & {
  choice: { region: string | null; brand: string | null };
  /** What the person may pick from: only regions and brands inside their scope. */
  regions: string[];
  brands: string[];
  /** The grant's row filters in words ("region: Jawa Barat"), empty for the whole company. */
  scopeFilters: string[];
  summary: string;
  telegram: boolean;
  quality: { rowsRead: number; counted: number; groups: { kind: IssueKind; action: Issue["action"]; count: number; rows: { row: number; detail: string }[] }[] };
};

const order = (xs: Iterable<string>, ranked: readonly string[] = []) =>
  [...new Set(xs)].sort((a, b) => (ranked.indexOf(a) + 1 || 99) - (ranked.indexOf(b) + 1 || 99) || a.localeCompare(b));

/** null when sales data is outside the person's scope. A region or brand they cannot see narrows to nothing, never widens. */
export function salesView(eff: Effective, choice: Choice = {}): SalesView | null {
  const visible = visibleSales(eff);
  if (!visible) return null;
  const regions = order(visible.lines.map((l) => l.region), REGIONS);
  const brandTotals = new Map<string, number>();
  for (const l of visible.lines) brandTotals.set(l.brand, (brandTotals.get(l.brand) ?? 0) + l.net);
  const brands = [...brandTotals].sort((a, b) => b[1] - a[1]).map(([b]) => b);
  const region = choice.region && regions.includes(choice.region) ? choice.region : null;
  const brand = choice.brand && brands.includes(choice.brand) ? choice.brand : null;

  const lines = visible.lines.filter((l) => (!region || l.region === region) && (!brand || l.brand === brand));
  const rows = new Set(lines.map((l) => l.row));
  const issues = visible.issues.filter((i) => (region || brand ? rows.has(i.row) || (i.action === "dropped" && !brand && i.region === region) : true));
  const o = overview(lines, visible.lines, visible.benchmark);

  const scopeName = [brand ?? (brands.length === 1 ? brands[0] : null), region ?? (regions.length === 1 ? regions[0] : null)].filter(Boolean).join(" ") || SUMMARY_ID.company;
  const groups = new Map<string, SalesView["quality"]["groups"][number]>();
  for (const i of issues) {
    const k = `${i.kind}:${i.action}`;
    const gr = groups.get(k) ?? { kind: i.kind, action: i.action, count: 0, rows: [] };
    gr.count++;
    gr.rows.push({ row: i.row, detail: i.detail });
    groups.set(k, gr);
  }
  return {
    ...o,
    choice: { region, brand },
    regions, brands,
    scopeFilters: visible.filters,
    summary: summaryText(o, scopeName, issues),
    telegram: telegramReady(),
    quality: { rowsRead: region || brand || visible.filters.length ? lines.length + issues.filter((i) => i.action === "dropped").length : visible.rowsRead, counted: lines.length, groups: [...groups.values()] },
  };
}
