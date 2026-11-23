// The agent's sales tools: the same figures as the dashboard, one outlet in depth, the Telegram paragraph, and a send
// that only happens after the person confirms. Every read stays inside the person's row filters.
import { z } from "zod";
import { defineTool, type ToolCtx } from "../../lib/domain.ts";
import type { ActionHandler } from "../../lib/actions.ts";
import { ERP_CONNECTION, ERP_TABLES } from "../../config/erp.ts";
import { TELEGRAM } from "../../config/sales.ts";
import { reasonText, rupiah, SALES_LINES_LABEL, SALES_TOOLS as T } from "../../copy/sales.ts";
import { record } from "../../platform/audit.ts";
import { weakestOutlets } from "./metrics.ts";
import { visibleSales } from "./store.ts";
import { sendTelegram, telegramReady } from "./telegram.ts";
import { salesView } from "./view.ts";
import type { Share } from "./types.ts";


/** Every read shows on the access trail and lands in the audit log, like the generic record tools. */
function touch(ctx: ToolCtx, rows: number, scope: string[], started: number) {
  ctx.touch({ connectionId: ERP_CONNECTION.id, code: ERP_CONNECTION.code, kind: "sqlite", object: ERP_TABLES.lines, objectLabel: SALES_LINES_LABEL, op: "aggregate", rows, ms: Date.now() - started, masked: [], hashed: [], aggregated: [], scope });
  record({ tenantId: ctx.eff.tenant.id, actor: { userId: ctx.principal.userId, unitId: ctx.principal.unitId, role: ctx.eff.role }, kind: "query", target: `${ERP_CONNECTION.code}/${ERP_TABLES.lines}`, detail: { rows, scope, chatId: ctx.chatId } });
}

const pct = (x: number | null) => (x === null ? "new" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`);
const table = (rows: Share[]) => rows.map((r) => `${r.key}: ${rupiah(r.net)} (prev ${rupiah(r.prev)}, last ${rupiah(r.last)}, ${pct(r.change)}, ${(r.share * 100).toFixed(1)}% of period)`).join("\n");

const overviewTool = defineTool({
  name: "sales_overview",
  category: "data",
  description: T.overview.description,
  shape: { region: z.string().max(60).optional().describe(T.overview.region), brand: z.string().max(60).optional().describe(T.overview.brand) },
  label: () => ({ running: T.overview.running, done: T.overview.done }),
  run: async ({ region, brand }, ctx) => {
    const started = Date.now();
    const v = salesView(ctx.eff, { region, brand });
    if (!v) throw new Error(T.outOfScope);
    touch(ctx, v.quality.counted, v.scopeFilters, started);
    return [
      `Period ${v.firstDay} to ${v.lastDay}; months ${v.months.prev ?? "-"} and ${v.months.last}. View: region ${v.choice.region ?? "all visible"}, brand ${v.choice.brand ?? "all"}.`,
      `Net sales ${rupiah(v.net)}; ${v.months.last} ${rupiah(v.lastNet)} vs ${rupiah(v.prevNet)} (${pct(v.change)}). ${v.invoices} invoices, ${v.outlets} outlets, returns ${rupiah(v.returns)}.`,
      `By region:\n${table(v.byRegion)}`, `By branch:\n${table(v.byBranch)}`, `By brand:\n${table(v.byBrand)}`,
      `Weakest outlets (net vs median outlet of the same type):\n${v.weakest.map((w) => `${w.outletId} ${w.name}, ${w.type}, ${w.branch}, ${w.region}, salesman ${w.salesman ?? "none recorded"}: ${rupiah(w.net)}; ${w.reasons.map((r) => reasonText(r, rupiah)).join("; ")}`).join("\n")}`,
      `Data checks: ${v.quality.groups.map((g) => `${g.kind} ${g.action} ${g.count}`).join(", ") || "none"}.`,
    ].join("\n\n");
  },
});

const outletTool = defineTool({
  name: "outlet_sales",
  category: "data",
  description: T.outlet.description,
  shape: { outlet_id: z.string().trim().regex(/^OUT\d{3,6}$/i).describe(T.outlet.id) },
  label: (i) => ({ running: T.outlet.running(String(i.outlet_id ?? "")), done: T.outlet.done(String(i.outlet_id ?? "")) }),
  run: async ({ outlet_id }, ctx) => {
    const started = Date.now();
    const visible = visibleSales(ctx.eff);
    if (!visible) throw new Error(T.outOfScope);
    const id = outlet_id.toUpperCase();
    const ls = visible.lines.filter((l) => l.outletId === id);
    touch(ctx, ls.length, visible.filters, started);
    if (!ls.length) return T.outlet.unknown(id);
    const o = ls[ls.length - 1];
    // The same judgement as the dashboard: its figures against outlets of its type, and only the reasons that hold.
    const [w] = weakestOutlets(ls, visible.lines, 1, visible.benchmark);
    const sum = (f: (l: (typeof ls)[number]) => string) => {
      const m = new Map<string, number>();
      for (const l of ls) m.set(f(l), (m.get(f(l)) ?? 0) + l.net);
      return [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${rupiah(v)}`).join(", ");
    };
    const range = new Set(visible.lines.map((l) => l.sku));
    const bought = new Set(ls.filter((l) => !l.isReturn).map((l) => l.sku));
    return [
      `${id} ${o.outletName}, ${o.outletType}, ${o.branch}, ${o.region}. Salesmen: ${[...new Set(ls.map((l) => l.salesman ?? "none recorded"))].join(", ")}.`,
      `Net ${rupiah(w.net)} (${w.prev ? `${rupiah(w.prev)} then ${rupiah(w.last)}, ${pct(w.change)}` : `${rupiah(w.last)} last month`}); ${Math.round(w.index * 100)}% of a typical ${o.outletType} (${rupiah(w.peerMedian)}). Last order ${w.lastOrder}, ${w.daysSinceOrder} days before the export's last day.`,
      `Findings (the only ones that hold; state no others): ${w.reasons.map((r) => reasonText(r, rupiah)).join("; ")}.`,
      `By month: ${sum((l) => l.date.slice(0, 7))}.`, `By brand: ${sum((l) => l.brand)}.`,
      `Not bought: ${[...range].filter((s) => !bought.has(s)).join(", ") || "none"}.`,
      `Invoices: ${[...new Set(ls.map((l) => `${l.date} ${l.invoiceNo}`))].join(", ")}.`,
    ].join("\n");
  },
});

