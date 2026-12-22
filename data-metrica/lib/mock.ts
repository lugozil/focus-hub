// DATOS DE EJEMPLO para ver y probar el dashboard sin credenciales.
// Deterministas por (anuncio, fecha): el mismo día da siempre los mismos
// números, en cualquier rango. Calibrados para Q1 2027 ≈ $4,500.

import type { AdInfo, CampaignInfo, DateRange, FactRow, InsightRow, InsightsLevel, MarketKey, MarketingPayload, PeriodData, ReachTotals, TimeIncrement } from "./types.ts";
import { DEFAULT_TIMEZONE, bucketsFor, eachDay, rangeLength } from "./dates.ts";

/** Las campañas de ejemplo arrancan aquí: antes no hay datos. */
const LAUNCH = "2026-10-01";
const Q1_START = "2027-01-01";
/** Ajustes finos para que Q1 quede cerca de las metas (≈33 leads, ≈13 MQL). */
const CVR_SCALE = 0.75;
const MQL_SCALE = 0.85;

type DemoCampaign = { id: string; name: string; market: Exclude<MarketKey, "none">; dailyBudget: number; cpm: number };
type DemoAd = {
  id: string;
  name: string;
  campaignId: string;
  start: string;
  weight: number;
  ctr: number;
  lpvRate: number;
  cvr: number;
  mqlRate: number;
  bookRate: number;
  showRate: number;
};

const CAMPAIGNS: DemoCampaign[] = [
  { id: "demo-c-mia-perf", name: "[MIA] Performance · Mapa de Fugas", market: "miami", dailyBudget: 18, cpm: 16 },
  { id: "demo-c-mia-studio", name: "[MIA] Studio · Contenido para dealers", market: "miami", dailyBudget: 9.5, cpm: 14 },
  { id: "demo-c-pr-perf", name: "[PR] Performance · Mapa de Fugas", market: "pr", dailyBudget: 14, cpm: 10 },
  { id: "demo-c-pr-studio", name: "[PR] Studio · Contenido para dealers", market: "pr", dailyBudget: 8.5, cpm: 9 },
];

const ADS: DemoAd[] = [
  { id: "mia-perf-vsl", name: "VSL 60s · ¿Dónde se te escapan los leads?", campaignId: "demo-c-mia-perf", start: LAUNCH, weight: 0.45, ctr: 0.017, lpvRate: 0.36, cvr: 0.021, mqlRate: 0.55, bookRate: 0.6, showRate: 0.75 },
  { id: "mia-perf-testimonio", name: "Testimonio · Dealer que llenó su agenda", campaignId: "demo-c-mia-perf", start: LAUNCH, weight: 0.35, ctr: 0.014, lpvRate: 0.34, cvr: 0.018, mqlRate: 0.5, bookRate: 0.55, showRate: 0.7 },
  { id: "mia-perf-dealer", name: "Video · Gerente de ventas en piso", campaignId: "demo-c-mia-perf", start: "2027-01-15", weight: 0.3, ctr: 0.023, lpvRate: 0.28, cvr: 0.011, mqlRate: 0.35, bookRate: 0.45, showRate: 0.6 },
  { id: "mia-studio-reel", name: "Reel · Detrás de cámara en el dealer", campaignId: "demo-c-mia-studio", start: LAUNCH, weight: 0.6, ctr: 0.021, lpvRate: 0.38, cvr: 0.014, mqlRate: 0.42, bookRate: 0.5, showRate: 0.7 },
  { id: "mia-studio-equipo", name: "Imagen · Nosotros creamos, tú vendes", campaignId: "demo-c-mia-studio", start: LAUNCH, weight: 0.4, ctr: 0.012, lpvRate: 0.33, cvr: 0.011, mqlRate: 0.38, bookRate: 0.45, showRate: 0.65 },
  { id: "pr-perf-vsl", name: "VSL 60s · Mapa de Fugas", campaignId: "demo-c-pr-perf", start: LAUNCH, weight: 0.55, ctr: 0.016, lpvRate: 0.33, cvr: 0.017, mqlRate: 0.36, bookRate: 0.5, showRate: 0.65 },
  { id: "pr-perf-dealer", name: "Video · Dealer de la isla", campaignId: "demo-c-pr-perf", start: "2026-11-01", weight: 0.45, ctr: 0.019, lpvRate: 0.31, cvr: 0.014, mqlRate: 0.3, bookRate: 0.45, showRate: 0.6 },
  { id: "pr-studio-comparativa", name: "Carrusel · Foto genérica vs. FOCUS Studio", campaignId: "demo-c-pr-studio", start: LAUNCH, weight: 0.55, ctr: 0.015, lpvRate: 0.34, cvr: 0.013, mqlRate: 0.3, bookRate: 0.45, showRate: 0.6 },
  { id: "pr-studio-suv", name: "Reel · Filmación de SUV de lujo", campaignId: "demo-c-pr-studio", start: "2027-02-01", weight: 0.45, ctr: 0.026, lpvRate: 0.26, cvr: 0.009, mqlRate: 0.25, bookRate: 0.4, showRate: 0.55 },
];

