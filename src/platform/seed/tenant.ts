// The seeded tenant: PT Dua Kelinci, snack and nut maker. Org tree with the sales roles the export serves (Head of
// Sales for the country, a Head of Region per region, Brand Managers per brand), people, the sales database connection
// (introspected for real) and model routes. Business data lives in the sales database.
import { record } from "../audit.ts";
import { introspectConnection } from "../catalog.ts";
import type { CatalogObject, DataGrant, Membership, OrgUnit, PlatformRole, Tenant, UnitProfile } from "../contract.ts";
import { claudeRoutes } from "../defaults.ts";
import { storeCredentials } from "../secrets.ts";
import { list, put, setMembership, setPasswordHash, wipe } from "../store.ts";
import { hashPassword } from "../passwords.ts";
import { env } from "../../config/env.ts";
import { PASSWORD } from "../../config/server.ts";
import { ERR } from "../../copy/server.ts";
import { seedErp } from "./erp.ts";
import { ERP_CONNECTION, ERP_DB, ERP_TABLES } from "../../config/erp.ts";
import { REGIONS } from "../../config/sales.ts";

export const TENANT_ID = "dua-kelinci";
export const UNITS = { root: "dua-kelinci", national: "national-sales", regional: "regional-sales", brands: "brand-management" } as const;
export const regionUnit = (region: string) => `region-${region.toLowerCase().replace(/[^a-z]+/g, "-")}`;
const SYSTEM_ACTOR = { userId: "system", unitId: null, role: "system" };
export const EMAIL_DOMAIN = "duakelinci.example";

export const TENANT: Tenant = {
  id: TENANT_ID, name: "Dua Kelinci", legalName: "PT Dua Kelinci",
  industry: "Snack and nut manufacturing (Kacang Dua Kelinci, Sukro, Tos Tos, Tic Tac, Pilus, Usagi), sold nationwide through grosir, toko kelontong, warung and minimarket outlets",
  timezone: "Asia/Jakarta", locale: "id-ID", currency: "IDR",
  levels: ["Company", "Department", "Team"],
  restrictedRouting: "mask",
  sensitivityDefaults: { public: "show", internal: "show", confidential: "mask", restricted: "deny" },
  minGroupSize: 1,
};

const profile = (p: Partial<UnitProfile>): UnitProfile => ({
  description: "", glossary: [], rules: [], grants: null, actions: null, models: null, clearance: null,
  budgetMonthly: null, approvalOver: null, attributes: {}, ...p,
});
const unit = (id: string, parentId: string | null, name: string, code: string, p: Partial<UnitProfile> = {}): OrgUnit =>
  ({ id, tenantId: TENANT_ID, parentId, name, code, profile: profile(p) });

/** How the sales team reads its numbers, locked at the root so no team can loosen them. */
const RULES = [
  { id: "r-net", text: "Net sales (gross less discount) is the figure every total, trend and ranking uses. Amounts are rupiah; quantities are cartons.", locked: true },
  { id: "r-returns", text: "Returns (invoices RTR…) are negative sales and lower the outlet's, region's and brand's net sales.", locked: true },
  { id: "r-dupes", text: "A line repeated exactly in the export is counted once; cleaning keeps a record of every row it changed or dropped.", locked: true },
  { id: "r-peers", text: "An outlet is judged against outlets of its own type (grosir, toko kelontong, warung, minimarket), never against the whole list.", locked: true },
  { id: "r-outlet-code", text: "Outlet names repeat across branches; an outlet is always identified by its code.", locked: true },
  { id: "r-telegram", text: "Nothing is posted to Telegram without a person confirming it.", locked: true },
];

const GLOSSARY = [
  { term: "Grosir", meaning: "Wholesaler: buys by the many cartons and resells to smaller shops" },
  { term: "Toko kelontong", meaning: "Neighbourhood general store" },
  { term: "Warung", meaning: "Small family kiosk; small, frequent orders" },
  { term: "Minimarket", meaning: "Independent self-service store" },
  { term: "Karton", meaning: "Carton, the unit every quantity in the export is in" },
  { term: "Net sales", meaning: "Gross sales less discount, in rupiah" },
  { term: "Retur", meaning: "A return: a negative invoice line" },
  { term: "QAD", meaning: "The company ERP the sales export comes from" },
];

/** A team that sees only lines (and outlets) matching `filter`: region for a regional team, brand for a brand team. */
const narrowed = (column: "region" | "brand", value: string): DataGrant[] => [{
  connectionId: ERP_CONNECTION.id,
  objects: [
    { object: ERP_TABLES.lines, rowFilters: [{ column, op: "eq", value }] },
    ...(column === "region" ? [{ object: ERP_TABLES.outlets, rowFilters: [{ column, op: "eq" as const, value }] }] : [{ object: ERP_TABLES.outlets }]),
    { object: ERP_TABLES.products },
  ],
}];

