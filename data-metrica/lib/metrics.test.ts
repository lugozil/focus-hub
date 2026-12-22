import { test } from "node:test";
import assert from "node:assert/strict";
import { deltaPct, deltaTone, galleryPicks, kpiValue, rankAds, sumRows, targetFor, targetStatus, totalsByBucket, winnerBadges, ZERO, type AdStats } from "./metrics.ts";
import type { AdInfo, FactRow } from "./types.ts";

const row = (p: Partial<FactRow>): FactRow => ({
  date: "2027-01-01", adId: "a", campaignId: "c", market: "miami",
  spend: 0, impressions: 0, clicks: 0, lpv: 0, metaLeads: 0, leads: 0, mql: 0, booked: 0, attended: 0, ...p,
});
const av = { hasAds: true, hasQuality: true };

test("fórmulas del bloque 1 y 2", () => {
  const t = { ...ZERO, spend: 1500, impressions: 100_000, clicks: 1500, lpv: 800, leads: 12, mql: 5, booked: 6, attended: 4 };
  assert.equal(kpiValue("inv", t, av), 1500);
  assert.equal(kpiValue("ctr", t, av), 1.5);
  assert.equal(kpiValue("cpl", t, av), 125);
  assert.equal(kpiValue("cvr", t, av), 1.5);
  assert.equal(kpiValue("mqlRate", t, av), (5 / 12) * 100);
  assert.equal(kpiValue("cpql", t, av), 300);
  assert.equal(kpiValue("cpca", t, av), 250);
  assert.equal(kpiValue("cpa", t, av), 375);
});

test("división entre cero → null (se muestra «—»)", () => {
  assert.equal(kpiValue("cpl", { ...ZERO, spend: 100 }, av), null);
  assert.equal(kpiValue("ctr", ZERO, av), null);
  assert.equal(kpiValue("cvr", ZERO, av), null);
  assert.equal(kpiValue("cpa", { ...ZERO, spend: 50 }, av), null);
});

test("sin GHL no hay métricas de calidad; sin Meta no hay costos", () => {
  const t = { ...ZERO, spend: 100, leads: 2, mql: 1 };
  assert.equal(kpiValue("mql", t, { hasAds: true, hasQuality: false }), null);
  assert.equal(kpiValue("cpql", t, { hasAds: true, hasQuality: false }), null);
  assert.equal(kpiValue("cpl", t, { hasAds: false, hasQuality: true }), null);
  assert.equal(kpiValue("leads", t, { hasAds: false, hasQuality: true }), 2);
});

test("deltas y polaridad semántica", () => {
  assert.equal(deltaPct(112.4, 100)?.toFixed(3), "0.124");
  assert.equal(deltaPct(0, 0), 0);
  assert.equal(deltaPct(5, 0), null);
  assert.equal(deltaPct(null, 3), null);
  assert.equal(deltaTone("cpl", -0.08), "good");
  assert.equal(deltaTone("cpl", 0.08), "bad");
  assert.equal(deltaTone("leads", 0.1), "good");
  assert.equal(deltaTone("leads", -0.1), "bad");
  assert.equal(deltaTone("inv", 0.3), "neutral");
  assert.equal(deltaTone("ctr", 0), "neutral");
});

test("metas: Q1 completa, prorrateo y umbrales", () => {
  assert.deepEqual(targetFor("inv", { since: "2027-01-01", until: "2027-03-31" }), { kind: "sum", value: 4500, label: "Meta Q1" });
  const month = targetFor("leads", { since: "2027-01-01", until: "2027-01-30" })!;
  assert.equal(month.value, 10);
  assert.match(month.label, /30 días/);
  assert.equal(targetFor("reach", { since: "2027-01-01", until: "2027-01-30" }), null);
  const cpl = targetFor("cpl", { since: "2027-01-01", until: "2027-01-07" })!;
  assert.deepEqual(targetStatus("cpl", 140, cpl), { ratio: 140 / 150, met: true });
  assert.equal(targetStatus("cpl", 160, cpl).met, false);
  assert.equal(targetStatus("cvr", 1.5, targetFor("cvr", { since: "2027-01-01", until: "2027-01-07" })).met, true);
  assert.equal(targetStatus("inv", 5000, targetFor("inv", { since: "2027-01-01", until: "2027-03-31" })).met, null);
  assert.equal(targetStatus("cpl", null, cpl).met, null);
});

test("agrupación semanal en bloques de 7 días y mensual", () => {
  const rows = [row({ date: "2027-01-01", spend: 10 }), row({ date: "2027-01-07", spend: 5 }), row({ date: "2027-01-08", spend: 7 }), row({ date: "2027-02-01", spend: 1 })];
  const weeks = totalsByBucket(rows, { since: "2027-01-01", until: "2027-02-01" }, "week");
  assert.equal(weeks.length, 5);
  assert.equal(weeks[0].spend, 15);
  assert.equal(weeks[1].spend, 7);
  const months = totalsByBucket(rows, { since: "2027-01-01", until: "2027-02-01" }, "month");
  assert.deepEqual(months.map((m) => m.spend), [22, 1]);
});

test("sumRows redondea la inversión a centavos", () => {
  assert.equal(sumRows([row({ spend: 0.1 }), row({ spend: 0.2 })]).spend, 0.3);
});

test("ranking e insignias con mínimos de datos", () => {
  const ad = (id: string): AdInfo => ({ id, name: id, campaignId: "c", campaignName: "c", market: "miami", thumbnailUrl: null });
  const stats: AdStats[] = [
    { ad: ad("x"), reach: null, totals: { ...ZERO, spend: 300, impressions: 20_000, clicks: 300, leads: 3, mql: 1 } },
    { ad: ad("y"), reach: null, totals: { ...ZERO, spend: 50, impressions: 800, clicks: 40, leads: 1, mql: 1 } },
    { ad: ad("z"), reach: null, totals: { ...ZERO, spend: 180, impressions: 10_000, clicks: 250, leads: 2, mql: 2 } },
  ];
  assert.deepEqual(rankAds(stats).map((s) => s.ad.id), ["x", "z", "y"]);
  const b = winnerBadges(stats, av);
  assert.deepEqual(b.get("z"), ["cpl", "ctr", "mql"]);
  assert.equal(b.get("y"), undefined); // 1 lead y 800 impresiones: no alcanza el mínimo
});

test("la galería incluye siempre a los ganadores de insignia", () => {
  const ad = (id: string): AdInfo => ({ id, name: id, campaignId: "c", campaignName: "c", market: "pr", thumbnailUrl: null });
  const ranked: AdStats[] = ["a", "b", "c", "d"].map((id) => ({ ad: ad(id), reach: null, totals: ZERO }));
  const picks = galleryPicks(ranked, new Map([["a", ["cpl" as const]], ["d", ["ctr" as const]]]), 2);
  assert.deepEqual(picks.map((p) => [p.stats.ad.id, p.rank]), [["a", 1], ["d", 4]]);
  assert.equal(galleryPicks(ranked, new Map(), 3).length, 3);
});
