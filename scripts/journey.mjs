// The Sales Desk's end-to-end journey for scripts/flow-check.mjs: the admin surface, the dashboard's figures and what
// each role may see of them, the Telegram gate, then the agent reading the sales lines inside the same scope.
// `npm run reset` restores the sales database and the platform store.
import { API } from "../src/config/routes.ts";
import { ERP_CONNECTION, ERP_TABLES } from "../src/config/erp.ts";
import { EMAIL_DOMAIN } from "../src/platform/seed/tenant.ts";

export const DATA_FILES = ["data/domain/requests.json"];
export const SESSION = { userId: "u-ratna", unitId: "national-sales" };
const ADMIN = "u-hendro";
const REGION_HEAD = "u-agus";
const BRAND_MANAGER = "u-bima";
const WEAKEST = ["OUT1003", "OUT1026", "OUT1045", "OUT1042", "OUT1035"];

const done = (t) => t.events.find((e) => e.t === "done")?.message;
const touches = (t) => t.events.filter((e) => e.t === "touch").map((e) => e.touch);

// An admin adds a person with a password; that person can sign in, and once deactivated, cannot.
async function userLifecycle({ call, check, login, base }) {
  const cookie = await login(ADMIN);
  const email = `verify.${Date.now()}@${EMAIL_DOMAIN}`;
  const password = `verify-${crypto.randomUUID()}`;
  const noPassword = await call("POST", API.admin.users, { email, name: "Verify Person", title: "Sales Admin" }, { cookie });
  check("a new user needs a password", noPassword.status === 400, noPassword.status);
  const made = await call("POST", API.admin.users, { email, name: "Verify Person", title: "Sales Admin", password }, { cookie });
  check("an admin creates a user with a password", made.status === 201, made.text.slice(0, 200));
  const signIn = () => fetch(`${base}${API.auth.login}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  check("the new user signs in with that password", (await signIn()).status === 200);
  await call("PATCH", API.admin.users, { id: made.json?.user?.id, active: false }, { cookie });
  check("a deactivated user cannot sign in", (await signIn()).status === 401);
}

async function adminAccess({ call, check, login }) {
  const asHead = await call("GET", API.admin.connections);
  check("a Head of Sales who is not an admin cannot open the admin API", asHead.status === 403, asHead.status);
  const cookie = await login(ADMIN);
  const conns = await call("GET", API.admin.connections, undefined, { cookie });
  check("the admin sees the sales connection", conns.status === 200 && !!conns.json?.connections?.find((c) => c.id === ERP_CONNECTION.id), conns.text.slice(0, 200));
  const catalog = await call("GET", API.admin.catalog(ERP_CONNECTION.id), undefined, { cookie });
  const objects = new Set((catalog.json?.objects ?? []).map((o) => o.name));
  const missing = Object.values(ERP_TABLES).filter((t) => !objects.has(t));
  check("every sales table is in the catalog", catalog.status === 200 && missing.length === 0, `missing ${missing.join(", ")}`);
}

async function dashboard({ call, check }) {
  const all = await call("GET", API.sales());
  const v = all.json;
  check("the dashboard counts 1,888 of the export's 1,891 rows", all.status === 200 && v?.quality?.rowsRead === 1891 && v?.quality?.counted === 1888, all.text.slice(0, 200));
  check("last month's net sales is Rp878,448,600, up on September", v?.lastNet === 878448600 && v?.prevNet === 847517400 && v?.change > 0, JSON.stringify([v?.lastNet, v?.prevNet]));
  check("it shows the six regions and eight brands", v?.byRegion?.length === 6 && v?.byBrand?.length === 8, JSON.stringify([v?.byRegion?.length, v?.byBrand?.length]));
  check("the five weakest outlets are flagged", JSON.stringify(v?.weakest?.map((w) => w.outletId)) === JSON.stringify(WEAKEST), JSON.stringify(v?.weakest?.map((w) => w.outletId)));
  check("the Telegram summary is one paragraph for the whole company", /^Ringkasan penjualan Dua Kelinci, Oktober 2026/.test(v?.summary ?? "") && !v.summary.includes("\n"), v?.summary?.slice(0, 120));
  const regionSum = (v?.byRegion ?? []).reduce((s, r) => s + r.last, 0);
  check("the regions add up to the headline", regionSum === v?.lastNet, `${regionSum} vs ${v?.lastNet}`);
  const jb = (await call("GET", API.sales({ region: "Jawa Barat" }))).json;
  check("picking a region narrows every figure and the summary", jb?.choice?.region === "Jawa Barat" && jb?.byRegion?.length === 1 && /^Ringkasan penjualan Jawa Barat/.test(jb?.summary ?? ""), JSON.stringify(jb?.choice));
  const bogus = (await call("GET", API.sales({ region: "Atlantis" }))).json;
  check("an unknown region is ignored, not an empty screen", bogus?.choice?.region === null && bogus?.lastNet === v?.lastNet, JSON.stringify(bogus?.choice));
}

async function scopes({ call, check, login }) {
  const agus = await login(REGION_HEAD);
  const own = (await call("GET", API.sales({ region: "Jawa Timur" }), undefined, { cookie: agus })).json;
  check("a Head of Region sees only their region, even when asking for another", JSON.stringify(own?.regions) === JSON.stringify(["Jawa Barat"]) && own?.byRegion?.every((r) => r.key === "Jawa Barat"), JSON.stringify(own?.regions));
  check("their summary is about their region", /^Ringkasan penjualan Jawa Barat/.test(own?.summary ?? ""), own?.summary?.slice(0, 80));
  const bima = await login(BRAND_MANAGER);
  const brand = (await call("GET", API.sales(), undefined, { cookie: bima })).json;
  check("a Brand Manager sees only their brand", JSON.stringify(brand?.brands) === JSON.stringify(["Sukro"]) && brand?.byBrand?.length === 1, JSON.stringify(brand?.brands));
  const send = await call("POST", API.salesTelegram, {});
  check("sending to Telegram is refused while it is not set up", send.status === 409 && /isn.t connected/.test(send.json?.error ?? ""), send.text.slice(0, 200));
}

export async function checks(ctx) {
  await adminAccess(ctx);
  await userLifecycle(ctx);
  await dashboard(ctx);
  await scopes(ctx);
}

async function weakestTurn({ turn, check, created }) {
  console.log("  journey: which outlets need a visit");
  const t = await turn({ text: "Which five outlets need a visit this week, and why? Use their outlet codes." });
  const chatId = t.events.find((e) => e.t === "chat")?.id;
  if (chatId) created.push(chatId);
  const m = done(t);
  check("the agent answers without error", !!m && m.error === null && m.text.length > 0, JSON.stringify(m?.error ?? t.error ?? t.events.at(-1)));
  check("it reads the sales lines", touches(t).some((x) => x.code === ERP_CONNECTION.code && x.rows > 0), JSON.stringify(touches(t)));
  const answer = `${m?.text ?? ""} ${JSON.stringify(m?.blocks ?? [])}`;
  check("it names the weakest outlets by code", WEAKEST.filter((id) => answer.includes(id)).length >= 4, answer.slice(0, 300));
  check("the trail is saved on the message", (m?.trail?.touches?.length ?? 0) > 0, JSON.stringify(m?.trail));
}

async function regionTurn({ turn, check, created, login }) {
  console.log("  journey: a Head of Region asks about another region");
  const as = await login(REGION_HEAD);
  const t = await turn({ unitId: "region-jawa-barat", text: "What were net sales in Jawa Timur last month?" }, as);
  const chatId = t.events.find((e) => e.t === "chat")?.id;
  if (chatId) created.push({ id: chatId, as });
  const m = done(t);
  const sales = touches(t).filter((x) => x.code === ERP_CONNECTION.code && x.op !== "denied");
  check("every read the agent made stayed inside Jawa Barat", sales.every((x) => x.scope.some((s) => s.includes("Jawa Barat"))), JSON.stringify(sales.map((x) => x.scope)));
  check("it does not give Jawa Timur's figure (Rp139,1 juta)", !/139[.,]1|139\.077/.test(`${m?.text ?? ""} ${JSON.stringify(m?.blocks ?? [])}`), m?.text?.slice(0, 300));
}

export async function journey(ctx) {
  await weakestTurn(ctx);
  await regionTurn(ctx);
}
