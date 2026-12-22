// Filtros en cascada (mercado → campañas → anuncio), alcance según el filtro
// y la jerarquía Mercado › Campaña › Anuncio de la tabla desglosada.

import type { AdInfo, CampaignInfo, FactRow, MarketKey, ReachTotals } from "./types.ts";
import { sumRows, type Totals } from "./metrics.ts";
import { MARKETS, NO_MARKET, marketMeta } from "../config/markets.ts";

export type Filters = {
  market: MarketKey | "all";
  campaignIds: string[];
  adId: string | null;
};

export const NO_FILTERS: Filters = { market: "all", campaignIds: [], adId: null };

export function hasFilters(f: Filters) {
  return f.market !== "all" || f.campaignIds.length > 0 || f.adId !== null;
}

export function filterRows(rows: readonly FactRow[], f: Filters): FactRow[] {
  const campaigns = f.campaignIds.length ? new Set(f.campaignIds) : null;
  return rows.filter(
    (r) =>
      (f.market === "all" || r.market === f.market) &&
      (!campaigns || (r.campaignId !== null && campaigns.has(r.campaignId))) &&
      (f.adId === null || r.adId === f.adId)
  );
}

export function campaignsForMarket(campaigns: readonly CampaignInfo[], market: Filters["market"]) {
  return campaigns.filter((c) => market === "all" || c.market === market);
}

export function adsForSelection(ads: readonly AdInfo[], market: Filters["market"], campaignIds: readonly string[]) {
  const set = campaignIds.length ? new Set(campaignIds) : null;
  return ads.filter((a) => (market === "all" || a.market === market) && (!set || set.has(a.campaignId)));
}

/** Quita del filtro lo que ya no existe en la cascada (p. ej. al cambiar de mercado). */
export function normalizeFilters(f: Filters, campaigns: readonly CampaignInfo[], ads: readonly AdInfo[]): Filters {
  const allowedCampaigns = new Set(campaignsForMarket(campaigns, f.market).map((c) => c.id));
  const campaignIds = f.campaignIds.filter((id) => allowedCampaigns.has(id));
  const allowedAds = new Set(adsForSelection(ads, f.market, campaignIds).map((a) => a.id));
  const adId = f.adId && allowedAds.has(f.adId) ? f.adId : null;
  return { market: f.market, campaignIds, adId };
}

export type ReachValue = { value: number | null; approx: boolean };

/**
 * El alcance (personas únicas) no se puede sumar. Sin filtros se usa el total
 * de la cuenta; con un anuncio o una campaña, el suyo; con varias campañas o un
 * mercado, la suma de campañas (aproximada: una persona pudo ver dos campañas).
 */
export function reachFor(reach: ReachTotals, f: Filters, campaigns: readonly CampaignInfo[]): ReachValue {
  if (f.adId) return { value: reach.byAd[f.adId] ?? null, approx: false };
  const ids = f.campaignIds.length ? f.campaignIds : f.market === "all" ? null : campaignsForMarket(campaigns, f.market).map((c) => c.id);
  if (ids === null) return { value: reach.account, approx: false };
  const values = ids.map((id) => reach.byCampaign[id]).filter((v): v is number => typeof v === "number");
  if (!values.length) return { value: ids.length ? 0 : null, approx: false };
  return { value: values.reduce((a, b) => a + b, 0), approx: values.length > 1 };
}

export type NodeLevel = "market" | "campaign" | "ad";

export type TableNode = {
  id: string;
  level: NodeLevel;
  label: string;
  market: MarketKey;
  totals: Totals;
  prev: Totals | null;
  reach: number | null;
  prevReach: number | null;
  reachApprox: boolean;
  /** Fila de leads sin anuncio identificado. */
  unattributed?: boolean;
  thumbnailUrl?: string | null;
  campaignName?: string;
  children: TableNode[];
};

const UNATTRIBUTED_CAMPAIGN = "Sin atribuir (lead de Meta sin campaña identificada)";
const UNATTRIBUTED_AD = "Sin anuncio identificado";

const sumReach = (values: (number | undefined)[]) => {
  const nums = values.filter((v): v is number => typeof v === "number");
  return nums.length ? nums.reduce((a, b) => a + b, 0) : null;
};

