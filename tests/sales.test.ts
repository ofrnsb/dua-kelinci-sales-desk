import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cleanSales, ExportError, parseCsv } from "../src/domain/sales/clean.ts";
import { benchmarkOf, overview, weakestOutlets } from "../src/domain/sales/metrics.ts";
import { summaryText } from "../src/domain/sales/summary.ts";
import { visibleSales } from "../src/domain/sales/store.ts";
import { sendTelegram } from "../src/domain/sales/telegram.ts";
import { seedErp } from "../src/platform/seed/erp.ts";
import { DATA_PACK_SALES, ERP_CONNECTION, ERP_TABLES } from "../src/config/erp.ts";
import { REGIONS, SALES_COLUMNS, TELEGRAM } from "../src/config/sales.ts";
import type { Effective } from "../src/platform/contract.ts";
import type { SaleLine } from "../src/domain/sales/types.ts";
import Database from "better-sqlite3";

const RAW = fs.readFileSync(DATA_PACK_SALES, "utf8");
const pack = cleanSales(RAW);
const HEADER = SALES_COLUMNS.join(",");

test("the export is read whole: 1,891 rows, three exact repeats counted once", () => {
  assert.equal(pack.rowsRead, 1891);
  assert.equal(pack.lines.length, 1888);
  const dupes = pack.issues.filter((i) => i.kind === "duplicate");
  assert.equal(dupes.length, 3);
  assert.ok(dupes.every((d) => d.action === "dropped"));
  // Net sales of what is counted equals the raw file's total less exactly the dropped repeats.
  const rawRows = parseCsv(RAW).slice(1);
  const rawNet = rawRows.reduce((s, r) => s + Number(r[14]), 0);
  const droppedNet = dupes.reduce((s, d) => s + Number(rawRows[d.row - 2][14]), 0);
  assert.equal(pack.lines.reduce((s, l) => s + l.net, 0), rawNet - droppedNet);
});

test("region spellings fold into the six regions, names lose stray spaces, nothing else is invented", () => {
  assert.deepEqual([...new Set(pack.lines.map((l) => l.region))].sort(), [...REGIONS].sort());
  assert.equal(pack.issues.filter((i) => i.kind === "region_spelling").length, 10);
  assert.ok(pack.lines.every((l) => l.outletName === l.outletName.trim()));
  // Each outlet code has one name, type, branch and region once cleaned.
  const seen = new Map<string, string>();
  for (const l of pack.lines) {
    const k = `${l.outletName}|${l.outletType}|${l.branch}|${l.region}`;
    assert.equal(seen.get(l.outletId) ?? k, k, l.outletId);
    seen.set(l.outletId, k);
  }
  const blank = pack.lines.filter((l) => l.salesman === null);
  assert.equal(blank.length, 5, "blank salesmen stay blank, they are not guessed");
});

test("the return stays in as negative sales", () => {
  const ret = pack.lines.filter((l) => l.isReturn);
  assert.equal(ret.length, 1);
  assert.equal(ret[0].invoiceNo, "RTR900001");
  assert.equal(ret[0].net, -528000);
});

test("quoted fields with commas, quotes and line breaks are one field", () => {
  assert.deepEqual(parseCsv('a,"b, c","say ""hi""","two\nlines"\r\nx,y,z,w\n'), [["a", "b, c", 'say "hi"', "two\nlines"], ["x", "y", "z", "w"]]);
  const quoted = cleanSales(`${HEADER}\n2026-09-01,INV1,Jabar,Bandung,OUT1001,"Toko ""Maju"", Jaya",Warung,Ani,Sukro,Sukro Pedas 100g,1,100,100,0,100\n`);
  assert.equal(quoted.lines[0].outletName, 'Toko "Maju", Jaya');
  assert.equal(quoted.lines[0].region, "Jawa Barat");
});

test("a file that is not the export is refused, and unreadable rows are dropped with a reason", () => {
  assert.throws(() => cleanSales("date,amount\n2026-09-01,5\n"), ExportError);
  const c = cleanSales(`${HEADER}\n2026-09-01,INV1,Jawa Barat,Bandung,OUT1001,Toko A,Warung,Ani,Sukro,X,abc,100,100,0,100\n2026-09-01,INV2,Jawa Barat\n`);
  assert.equal(c.lines.length, 0);
  assert.deepEqual(c.issues.map((i) => [i.row, i.kind, i.action]), [[2, "rejected", "dropped"], [3, "rejected", "dropped"]]);
});

test("the five weakest outlets are the ones far below outlets of their own type", () => {
  const weak = overview(pack.lines).weakest;
  assert.deepEqual(weak.map((w) => w.outletId), ["OUT1003", "OUT1026", "OUT1045", "OUT1042", "OUT1035"]);
  assert.ok(weak.every((w) => w.index < 0.1 && w.reasons[0].kind === "below_peers"));
  assert.ok(weak.find((w) => w.outletId === "OUT1045")?.reasons.some((r) => r.kind === "falling"), "OUT1045 fell by more than half");
  // Three different outlets share the name Toko Sinar Abadi; only one of them is weak.
  assert.equal(new Set(pack.lines.filter((l) => l.outletName === "Toko Sinar Abadi").map((l) => l.outletId)).size, 3);
});

