// Which team a person is acting as when they open the dashboard: the one they chose, if they belong to it, else their first.
import { resolveEffective, unitsOf } from "../../platform/org.ts";
import type { Effective } from "../../platform/contract.ts";

export function effectiveFor(userId: string, unitId?: string | null): Effective | null {
  const seats = unitsOf(userId);
  const seat = seats.find((s) => s.unitId === unitId) ?? seats[0];
  if (!seat) return null;
  try { return resolveEffective(userId, seat.unitId); } catch { return null; }
}