function hashSeed(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(lambda: number, rand: () => number) {
  if (lambda <= 0) return 0;
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rand();
  } while (p > limit && k < 50);
  return k - 1;
}

function binomial(n: number, p: number, rand: () => number) {
  let k = 0;
  for (let i = 0; i < n; i++) if (rand() < p) k++;
  return k;
}

const campaignById = new Map(CAMPAIGNS.map((c) => [c.id, c]));

export const DEMO_CAMPAIGNS: CampaignInfo[] = CAMPAIGNS.map(({ id, name, market }) => ({ id, name, market }));
export const DEMO_ADS: AdInfo[] = ADS.map((a) => {
  const c = campaignById.get(a.campaignId)!;
  return { id: a.id, name: a.name, campaignId: c.id, campaignName: c.name, market: c.market, thumbnailUrl: `/demo/${a.id}.jpg` };
});

function adDay(ad: DemoAd, date: string, activeWeight: number): FactRow | null {
  if (date < ad.start || activeWeight <= 0) return null;
  const c = campaignById.get(ad.campaignId)!;
  const rand = mulberry32(hashSeed(`${ad.id}|${date}`));
  const jitter = (spread: number) => 1 + (rand() - 0.5) * spread;
  // Antes de Q1 se invertía un poco menos y la landing convertía peor.
  const before = date < Q1_START;
  const budget = c.dailyBudget * (before ? 0.85 : 1);
  const spend = Math.round(budget * (ad.weight / activeWeight) * jitter(0.35) * 100) / 100;
  const impressions = Math.round((spend / c.cpm) * 1000 * jitter(0.25));
  const clicks = Math.round(impressions * ad.ctr * jitter(0.4));
  const lpv = Math.round(clicks * ad.lpvRate * jitter(0.3));
  const leads = poisson(lpv * ad.cvr * CVR_SCALE * (before ? 0.85 : 1), rand);
  const booked = binomial(leads, ad.bookRate, rand);
  return {
    date,
    adId: ad.id,
    campaignId: c.id,
    market: c.market,
    spend,
    impressions,
    clicks,
    lpv,
    metaLeads: leads + poisson(lpv * ad.cvr * CVR_SCALE * 0.15, rand),
    leads,
    mql: binomial(leads, ad.mqlRate * MQL_SCALE, rand),
    booked,
    attended: binomial(booked, ad.showRate, rand),
  };
}

/** Leads de Meta que llegan a GHL sin UTM utilizable («Sin atribuir»). */
function unattributedDay(market: Exclude<MarketKey, "none">, date: string): FactRow | null {
  const rand = mulberry32(hashSeed(`unattributed|${market}|${date}`));
  const leads = poisson(0.015, rand);
  if (!leads) return null;
  const booked = binomial(leads, 0.45, rand);
  return {
    date,
    adId: null,
    campaignId: null,
    market,
    spend: 0,
    impressions: 0,
    clicks: 0,
    lpv: 0,
    metaLeads: 0,
    leads,
    mql: binomial(leads, 0.35, rand),
    booked,
    attended: binomial(booked, 0.6, rand),
  };
}

