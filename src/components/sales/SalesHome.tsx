"use client";
// The Sales Desk home: last month's net sales with the region by brand grid (the product's signature), the five weakest
// outlets, and the Telegram paragraph for exactly this view. Region and brand narrow everything on the screen at once.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { API } from "@/config/routes";
import { ISSUE_LABEL, reasonText, SALES_UI as T } from "@/copy/sales";
import { moneyCompact, moneyText } from "@/lib/values";
import type { SalesView } from "@/domain/sales/view";
import type { Share, WeakOutlet } from "@/domain/sales/types";
import { Badge, Button, Meter, Notice, Segmented, Select, Status, Text } from "../ui";
import { State } from "../ui/state";
import { Skeleton } from "../ui/skeleton";
import { IAlert, ICheck, ICopy, IInfo, IArrowUpRight } from "../icons";
import { D, EASE, stagger } from "../motion";
import { api } from "../sp/client";
import { changeText, changeTone, count, dayName, monthName, shareText } from "./format";
import { loadSales, useSales } from "./store";
import "./sales.css";

const ALL = "__all";

function Change({ x, prev }: { x: number | null; prev?: string }) {
  const t = changeText(x);
  if (!t) return <span className="dk-change" data-tone="neutral">{T.noPrev}</span>;
  return <span className="dk-change ap-num" data-tone={changeTone(x)} title={prev ? T.vsPrev(prev) : undefined}><span aria-hidden>{(x ?? 0) >= 0 ? "▲" : "▼"}</span>{t}</span>;
}

function Headline({ v }: { v: SalesView }) {
  const last = monthName(v.months.last);
  const prev = v.months.prev ? monthName(v.months.prev, false) : null;
  return (
    <header className="dk-head">
      <div className="dk-head-main">
        <p className="dk-kicker">{T.netSales}, {last}</p>
        <h1 className="dk-headline"><span className="ap-num">{moneyCompact(v.lastNet)}</span> <Change x={v.change} prev={prev ?? undefined} /></h1>
        <Text tone="muted">
          {prev ? `${T.vsPrev(prev)} ${moneyCompact(v.prevNet)} · ` : ""}{T.period(dayName(v.firstDay), dayName(v.lastDay), moneyCompact(v.net))}
          {v.scopeFilters.length ? ` · ${T.scopeNote(v.scopeFilters.map((f) => f.slice(f.indexOf(": ") + 2)).join(", "))}` : ""}
        </Text>
      </div>
      <dl className="dk-stats">
        <div><dt>{T.invoices}</dt><dd className="ap-num">{count(v.invoices)}</dd></div>
        <div><dt>{T.outlets}</dt><dd className="ap-num">{count(v.outlets)}</dd></div>
        <div><dt>{T.returns}</dt><dd className="ap-num">{moneyCompact(v.returns)}</dd></div>
      </dl>
    </header>
  );
}

function Filters({ v }: { v: SalesView }) {
  return (
    <div className="dk-filters">
      {v.regions.length > 1 && (
        <Segmented label={T.region} value={v.choice.region ?? ALL} onChange={(r) => void loadSales({ region: r === ALL ? null : r })}
          options={[{ value: ALL, label: T.allRegions }, ...v.regions.map((r) => ({ value: r, label: r }))]} />
      )}
      {v.brands.length > 1 && (
        <div className="dk-brand-pick">
          <Select label={T.brand} value={v.choice.brand ?? ALL} onChange={(b) => void loadSales({ brand: b === ALL ? null : b })}
            options={[{ value: ALL, label: T.allBrands }, ...v.brands.map((b) => ({ value: b, label: b }))]} />
        </div>
      )}
    </div>
  );
}

