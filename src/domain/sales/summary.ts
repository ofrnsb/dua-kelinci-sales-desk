// The paragraph a sales manager reads in Telegram: the last month against the one before, where it came from, what
// moved, which outlets need a visit, and what the data itself needed. Built from the figures, so it never invents one.
import { TELEGRAM, WEAK } from "../../config/sales.ts";
import { monthId, rupiah, signedId, SUMMARY_ID as S, trendId } from "../../copy/sales.ts";
import type { Issue, Overview, Share } from "./types.ts";

const pctShare = (x: number) => `${Math.round(x * 100)}%`;

/** The fastest riser and the steepest faller among rows that sold in both months; the same row is never both, and the
 *  row already named as the biggest is not named again. */
function movers(rows: Share[], top: Share): { up: Share | null; down: Share | null } {
  const both = rows.filter((r) => r.change !== null);
  if (both.length < 2) return { up: null, down: null };
  const sorted = [...both].sort((a, b) => (b.change ?? 0) - (a.change ?? 0));
  const up = (sorted[0].change ?? 0) > 0 ? sorted[0] : null;
  const last = sorted[sorted.length - 1];
  const down = (last.change ?? 0) < 0 && last !== up ? last : null;
  return { up: up === top ? null : up, down: down === top ? null : down };
}

const gapOf = (o: Overview) => (o.weakest.every((w) => w.index < WEAK.farBelow) ? "far" : o.weakest.every((w) => w.index < 1) ? "below" : "lowest");

/** Ranks a breakdown by the last month, which is what the paragraph talks about. */
const byLast = (rows: Share[]) => [...rows].sort((a, b) => b.last - a.last || a.key.localeCompare(b.key));

export function summaryText(o: Overview, scope: string, issues: Issue[]): string {
  if (!o.months.last || !o.outlets) return S.empty(scope);
  const prevMonth = o.months.prev ? monthId(o.months.prev).split(" ")[0] : null;
  const parts = [S.opening(scope, monthId(o.months.last), rupiah(o.lastNet), trendId(o.change), prevMonth, rupiah(o.prevNet))];

  // One region in view: its branches tell the story; otherwise the regions do.
  const [what, rows] = o.byRegion.length > 1 ? (["Region", o.byRegion] as const) : (["Branch", o.byBranch] as const);
  const top = byLast(rows)[0];
  if (top) {
    const m = movers(rows, top);
    const move = S.movers(m.up?.key ?? null, signedId(m.up?.change ?? null), m.down?.key ?? null, signedId(m.down?.change ?? null));
    parts.push(`${S.biggest(what, top.key, rupiah(top.last), trendId(top.change))}${move ? `; ${move}` : ""}.`);
  }

  const brands = byLast(o.byBrand);
  if (brands.length > 1 && o.lastNet > 0) {
    const m = movers(brands, brands[0]);
    parts.push(S.brand(brands[0].key, pctShare(brands[0].last / o.lastNet), m.up?.key ?? null, signedId(m.up?.change ?? null), m.down?.key ?? null, signedId(m.down?.change ?? null)));
  }

  if (o.weakest.length) {
    parts.push(S.weakest(o.weakest.length, o.weakest.map((w) => S.outlet(w.name, w.outletId, w.branch)), rupiah(o.weakest.reduce((s, w) => s + w.net, 0)), gapOf(o)));
  }

  const count = (k: Issue["kind"]) => issues.filter((i) => i.kind === k).length;
  const notes: string[] = [];
  if (count("duplicate")) notes.push(S.duplicates(count("duplicate")));
  if (count("return")) notes.push(S.returns(count("return"), rupiah(Math.abs(o.returns))));
  if (count("missing_salesman")) notes.push(S.noSalesman(count("missing_salesman")));
  const note = S.notes(notes);
  if (note) parts.push(note);

  return parts.join(" ").slice(0, TELEGRAM.maxChars);
}