test("a region seen on its own is still judged against the company's typical outlet", () => {
  const jb = pack.lines.filter((l) => l.region === "Jawa Barat");
  // Jawa Barat has one minimarket: against its own region it would be "100% of typical".
  const alone = overview(jb, jb).weakest.find((w) => w.outletId === "OUT1016");
  assert.equal(alone?.index, 1);
  const judged = overview(jb, jb, benchmarkOf(pack.lines)).weakest.find((w) => w.outletId === "OUT1016");
  assert.ok(judged && judged.index > 0.45 && judged.index < 0.55, String(judged?.index));
});

const line = (p: Partial<SaleLine>): SaleLine => ({
  row: 0, date: "2026-10-01", invoiceNo: "INV1", region: "Jawa Barat", branch: "Bandung", outletId: "OUT1", outletName: "A", outletType: "Warung",
  salesman: "Ani", brand: "Sukro", sku: "S1", qty: 1, price: 1, gross: 1, discount: 0, net: 1, isReturn: false, ...p,
});

test("a warung is compared with warungs, not with a grosir", () => {
  const lines = [
    ...[10, 11, 12].map((n, i) => line({ outletId: `W${i}`, outletType: "Warung", net: n, invoiceNo: `IW${i}` })),
    ...[1000, 1100, 200].map((n, i) => line({ outletId: `G${i}`, outletType: "Grosir", net: n, invoiceNo: `IG${i}` })),
  ];
  // G2 (200) sells far more than any warung, but it is a fifth of a typical grosir: it is the weakest.
  assert.equal(weakestOutlets(lines, lines, 1)[0].outletId, "G2");
});

test("the Telegram summary is one paragraph in Bahasa Indonesia that holds the dashboard's figures", () => {
  const o = overview(pack.lines);
  const text = summaryText(o, "Dua Kelinci", pack.issues);
  assert.ok(text.length <= TELEGRAM.maxChars && !text.includes("\n"));
  assert.match(text, /^Ringkasan penjualan Dua Kelinci, Oktober 2026: net sales Rp878,4 juta, naik 3,6% dari September \(Rp847,5 juta\)\./);
  assert.match(text, /Region terbesar Jabodetabek/);
  assert.match(text, /Toko Sinar Abadi \(OUT1003, Jakarta Barat\)/);
  assert.match(text, /3 baris dobel dibuang/);
  // One region in view: the branches carry the story.
  const jb = pack.lines.filter((l) => l.region === "Jawa Barat");
  assert.match(summaryText(overview(jb, pack.lines), "Jawa Barat", []), /Branch terbesar Bandung/);
  // One month only: no comparison is claimed.
  const sep = pack.lines.filter((l) => l.date < "2026-10");
  assert.doesNotMatch(summaryText(overview(sep), "Dua Kelinci", []), /dari Agustus|naik|turun/);
  assert.equal(summaryText(overview([]), "Kalimantan", []), "Belum ada data penjualan untuk Kalimantan.");
});

const effWith = (rowFilters: { column: string; op: "eq" | "in"; value: string | string[] }[] | null) =>
  ({ data: rowFilters ? { [ERP_CONNECTION.id]: { [ERP_TABLES.lines]: { columns: {}, rowFilters } } } : {} }) as unknown as Effective;

test("the working database holds the cleaned lines, and a region filter is applied before anything is counted", () => {
  const file = seedErp(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "dk-sales-")), "sales.sqlite"));
  const db = new Database(file, { readonly: true });
  assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM ${ERP_TABLES.lines}`).get() as { n: number }).n, 1888);
  assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM ${ERP_TABLES.outlets}`).get() as { n: number }).n, 52);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  const all = visibleSales(effWith([]), db);
  assert.equal(all?.lines.length, 1888);
  assert.equal(all?.rowsRead, 1891);
  const jb = visibleSales(effWith([{ column: "region", op: "eq", value: "Jawa Barat" }]), db);
  assert.ok(jb && jb.lines.length > 0 && jb.lines.every((l) => l.region === "Jawa Barat"));
  assert.ok(jb.issues.every((i) => i.region === "Jawa Barat"), "a region sees only its own data checks");
  assert.equal(visibleSales(effWith(null), db), null, "no grant, no figures");
  assert.throws(() => visibleSales(effWith([{ column: "net_sales_idr; DROP", op: "eq", value: "x" }]), db), /not supported/);
  db.close();
});

test("Telegram gets plain text for the configured chat, and its refusal is reported without the token", async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:secret";
  process.env.TELEGRAM_CHAT_ID = "-1001";
  const calls: { url: string; body: { chat_id: string; text: string } }[] = [];
  const ok = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return Response.json({ ok: true, result: { message_id: 7, chat: { title: "Sales Managers" } } });
  }) as unknown as typeof fetch;
  const sent = await sendTelegram("Ringkasan", ok);
  assert.equal(calls[0].url, `${TELEGRAM.api}/bot123:secret/sendMessage`);
  assert.deepEqual([calls[0].body.chat_id, calls[0].body.text], ["-1001", "Ringkasan"]);
  assert.deepEqual([sent.chat, sent.messageId], ["Sales Managers", 7]);
  const refused = (async () => Response.json({ ok: false, description: "Bad Request: chat not found" }, { status: 400 })) as unknown as typeof fetch;
  await assert.rejects(sendTelegram("x", refused), (e: Error) => /chat not found/.test(e.message) && !e.message.includes("secret"));
  delete process.env.TELEGRAM_BOT_TOKEN;
  await assert.rejects(sendTelegram("x", ok), /isn.t connected/);
  delete process.env.TELEGRAM_CHAT_ID;
});
