// Estado de la vista ↔ URL, para que cualquier vista se pueda compartir con un enlace.

import { isValidRange, presetRange, previousPeriod, type Preset } from "@/lib/dates.ts";
import { KPI, type KpiKey } from "@/lib/metrics.ts";
import type { Filters } from "@/lib/selection.ts";
import type { DateRange, Granularity, MarketKey } from "@/lib/types.ts";

export type CompareMode = "prev" | "custom" | "off";
export type ViewMode = "exec" | "detail";

export type UiState = {
  preset: Preset;
  range: DateRange;
  cmp: CompareMode;
  cmpRange: DateRange | null;
  filters: Filters;
  granularity: Granularity;
  view: ViewMode;
  metricA: KpiKey;
  metricB: KpiKey;
};

const PRESET_KEYS = new Set(["last7", "last30", "month", "q1"]);
const MARKET_KEYS = new Set(["miami", "pr", "none"]);

export function parseState(params: URLSearchParams, today: string): UiState {
  const rawPreset = params.get("r") ?? "q1";
  const custom = { since: params.get("since") ?? "", until: params.get("until") ?? "" };
  let preset: Preset = PRESET_KEYS.has(rawPreset) ? (rawPreset as Preset) : rawPreset === "custom" && isValidRange(custom) ? "custom" : "q1";
  let range = preset === "custom" ? custom : presetRange(preset as Exclude<Preset, "custom">, today);
  if (!isValidRange(range)) {
    preset = "q1";
    range = presetRange("q1", today);
  }

  const cmpRaw = params.get("cmp");
  const cmpCustom = { since: params.get("cs") ?? "", until: params.get("cu") ?? "" };
  let cmp: CompareMode = cmpRaw === "off" ? "off" : cmpRaw === "custom" && isValidRange(cmpCustom) ? "custom" : "prev";
  const cmpRange = cmp === "custom" ? cmpCustom : null;
  if (cmp === "custom" && !cmpRange) cmp = "prev";

  const market = params.get("mk");
  const metric = (key: string | null, fallback: KpiKey): KpiKey => (key && key in KPI && KPI[key as KpiKey].chartable ? (key as KpiKey) : fallback);
  const g = params.get("g");
  return {
    preset,
    range,
    cmp,
    cmpRange,
    filters: {
      market: market && MARKET_KEYS.has(market) ? (market as MarketKey) : "all",
      campaignIds: (params.get("cp") ?? "").split(",").filter(Boolean),
      adId: params.get("ad") || null,
    },
    granularity: g === "day" || g === "month" ? g : "week",
    view: params.get("v") === "detail" ? "detail" : "exec",
    metricA: metric(params.get("a"), "inv"),
    metricB: metric(params.get("b"), "leads"),
  };
}

export function serializeState(s: UiState): string {
  const p = new URLSearchParams();
  if (s.preset !== "q1") p.set("r", s.preset);
  if (s.preset === "custom") {
    p.set("since", s.range.since);
    p.set("until", s.range.until);
  }
  if (s.cmp !== "prev") p.set("cmp", s.cmp);
  if (s.cmp === "custom" && s.cmpRange) {
    p.set("cs", s.cmpRange.since);
    p.set("cu", s.cmpRange.until);
  }
  if (s.filters.market !== "all") p.set("mk", s.filters.market);
  if (s.filters.campaignIds.length) p.set("cp", s.filters.campaignIds.join(","));
  if (s.filters.adId) p.set("ad", s.filters.adId);
  if (s.granularity !== "week") p.set("g", s.granularity);
  if (s.view !== "exec") p.set("v", s.view);
  if (s.metricA !== "inv") p.set("a", s.metricA);
  if (s.metricB !== "leads") p.set("b", s.metricB);
  const q = p.toString();
  return q ? `?${q}` : "";
}

export function compareRangeOf(s: UiState): DateRange | null {
  if (s.cmp === "off") return null;
  if (s.cmp === "custom") return s.cmpRange;
  return previousPeriod(s.range);
}

export function apiQuery(s: UiState) {
  const p = new URLSearchParams({ since: s.range.since, until: s.range.until, cmp: s.cmp });
  if (s.cmp === "custom" && s.cmpRange) {
    p.set("cmpSince", s.cmpRange.since);
    p.set("cmpUntil", s.cmpRange.until);
  }
  return p.toString();
}
