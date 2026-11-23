// The figures a sales manager reads: net sales by region, branch and brand for the period and its last two months,
// and the outlets that sell least against outlets of their own kind. Pure functions over cleaned lines.
import { WEAK } from "../../config/sales.ts";
import type { Months, Overview, SaleLine, Share, WeakOutlet, WeakReason } from "./types.ts";

const DAY = 864e5;
const monthOf = (date: string) => date.slice(0, 7);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
const growth = (last: number, prev: number) => (prev > 0 ? (last - prev) / prev : null);

export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** The export's last month and the one before it (null when the data covers one month). */
export function monthsOf(lines: SaleLine[]): { prev: string | null; last: string } {
  const months = [...new Set(lines.map((l) => monthOf(l.date)))].sort();
  return { last: months[months.length - 1] ?? "", prev: months[months.length - 2] ?? null };
}

function breakdown(lines: SaleLine[], keyOf: (l: SaleLine) => string, months: { prev: string | null; last: string }): Share[] {
  const acc = new Map<string, { net: number; prev: number; last: number }>();
  for (const l of lines) {
    const a = acc.get(keyOf(l)) ?? { net: 0, prev: 0, last: 0 };
    a.net += l.net;
    const m = monthOf(l.date);
    if (m === months.last) a.last += l.net;
    else if (m === months.prev) a.prev += l.net;
    acc.set(keyOf(l), a);
  }
  const total = [...acc.values()].reduce((s, a) => s + a.net, 0);
  return [...acc].map(([key, a]) => ({ key, ...a, change: growth(a.last, a.prev), share: total > 0 ? a.net / total : 0 }))
    .sort((x, y) => y.net - x.net || x.key.localeCompare(y.key));
}

type OutletStats = Omit<WeakOutlet, "peerMedian" | "index" | "reasons">;

function outletStats(lines: SaleLine[], months: { prev: string | null; last: string }, lastDay: string): OutletStats[] {
  const by = new Map<string, SaleLine[]>();
  for (const l of lines) by.set(l.outletId, [...(by.get(l.outletId) ?? []), l]);
  return [...by].map(([outletId, ls]) => {
    const latest = ls.reduce((a, b) => (b.date > a.date ? b : a));
    const sold = ls.filter((l) => !l.isReturn);
    const people = new Map<string, number>();
    for (const l of ls) if (l.salesman) people.set(l.salesman, (people.get(l.salesman) ?? 0) + 1);
    const salesman = [...people].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
    const net = ls.reduce((s, l) => s + l.net, 0);
    const prev = ls.filter((l) => monthOf(l.date) === months.prev).reduce((s, l) => s + l.net, 0);
    const last = ls.filter((l) => monthOf(l.date) === months.last).reduce((s, l) => s + l.net, 0);
    const lastOrder = sold.reduce((d, l) => (l.date > d ? l.date : d), "") || latest.date;
    return {
      outletId, name: latest.outletName, type: latest.outletType, branch: latest.branch, region: latest.region, salesman,
      net, prev, last, change: months.prev ? growth(last, prev) : null,
      invoices: new Set(sold.map((l) => l.invoiceNo)).size, skus: new Set(sold.map((l) => l.sku)).size,
      lastOrder, daysSinceOrder: daysBetween(lastOrder, lastDay),
    };
  });
}

/** What a typical outlet of each type sells over the period, its invoices, and the product range: the yardstick. */
export type Benchmark = { byType: Record<string, { net: number; invoices: number }>; range: number; months: Months; lastDay: string };

export function benchmarkOf(lines: SaleLine[]): Benchmark {
  const months = monthsOf(lines);
  const lastDay = lines.reduce((d, l) => (l.date > d ? l.date : d), "");
  const all = outletStats(lines, months, lastDay);
  const byType: Benchmark["byType"] = {};
  for (const type of new Set(all.map((o) => o.type))) {
    const same = all.filter((o) => o.type === type);
    byType[type] = { net: median(same.map((o) => o.net)), invoices: median(same.map((o) => o.invoices)) };
  }
  return { byType, range: new Set(lines.map((l) => l.sku)).size, months, lastDay };
}

