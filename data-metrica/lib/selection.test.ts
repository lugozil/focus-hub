import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHierarchy, filterRows, normalizeFilters, reachFor } from "./selection.ts";
import type { AdInfo, CampaignInfo, FactRow } from "./types.ts";

const campaigns: CampaignInfo[] = [
  { id: "c1", name: "[MIA] A", market: "miami" },
  { id: "c2", name: "[MIA] B", market: "miami" },
  { id: "c3", name: "[PR] C", market: "pr" },
];
const ads: AdInfo[] = [
  { id: "a1", name: "A1", campaignId: "c1", campaignName: "[MIA] A", market: "miami", thumbnailUrl: null },
  { id: "a3", name: "A3", campaignId: "c3", campaignName: "[PR] C", market: "pr", thumbnailUrl: null },
];
const row = (p: Partial<FactRow>): FactRow => ({ date: "2027-01-01", adId: null, campaignId: null, market: "miami", spend: 0, impressions: 0, clicks: 0, lpv: 0, metaLeads: 0, leads: 0, mql: 0, booked: 0, attended: 0, ...p });
const reach = { account: 900, byCampaign: { c1: 500, c2: 300, c3: 200 }, byAd: { a1: 450, a3: 200 } };

test("alcance según el filtro", () => {
  assert.deepEqual(reachFor(reach, { market: "all", campaignIds: [], adId: null }, campaigns), { value: 900, approx: false });
  assert.deepEqual(reachFor(reach, { market: "miami", campaignIds: [], adId: null }, campaigns), { value: 800, approx: true });
  assert.deepEqual(reachFor(reach, { market: "all", campaignIds: ["c3"], adId: null }, campaigns), { value: 200, approx: false });
  assert.deepEqual(reachFor(reach, { market: "all", campaignIds: [], adId: "a1" }, campaigns), { value: 450, approx: false });
});

test("la cascada limpia filtros que ya no aplican", () => {
  assert.deepEqual(normalizeFilters({ market: "pr", campaignIds: ["c1", "c3"], adId: "a1" }, campaigns, ads), { market: "pr", campaignIds: ["c3"], adId: null });
});

test("filtros y jerarquía con fila sin atribuir", () => {
  const rows = [
    row({ adId: "a1", campaignId: "c1", spend: 10, leads: 1 }),
    row({ adId: "a3", campaignId: "c3", market: "pr", spend: 5 }),
    row({ leads: 2 }),
  ];
  assert.equal(filterRows(rows, { market: "pr", campaignIds: [], adId: null }).length, 1);
  assert.equal(filterRows(rows, { market: "all", campaignIds: ["c1"], adId: null }).length, 1);
  const tree = buildHierarchy({ rows, prevRows: null, reach, prevReach: null, campaigns, ads });
  assert.deepEqual(tree.map((n) => n.id), ["market:miami", "market:pr"]);
  const miami = tree[0];
  assert.equal(miami.totals.leads, 3);
  assert.deepEqual(miami.children.map((c) => c.id), ["campaign:c1", "campaign:unattributed:miami"]);
  assert.equal(miami.reach, 500);
});