/** The signature: last month's net sales for every region and brand in view, shaded by size, with the move from the month before. */
function Grid({ v, onAsk }: { v: SalesView; onAsk: (t: string) => void }) {
  const regions = v.byRegion.map((r) => r.key);
  const brands = [...v.byBrand].sort((a, b) => b.last - a.last).map((b) => b.key);
  const cell = new Map(v.grid.map((g) => [`${g.region}\u0001${g.brand}`, g]));
  const max = Math.max(1, ...v.grid.map((g) => g.net));
  const brandRow = new Map(v.byBrand.map((b) => [b.key, b]));
  const last = monthName(v.months.last, false);
  return (
    <section className="dk-card dk-grid-card" aria-labelledby="dk-grid-title">
      <div className="dk-card-head">
        <h2 id="dk-grid-title" className="dk-title">{T.grid}</h2>
        <Text tone="muted" size="s">{T.gridCaption(last, v.months.prev ? monthName(v.months.prev, false) : null)}</Text>
      </div>
      <div className="dk-grid-scroll">
        <table className="dk-grid" data-few={brands.length < 4 || undefined}>
          <thead>
            <tr><th scope="col" className="dk-grid-corner">{T.region}</th>{brands.map((b) => <th key={b} scope="col"><span dir="auto">{b}</span></th>)}<th scope="col" className="dk-grid-total">{T.total(last)}</th></tr>
          </thead>
          <tbody>
            {v.byRegion.map((r, i) => (
              <motion.tr key={r.key} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0, transition: { duration: D.d2, ease: EASE, delay: stagger(i) } }}>
                <th scope="row">
                  {v.regions.length > 1 && !v.choice.region
                    ? <button type="button" className="dk-grid-region" onClick={() => void loadSales({ region: r.key })}>{r.key}</button>
                    : <span>{r.key}</span>}
                </th>
                {brands.map((b) => {
                  const g = cell.get(`${r.key}\u0001${b}`);
                  const ch = g && g.prev > 0 ? (g.net - g.prev) / g.prev : null;
                  return (
                    <td key={b}>
                      <button type="button" className="dk-cell" style={{ ["--dk-heat" as string]: g ? (g.net / max).toFixed(3) : "0" }} onClick={() => onAsk(T.askCell(r.key, b))}
                        aria-label={`${b}, ${r.key}: ${g ? moneyText(g.net) : "-"}${ch !== null ? `, ${changeText(ch)}` : ""}`}>
                        <span className="dk-cell-value ap-num">{g && g.net ? moneyCompact(g.net) : "-"}</span>
                        {g && g.net !== 0 && <Change x={ch} />}
                      </button>
                    </td>
                  );
                })}
                <td className="dk-grid-total"><span className="ap-num">{moneyCompact(r.last)}</span><Change x={r.change} /></td>
              </motion.tr>
            ))}
            {regions.length > 1 && (
              <tr className="dk-grid-foot">
                <th scope="row">{T.allRegions}</th>
                {brands.map((b) => <td key={b}><span className="ap-num">{moneyCompact(brandRow.get(b)?.last ?? 0)}</span><Change x={brandRow.get(b)?.change ?? null} /></td>)}
                <td className="dk-grid-total"><span className="ap-num">{moneyCompact(v.lastNet)}</span><Change x={v.change} /></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Weak({ w, i, onAsk }: { w: WeakOutlet; i: number; onAsk: (t: string) => void }) {
  return (
    <motion.li layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { duration: D.d2, ease: EASE, delay: stagger(i) } }} exit={{ opacity: 0, transition: { duration: D.d1 } }}>
      <article className="dk-weak">
        <span className="dk-weak-rank ap-num" aria-hidden>{i + 1}</span>
        <div className="dk-weak-main">
          <div className="dk-weak-who">
            <span className="dk-weak-name" dir="auto">{w.name}</span>
            <span className="dk-mono">{w.outletId}</span>
            <Badge>{w.type}</Badge>
          </div>
          <Text tone="muted" size="s">{w.branch}, {w.region} · {T.salesman(w.salesman)} · {T.lastOrder(dayName(w.lastOrder))}</Text>
          <ul className="dk-reasons">{w.reasons.map((r) => <li key={r.kind}>{reasonText(r, moneyCompact)}</li>)}</ul>
        </div>
        <div className="dk-weak-figures">
          <span className="ap-num dk-weak-net">{moneyCompact(w.net)}</span>
          <Meter value={w.net} max={w.peerMedian} tone="bad" label={reasonText(w.reasons[0], moneyCompact)} />
          <Button tone="ghost" onClick={() => onAsk(T.askOutletPrompt(w.name, w.outletId))}>{T.askOutlet}</Button>
        </div>
      </article>
    </motion.li>
  );
}

function Telegram({ v }: { v: SalesView }) {
  const [copied, setCopied] = useState(false);
  const [send, setSend] = useState<{ busy: boolean; done?: string; error?: string }>({ busy: false });
  const { unit } = useSales();
  useEffect(() => { setCopied(false); setSend({ busy: false }); }, [v.summary]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(v.summary); setCopied(true); } catch { setCopied(false); }
  };
  const post = async () => {
    setSend({ busy: true });
    try {
      const r = await api<{ sent: { chat: string } }>(API.salesTelegram, { method: "POST", json: { unit, region: v.choice.region, brand: v.choice.brand } });
      setSend({ busy: false, done: T.sent(r.sent.chat) });
    } catch (err) { setSend({ busy: false, error: err instanceof Error ? err.message : T.telegramFailed }); }
  };
  return (
    <section className="dk-card dk-tg" aria-labelledby="dk-tg-title">
      <div className="dk-card-head">
        <h2 id="dk-tg-title" className="dk-title">{T.summary}</h2>
        <Text tone="muted" size="s">{T.summaryCaption}</Text>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p key={v.summary} className="dk-tg-bubble" lang="id" dir="auto" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0, transition: { duration: D.d2, ease: EASE } }} exit={{ opacity: 0, transition: { duration: D.d1 } }}>
          {v.summary}
        </motion.p>
      </AnimatePresence>
      <div className="dk-tg-actions">
        <Button tone="secondary" icon={copied ? <ICheck size={15} /> : <ICopy size={15} />} onClick={() => void copy()}>{copied ? T.copied : T.copy}</Button>
        <Button tone="primary" icon={<IArrowUpRight size={15} />} disabled={!v.telegram || send.busy} onClick={() => void post()}>{send.busy ? T.sending : T.send}</Button>
      </div>
      {!v.telegram && <Text tone="muted" size="s">{T.telegramOff}</Text>}
      {send.done && <Status tone="good">{send.done}</Status>}
      {send.error && <Notice tone="bad">{send.error}</Notice>}
    </section>
  );
}