/**
 * The weakest outlets: lowest net sales as a share of the median outlet of the same type (a warung is compared with
 * warungs, not with a grosir). `peers` holds each shown outlet's full sales; `bench` is the yardstick, normally the
 * whole company's, so a region with one minimarket still compares it with minimarkets elsewhere.
 */
export function weakestOutlets(lines: SaleLine[], peers: SaleLine[], count: number = WEAK.count, bench: Benchmark = benchmarkOf(peers)): WeakOutlet[] {
  if (!lines.length) return [];
  const { range } = bench;
  const shown = new Set(lines.map((l) => l.outletId));
  const all = outletStats(peers.filter((l) => shown.has(l.outletId)), bench.months, bench.lastDay);
  return all.map((o) => {
    const peer = bench.byType[o.type] ?? { net: 0, invoices: 0 };
    const index = peer.net > 0 ? o.net / peer.net : 0;
    const reasons: WeakReason[] = [{ kind: "below_peers", index, peerMedian: peer.net, type: o.type }];
    if (o.change !== null && o.change <= -WEAK.dropShare) reasons.push({ kind: "falling", change: o.change });
    if (o.daysSinceOrder >= WEAK.lapsedDays) reasons.push({ kind: "lapsed", days: o.daysSinceOrder });
    if (o.invoices < peer.invoices / 2) reasons.push({ kind: "few_invoices", invoices: o.invoices, peerInvoices: peer.invoices });
    if (range && o.skus < range * WEAK.narrowRangeShare) reasons.push({ kind: "narrow_range", skus: o.skus, range });
    return { ...o, peerMedian: peer.net, index, reasons };
  }).sort((a, b) => a.index - b.index || a.net - b.net || a.outletId.localeCompare(b.outletId)).slice(0, count);
}

/** Everything the dashboard and the summary show, for `lines` (the person's choice) judged against `peers` (all they may see). */
export function overview(lines: SaleLine[], peers: SaleLine[] = lines, bench: Benchmark = benchmarkOf(peers)): Overview {
  const months = monthsOf(peers);
  const days = lines.map((l) => l.date).sort();
  const sum = (m: string | null) => lines.filter((l) => monthOf(l.date) === m).reduce((s, l) => s + l.net, 0);
  const lastNet = sum(months.last);
  const prevNet = sum(months.prev);
  const grid = new Map<string, { region: string; brand: string; net: number; prev: number }>();
  for (const l of lines) {
    const k = `${l.region}\u0001${l.brand}`;
    const g = grid.get(k) ?? { region: l.region, brand: l.brand, net: 0, prev: 0 };
    if (monthOf(l.date) === months.last) g.net += l.net;
    else if (monthOf(l.date) === months.prev) g.prev += l.net;
    grid.set(k, g);
  }
  return {
    months,
    firstDay: days[0] ?? "",
    lastDay: days[days.length - 1] ?? "",
    net: lines.reduce((s, l) => s + l.net, 0),
    lastNet, prevNet, change: months.prev ? growth(lastNet, prevNet) : null,
    invoices: new Set(lines.filter((l) => !l.isReturn).map((l) => l.invoiceNo)).size,
    outlets: new Set(lines.map((l) => l.outletId)).size,
    returns: lines.filter((l) => l.isReturn).reduce((s, l) => s + l.net, 0),
    byRegion: breakdown(lines, (l) => l.region, months),
    byBranch: breakdown(lines, (l) => l.branch, months),
    byBrand: breakdown(lines, (l) => l.brand, months),
    grid: [...grid.values()],
    weakest: weakestOutlets(lines, peers, WEAK.count, bench),
  };
}