export function companyUnits(): OrgUnit[] {
  return [
    unit(UNITS.root, null, "PT Dua Kelinci", "DK", {
      description: "Snack and nut maker selling nationwide through distributors and outlets in six sales regions.",
      glossary: GLOSSARY, rules: RULES,
      grants: [{ connectionId: ERP_CONNECTION.id, objects: "*" }],
      clearance: "confidential",
    }),
    unit(UNITS.national, UNITS.root, "National Sales", "NSL", {
      description: "Owns national sales targets, the regional heads and the weekly sales review.",
      attributes: { sla_days: "2" },
    }),
    unit(UNITS.regional, UNITS.root, "Regional Sales", "RSL", {
      description: "Runs the branches, salesmen and outlet visits in each region.",
      attributes: { sla_days: "2" },
    }),
    ...REGIONS.map((r) => unit(regionUnit(r), UNITS.regional, r, r.split(" ").map((w) => w[0]).join("").toUpperCase(), {
      description: `Sales in ${r}: its branches, salesmen and outlets.`,
      attributes: { region: r },
      grants: narrowed("region", "{unit.region}"),
    })),
    unit(UNITS.brands, UNITS.root, "Brand Management", "BRD", {
      description: "Owns each brand's range, pricing and promotions across every region.",
      attributes: { sla_days: "3" },
      grants: narrowed("brand", "{user.brand}"),
    }),
  ];
}

type Person = { id: string; name: string; email: string; title: string; units: [string, Membership["role"]][]; admin?: PlatformRole[]; attributes?: Record<string, string> };
const person = (id: string, name: string, title: string, units: Person["units"], extra: Partial<Person> = {}): Person =>
  ({ id, name, title, units, email: `${name.toLowerCase().split(" ").join(".")}@${EMAIL_DOMAIN}`, ...extra });
export const PEOPLE: Person[] = [
  person("u-hendro", "Hendro Wibowo", "Commercial Director", [[UNITS.root, "approver"]], { admin: ["company_admin", "security_admin"] }),
  person("u-ratna", "Ratna Kusuma", "Head of Sales", [[UNITS.national, "approver"]]),
  person("u-agus", "Agus Setiawan", "Head of Region, Jawa Barat", [[regionUnit("Jawa Barat"), "approver"]]),
  person("u-dewi", "Dewi Anggraini", "Head of Region, Jawa Timur", [[regionUnit("Jawa Timur"), "approver"]]),
  person("u-bima", "Bima Prakoso", "Brand Manager, Sukro", [[UNITS.brands, "operator"]], { attributes: { brand: "Sukro" } }),
];

const LABELS: Record<string, { label: string; description: string }> = {
  [ERP_TABLES.lines]: { label: "Sales lines", description: "One product line on an invoice: date, invoice, region, branch, outlet, salesman, brand, SKU, cartons, price, gross, discount and net sales in rupiah. Cleaned from the QAD export." },
  [ERP_TABLES.outlets]: { label: "Outlets", description: "Every outlet in the export with its type, branch and region. Names repeat; the code identifies the outlet." },
  [ERP_TABLES.products]: { label: "Products", description: "SKUs with their brand and price per carton." },
  [ERP_TABLES.issues]: { label: "Import checks", description: "Every row cleaning changed, kept with a note, or dropped, with the reason." },
  [ERP_TABLES.imports]: { label: "Imports", description: "When the export was loaded, how many rows it had and how many were counted." },
};

/** The seeded accounts' password comes from SIMPUL_SEED_PASSWORD (.env.local or the deployment's secrets), never the repository. */
function seedPassword(): string {
  const pw = env.seedPassword;
  if (!pw || pw.length < PASSWORD.minLength) throw new Error(ERR.seedPasswordMissing(PASSWORD.minLength));
  return pw;
}

function seedPeople(hash: string): void {
  for (const p of PEOPLE) {
    setPasswordHash(p.id, hash);
    put("user", { id: p.id, tenantId: TENANT_ID, email: p.email, name: p.name, title: p.title, platformRoles: p.admin ?? [], active: true, attributes: p.attributes ?? {} });
    for (const [unitId, role] of p.units) setMembership({ userId: p.id, unitId, role });
  }
}

async function seedErpConnection(): Promise<void> {
  const { id, code, name } = ERP_CONNECTION;
  put("connection", {
    id, tenantId: TENANT_ID, code, name, kind: "sqlite", config: { file: ERP_DB },
    readSecret: storeCredentials(TENANT_ID, {}, `sec_${id}_read`),
    writeSecret: storeCredentials(TENANT_ID, {}, `sec_${id}_write`),
    status: "untested", statusNote: "", introspectedAt: null,
  });
  for (const o of await introspectConnection(id)) put("catalog", { ...o, ...LABELS[o.name] } satisfies CatalogObject);
}

/** Replaces the platform store with the seeded tenant and rebuilds the sales database from the export. */
export async function seedPlatform(): Promise<void> {
  const hash = hashPassword(seedPassword());
  seedErp();
  wipe();
  put("tenant", TENANT);
  for (const u of companyUnits()) put("unit", u);
  seedPeople(hash);
  for (const r of claudeRoutes(TENANT_ID)) put("route", r);
  await seedErpConnection();
  record({ tenantId: TENANT_ID, actor: SYSTEM_ACTOR, kind: "admin", target: "seed", detail: { units: list("unit", TENANT_ID).length, users: PEOPLE.length } });
}
