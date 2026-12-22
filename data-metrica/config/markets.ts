// Mapeo de campañas a mercado. Convención recomendada: el nombre de la campaña
// en Meta empieza con [MIA] o [PR] (y llega igual en utm_campaign).
// Si una campaña no sigue la convención, agrégala en CAMPAIGN_MARKET_OVERRIDES.

import type { MarketKey } from "../lib/types.ts";

export type MarketDef = {
  key: Exclude<MarketKey, "none">;
  label: string;
  short: string;
  /** Color validado (slots 1 y 2 de la paleta categórica, ver dataviz). */
  color: string;
  patterns: RegExp[];
};

export const MARKETS: MarketDef[] = [
  {
    key: "miami",
    label: "Miami",
    short: "MIA",
    color: "#257de0",
    patterns: [/\[\s*MIA\s*\]/i, /^MIA\b/i, /\bmiami\b/i],
  },
  {
    key: "pr",
    label: "Puerto Rico",
    short: "PR",
    color: "#f47230",
    patterns: [/\[\s*PR\s*\]/i, /^PR\b/i, /puerto\s*rico/i],
  },
];

export const NO_MARKET = { key: "none" as const, label: "Sin mercado", short: "—", color: "#9DA2A8" };

/** campaign_id de Meta → mercado, para campañas con nombres fuera de la convención. */
export const CAMPAIGN_MARKET_OVERRIDES: Record<string, Exclude<MarketKey, "none">> = {
  // "120210000000000000": "miami",
};

export function classifyMarket(text: string | null | undefined, campaignId?: string | null): MarketKey {
  if (campaignId && CAMPAIGN_MARKET_OVERRIDES[campaignId]) return CAMPAIGN_MARKET_OVERRIDES[campaignId];
  if (!text) return "none";
  for (const m of MARKETS) {
    if (m.patterns.some((p) => p.test(text))) return m.key;
  }
  return "none";
}

export function marketMeta(key: MarketKey) {
  return MARKETS.find((m) => m.key === key) ?? NO_MARKET;
}
