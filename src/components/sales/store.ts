"use client";
// One shared dashboard view for the home and the side panel: the person's region and brand choice and the figures for it.
import { useSyncExternalStore } from "react";
import { API } from "@/config/routes";
import type { SalesView } from "@/domain/sales/view";
import { api } from "../sp/client";

type Snapshot = { data: SalesView | null; error: string | null; loading: boolean; unit: string | null; region: string | null; brand: string | null };

let snap: Snapshot = { data: null, error: null, loading: false, unit: null, region: null, brand: null };
const subs = new Set<() => void>();
let seq = 0;
const set = (next: Partial<Snapshot>) => { snap = { ...snap, ...next }; subs.forEach((f) => f()); };

export async function loadSales(next: Partial<Pick<Snapshot, "unit" | "region" | "brand">> = {}): Promise<void> {
  const choice = { unit: snap.unit, region: snap.region, brand: snap.brand, ...next };
  const mine = ++seq;
  set({ ...choice, loading: true });
  try {
    const data = await api<SalesView>(API.sales(choice));
    // A slower answer to an earlier choice never overwrites the latest one.
    if (mine === seq) set({ data, error: null, loading: false, region: data.choice.region, brand: data.choice.brand });
  } catch (err) {
    if (mine === seq) set({ error: err instanceof Error ? err.message : String(err), loading: false });
  }
}

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useSales = () => useSyncExternalStore(subscribe, () => snap, () => snap);