/** Árbol Mercado › Campaña › Anuncio con totales del período y del período de comparación. */
export function buildHierarchy(args: {
  rows: readonly FactRow[];
  prevRows: readonly FactRow[] | null;
  reach: ReachTotals;
  prevReach: ReachTotals | null;
  campaigns: readonly CampaignInfo[];
  ads: readonly AdInfo[];
}): TableNode[] {
  const { rows, prevRows, reach, prevReach, campaigns, ads } = args;
  const by = <K>(list: readonly FactRow[] | null, key: (r: FactRow) => K) => {
    const map = new Map<K, FactRow[]>();
    for (const r of list ?? []) {
      const k = key(r);
      const arr = map.get(k);
      if (arr) arr.push(r);
      else map.set(k, [r]);
    }
    return map;
  };
  const curByAd = by(rows, (r) => `${r.campaignId ?? "-"}|${r.adId ?? "-"}|${r.market}`);
  const prevByAd = by(prevRows, (r) => `${r.campaignId ?? "-"}|${r.adId ?? "-"}|${r.market}`);
  const totalsOf = (map: Map<string, FactRow[]>, key: string) => sumRows(map.get(key) ?? []);
  const has = (key: string) => curByAd.has(key) || prevByAd.has(key);

  const marketKeys = [...MARKETS.map((m) => m.key), NO_MARKET.key] as MarketKey[];
  const nodes: TableNode[] = [];

  for (const market of marketKeys) {
    const campaignNodes: TableNode[] = [];
    const marketCampaigns = campaigns.filter((c) => c.market === market);

    for (const c of marketCampaigns) {
      const adNodes: TableNode[] = [];
      for (const a of ads.filter((x) => x.campaignId === c.id && x.market === market)) {
        const key = `${c.id}|${a.id}|${market}`;
        if (!has(key)) continue;
        adNodes.push({
          id: `ad:${a.id}`,
          level: "ad",
          label: a.name,
          market,
          totals: totalsOf(curByAd, key),
          prev: prevRows ? totalsOf(prevByAd, key) : null,
          reach: reach.byAd[a.id] ?? null,
          prevReach: prevReach ? (prevReach.byAd[a.id] ?? null) : null,
          reachApprox: false,
          thumbnailUrl: a.thumbnailUrl,
          campaignName: c.name,
          children: [],
        });
      }
      const orphanKey = `${c.id}|-|${market}`;
      if (has(orphanKey)) {
        adNodes.push({
          id: `ad:unattributed:${c.id}`,
          level: "ad",
          label: UNATTRIBUTED_AD,
          market,
          totals: totalsOf(curByAd, orphanKey),
          prev: prevRows ? totalsOf(prevByAd, orphanKey) : null,
          reach: null,
          prevReach: null,
          reachApprox: false,
          unattributed: true,
          campaignName: c.name,
          children: [],
        });
      }
      if (!adNodes.length) continue;
      campaignNodes.push({
        id: `campaign:${c.id}`,
        level: "campaign",
        label: c.name,
        market,
        totals: sumTotals(adNodes.map((n) => n.totals)),
        prev: prevRows ? sumTotals(adNodes.map((n) => n.prev!)) : null,
        reach: reach.byCampaign[c.id] ?? null,
        prevReach: prevReach ? (prevReach.byCampaign[c.id] ?? null) : null,
        reachApprox: false,
        children: adNodes,
      });
    }

    const noCampaignKey = `-|-|${market}`;
    if (has(noCampaignKey)) {
      campaignNodes.push({
        id: `campaign:unattributed:${market}`,
        level: "campaign",
        label: UNATTRIBUTED_CAMPAIGN,
        market,
        totals: totalsOf(curByAd, noCampaignKey),
        prev: prevRows ? totalsOf(prevByAd, noCampaignKey) : null,
        reach: null,
        prevReach: null,
        reachApprox: false,
        unattributed: true,
        children: [],
      });
    }
    if (!campaignNodes.length) continue;

    const realCampaigns = campaignNodes.filter((n) => !n.unattributed);
    nodes.push({
      id: `market:${market}`,
      level: "market",
      label: marketMeta(market).label,
      market,
      totals: sumTotals(campaignNodes.map((n) => n.totals)),
      prev: prevRows ? sumTotals(campaignNodes.map((n) => n.prev!)) : null,
      reach: sumReach(realCampaigns.map((n) => n.reach ?? undefined)),
      prevReach: prevReach ? sumReach(realCampaigns.map((n) => n.prevReach ?? undefined)) : null,
      reachApprox: realCampaigns.length > 1,
      children: campaignNodes,
    });
  }
  return nodes;
}

function sumTotals(list: Totals[]): Totals {
  const out = { ...list[0] };
  for (const t of list.slice(1)) for (const k of Object.keys(out) as (keyof Totals)[]) out[k] += t[k];
  out.spend = Math.round(out.spend * 100) / 100;
  return out;
}