function Bars({ title, rows }: { title: string; rows: Share[] }) {
  const max = Math.max(1, ...rows.map((r) => r.net));
  return (
    <section className="dk-card" aria-label={title}>
      <h2 className="dk-title">{title}</h2>
      <ul className="dk-bars">
        {rows.map((r) => (
          <li key={r.key}>
            <span className="dk-bar-name" dir="auto">{r.key}</span>
            <Meter value={Math.max(0, r.net)} max={max} label={`${r.key} ${shareText(r.share)}`} />
            <span className="ap-num dk-bar-value">{moneyCompact(r.net)}</span>
            <Change x={r.change} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Quality({ v }: { v: SalesView }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="dk-card dk-quality" aria-labelledby="dk-q-title">
      <div className="dk-quality-head">
        <h2 id="dk-q-title" className="dk-title">{T.quality}</h2>
        <Text tone="muted" size="s">{T.qualityLine(v.quality.rowsRead, v.quality.counted)}</Text>
        <span className="dk-grow" />
        {v.quality.groups.length > 0 && <Button tone="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? T.hideRows : T.showRows}</Button>}
      </div>
      <ul className="dk-quality-groups">
        {v.quality.groups.map((g) => (
          <li key={`${g.kind}:${g.action}`}>
            <Status tone={g.action === "dropped" ? "warn" : g.action === "fixed" ? "good" : "neutral"}>{ISSUE_LABEL[g.kind]}</Status>
            <span className="ap-num">{T.qualityRows(g.count)}</span>
          </li>
        ))}
      </ul>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul className="dk-quality-rows" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto", transition: { duration: D.d2, ease: EASE } }} exit={{ opacity: 0, height: 0, transition: { duration: D.d1 } }}>
            {v.quality.groups.flatMap((g) => g.rows.map((r) => (
              <li key={`${g.kind}:${r.row}`}><span className="dk-mono">{T.qualityRow(r.row)}</span><span>{r.detail}</span></li>
            )))}
          </motion.ul>
        )}
      </AnimatePresence>
    </section>
  );
}

export function SalesHome({ unitId, onAsk }: { unitId: string | null; onAsk: (text: string) => void }) {
  const { data, error, loading, unit } = useSales();
  useEffect(() => { if (unitId !== unit || !data) void loadSales({ unit: unitId }); }, [unitId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data && error) return <Notice tone="bad" onRetry={() => void loadSales()}>{T.loadFailed}: {error}</Notice>;
  if (!data) return <div className="dk-home"><Skeleton rows={6} height={64} label={T.loadFailed} /></div>;
  const v = data;
  const empty = v.outlets === 0;
  return (
    <div className="dk-home" data-loading={loading || undefined}>
      <Headline v={v} />
      <Filters v={v} />
      {error && <Notice tone="warn" onRetry={() => void loadSales()}><IAlert size={14} /> {error}</Notice>}
      {empty ? (
        <div className="dk-card"><State icon={<IInfo size={16} />} title={T.empty.title} body={T.empty.body} action={{ label: T.allRegions, onClick: () => void loadSales({ region: null, brand: null }) }} /></div>
      ) : (
        <>
          <Grid v={v} onAsk={onAsk} />
          <div className="dk-top">
          <section className="dk-card" aria-labelledby="dk-weak-title">
            <div className="dk-card-head">
              <h2 id="dk-weak-title" className="dk-title">{T.weakest(v.weakest.length)}</h2>
              <Text tone="muted" size="s">{T.weakestCaption}</Text>
            </div>
            {v.weakest.length ? (
              <ol className="dk-weak-list"><AnimatePresence initial={false} mode="popLayout">{v.weakest.map((w, i) => <Weak key={w.outletId} w={w} i={i} onAsk={onAsk} />)}</AnimatePresence></ol>
            ) : <Text tone="muted">{T.noWeak}</Text>}
          </section>
            <Telegram v={v} />
          </div>
          <div className="dk-pair">
            <Bars title={T.brand} rows={v.byBrand} />
            <Bars title={v.byRegion.length > 1 ? T.region : T.branch} rows={v.byRegion.length > 1 ? v.byRegion : v.byBranch} />
          </div>
          <Quality v={v} />
        </>
      )}
    </div>
  );
}