const summaryTool = defineTool({
  name: "sales_summary",
  category: "data",
  description: T.summary.description,
  shape: { region: z.string().max(60).optional().describe(T.overview.region), brand: z.string().max(60).optional().describe(T.overview.brand) },
  label: () => ({ running: T.summary.running, done: T.summary.done }),
  run: async ({ region, brand }, ctx) => {
    const started = Date.now();
    const v = salesView(ctx.eff, { region, brand });
    if (!v) throw new Error(T.outOfScope);
    touch(ctx, v.quality.counted, v.scopeFilters, started);
    return `${v.summary}\n\n(Telegram ${v.telegram ? "is set up: offer to send it with send_sales_summary" : "is not set up: the person can copy it"}.)`;
  },
});

const sendTool = defineTool({
  name: "send_sales_summary",
  category: "actions",
  description: T.send.description,
  shape: { text: z.string().trim().min(1).max(TELEGRAM.maxChars).describe(T.send.text) },
  label: () => ({ running: T.send.running, done: T.send.done }),
  run: async ({ text }, ctx) => {
    if (!telegramReady()) return T.send.off;
    const a = await ctx.propose({
      type: "dk_send_telegram", payload: { text, tenantId: ctx.eff.tenant.id, userId: ctx.principal.userId, unitId: ctx.principal.unitId, role: ctx.eff.role },
      title: T.send.title, summary: [{ label: T.send.receipt.message, value: text }], consequence: T.send.consequence, danger: false,
    });
    return `Proposed ${a.id}; it is sent when the person presses Confirm.`;
  },
});

export const sendAction: ActionHandler = async (a) => {
  const p = a.payload as { text: string; tenantId: string; userId: string; unitId: string | null; role: string };
  const sent = await sendTelegram(p.text);
  record({ tenantId: p.tenantId, actor: { userId: p.userId, unitId: p.unitId, role: p.role }, kind: "execute", target: "telegram", detail: { chat: sent.chat, messageId: sent.messageId, chars: p.text.length, via: "agent" } });
  return [{ label: T.send.receipt.chat, value: sent.chat }, { label: T.send.receipt.sent, value: sent.sentAt }];
};

export const salesTools = [overviewTool, outletTool, summaryTool, sendTool];
