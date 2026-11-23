// How the dashboard writes months, days, shares and changes. Numbers follow the workspace locale; month and day names
// follow the interface language, so an English screen never reads "Oktober".
import { numFmt } from "@/config/locale";

const UI_LANG = "en-GB";

export const monthName = (ym: string, long = true) =>
  ym ? new Intl.DateTimeFormat(UI_LANG, { month: long ? "long" : "short", year: long ? "numeric" : undefined, timeZone: "UTC" }).format(new Date(`${ym}-01T00:00:00Z`)) : "";
export const dayName = (d: string) => (d ? new Intl.DateTimeFormat(UI_LANG, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`)) : "");
export const changeText = (x: number | null) => (x === null ? null : `${x >= 0 ? "+" : "−"}${numFmt({ maximumFractionDigits: 1 }).format(Math.abs(x) * 100)}%`);
export const shareText = (x: number) => `${numFmt({ maximumFractionDigits: 0 }).format(x * 100)}%`;
export const changeTone = (x: number | null) => (x === null ? "neutral" : x >= 0.005 ? "good" : x <= -0.005 ? "bad" : "neutral");
export const count = (n: number) => numFmt().format(n);