export function demoRows(range: DateRange): FactRow[] {
  const rows: FactRow[] = [];
  for (const date of eachDay(range)) {
    if (date < LAUNCH) continue;
    for (const c of CAMPAIGNS) {
      const active = ADS.filter((a) => a.campaignId === c.id && date >= a.start);
      const activeWeight = active.reduce((s, a) => s + a.weight, 0);
      for (const ad of active) {
        const row = adDay(ad, date, activeWeight);
        if (row) rows.push(row);
      }
    }
    for (const market of ["miami", "pr"] as const) {
      const row = unattributedDay(market, date);
      if (row) rows.push(row);
    }
  }
  return rows;
}

function demoReach(rows: FactRow[], range: DateRange): ReachTotals {
  const frequency = 1.3 + 0.012 * rangeLength(range);
  const impressionsByAd: Record<string, number> = {};
  for (const r of rows) if (r.adId) impressionsByAd[r.adId] = (impressionsByAd[r.adId] ?? 0) + r.impressions;
  const byAd: Record<string, number> = {};
  for (const [id, imp] of Object.entries(impressionsByAd)) byAd[id] = Math.round(imp / frequency);
  const byCampaign: Record<string, number> = {};
  for (const c of CAMPAIGNS) {
    const ads = ADS.filter((a) => a.campaignId === c.id && byAd[a.id]);
    if (!ads.length) continue;
    const sum = ads.reduce((s, a) => s + byAd[a.id], 0);
    byCampaign[c.id] = Math.round(sum * (ads.length > 1 ? 0.82 : 1));
  }
  const campaignSum = Object.values(byCampaign).reduce((a, b) => a + b, 0);
  return { account: Math.round(campaignSum * 0.92), byCampaign, byAd };
}

function demoPeriod(range: DateRange): PeriodData {
  const rows = demoRows(range);
  return { range, rows, reach: demoReach(rows, range) };
}

export function buildDemoPayload(current: DateRange, compare: DateRange | null, warnings: string[] = []): MarketingPayload {
  return {
    mode: "demo",
    sources: { meta: "demo", ghl: "demo" },
    leadSource: "ghl",
    hasQuality: true,
    hasAds: true,
    syncedAt: new Date().toISOString(),
    timezone: DEFAULT_TIMEZONE,
    currency: "USD",
    warnings,
    campaigns: DEMO_CAMPAIGNS,
    ads: DEMO_ADS,
    current: demoPeriod(current),
    compare: compare ? demoPeriod(compare) : null,
  };
}

/** Respuesta de ejemplo de /api/meta/insights con la misma forma que la real. */
export function demoInsights(level: InsightsLevel, range: DateRange, increment: TimeIncrement): InsightRow[] {
  const rows = demoRows(range).filter((r) => r.adId !== null);
  const buckets =
    increment === "all_days"
      ? [{ start: range.since, end: range.until }]
      : bucketsFor(range, increment === "1" ? "day" : increment === "7" ? "week" : "month");
  const ads = new Map(DEMO_ADS.map((a) => [a.id, a]));
  const out: InsightRow[] = [];
  for (const b of buckets) {
    const inBucket = rows.filter((r) => r.date >= b.start && r.date <= b.end);
    const groups = new Map<string, FactRow[]>();
    for (const r of inBucket) {
      const key = level === "account" ? "account" : level === "campaign" ? r.campaignId! : r.adId!;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    const frequency = 1.3 + 0.012 * rangeLength({ since: b.start, until: b.end });
    for (const [key, list] of groups) {
      const spend = Math.round(list.reduce((s, r) => s + r.spend, 0) * 100) / 100;
      const impressions = list.reduce((s, r) => s + r.impressions, 0);
      const clicks = list.reduce((s, r) => s + r.clicks, 0);
      const ad = level === "ad" ? ads.get(key) : undefined;
      const campaignId = level === "campaign" ? key : ad?.campaignId;
      out.push({
        dateStart: b.start,
        dateStop: b.end,
        campaignId,
        campaignName: campaignId ? campaignById.get(campaignId)?.name : undefined,
        adId: ad?.id,
        adName: ad?.name,
        spend,
        reach: Math.round(impressions / frequency),
        impressions,
        clicks,
        ctr: impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : null,
        lpv: list.reduce((s, r) => s + r.lpv, 0),
        leads: list.reduce((s, r) => s + r.metaLeads, 0),
      });
    }
  }
  return out;
}
