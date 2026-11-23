"use client";
// Beside a conversation: the outlets that need a visit in the view the person last chose, one click from a question.
import { useEffect } from "react";
import { reasonText, SALES_UI as T } from "@/copy/sales";
import { moneyCompact } from "@/lib/values";
import { Text } from "../ui";
import { Skeleton } from "../ui/skeleton";
import { loadSales, useSales } from "./store";
import "./sales.css";

export function SalesPanel({ onAsk }: { onAsk: (text: string) => void }) {
  const { data, error, loading } = useSales();
  // A conversation opened straight from history never mounted the home, so the panel loads the figures itself.
  useEffect(() => { if (!data && !loading && !error) void loadSales(); }, [data, loading, error]);
  if (!data) return error ? <Text tone="bad">{T.loadFailed}</Text> : <Skeleton rows={5} height={48} label={T.weakest(5)} />;
  if (!data.weakest.length) return <Text tone="muted">{T.noWeak}</Text>;
  return (
    <ol className="dk-panel">
      {data.weakest.map((w) => (
        <li key={w.outletId}>
          <button type="button" className="dk-panel-row" onClick={() => onAsk(T.askOutletPrompt(w.name, w.outletId))}>
            <span className="dk-panel-name" dir="auto">{w.name} <span className="dk-mono">{w.outletId}</span></span>
            <span className="ap-num">{moneyCompact(w.net)}</span>
            <span className="dk-panel-why">{w.branch} · {reasonText(w.reasons[0], moneyCompact)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
