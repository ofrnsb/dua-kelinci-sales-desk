import { z } from "zod";
import { requireUser } from "@/platform/auth";
import { record } from "@/platform/audit";
import { body, fail, handle, json } from "@/platform/route-kit";
import { effectiveFor } from "@/domain/sales/seat";
import { sendTelegram, telegramReady } from "@/domain/sales/telegram";
import { salesView } from "@/domain/sales/view";
import { API } from "@/copy/app-api";
import { SALES_UI } from "@/copy/sales";
import { API_LIMITS } from "@/config/app";

export const dynamic = "force-dynamic";

const id = z.string().max(API_LIMITS.idMax).nullable().optional();
const Body = z.object({ unit: id, region: id, brand: id });

/** Sends the summary of the person's current view. The text is rebuilt here from the figures, never taken from the browser. */
export async function POST(req: Request) {
  return handle(async () => {
    const { user, tenant } = requireUser(req);
    const choice = await body(req, Body);
    const eff = effectiveFor(user.id, choice.unit);
    const view = eff && salesView(eff, choice);
    if (!eff || !view) return fail(API.noSalesScope, 403);
    if (!telegramReady()) return fail(SALES_UI.telegramOff, 409);
    const actor = { userId: user.id, unitId: eff.unit.id, role: eff.role };
    try {
      const sent = await sendTelegram(view.summary);
      record({ tenantId: tenant.id, actor, kind: "execute", target: "telegram", detail: { chat: sent.chat, messageId: sent.messageId, region: view.choice.region, brand: view.choice.brand, chars: view.summary.length, via: "dashboard" } });
      return json({ sent });
    } catch (err) {
      const message = err instanceof Error ? err.message : SALES_UI.telegramFailed;
      record({ tenantId: tenant.id, actor, kind: "fail", target: "telegram", detail: { reason: message, via: "dashboard" } });
      return fail(message, 502);
    }
  });
}
