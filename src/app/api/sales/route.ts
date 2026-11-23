import { requireUser } from "@/platform/auth";
import { fail, handle, json } from "@/platform/route-kit";
import { effectiveFor } from "@/domain/sales/seat";
import { salesView } from "@/domain/sales/view";
import { API } from "@/copy/app-api";
import { API_LIMITS } from "@/config/app";

export const dynamic = "force-dynamic";

const param = (u: URL, k: string) => u.searchParams.get(k)?.slice(0, API_LIMITS.idMax) || null;

/** The dashboard for one region and brand choice, inside the acting team's scope. */
export async function GET(req: Request) {
  return handle(() => {
    const { user } = requireUser(req);
    const url = new URL(req.url);
    const eff = effectiveFor(user.id, param(url, "unit"));
    const view = eff && salesView(eff, { region: param(url, "region"), brand: param(url, "brand") });
    if (!view) return fail(API.noSalesScope, 403);
    return json(view);
  });
}
