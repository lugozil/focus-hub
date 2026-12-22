// Matemática de KPIs: sin React ni red, para poder probarla con node --test.
// Toda división entre cero devuelve null (la interfaz lo muestra como «—»).

import type { AdInfo, DateRange, FactRow, Granularity } from "./types.ts";
import { bucketIndexByDate, bucketsFor, rangeLength } from "./dates.ts";
import { QUARTER, TARGETS, WINNER_RULES, type TargetDef } from "../config/targets.ts";

export type Totals = {
  spend: number;
  impressions: number;
  clicks: number;
  lpv: number;
  metaLeads: number;
  leads: number;
  mql: number;
  booked: number;
  attended: number;
};

const FIELDS = ["spend", "impressions", "clicks", "lpv", "metaLeads", "leads", "mql", "booked", "attended"] as const;

export const ZERO: Totals = { spend: 0, impressions: 0, clicks: 0, lpv: 0, metaLeads: 0, leads: 0, mql: 0, booked: 0, attended: 0 };

export function sumRows(rows: readonly FactRow[]): Totals {
  const t = { ...ZERO };
  for (const r of rows) for (const f of FIELDS) t[f] += r[f];
  t.spend = Math.round(t.spend * 100) / 100;
  return t;
}

export type KpiKey = "inv" | "reach" | "ctr" | "leads" | "cpl" | "cvr" | "mql" | "mqlRate" | "cpql" | "cpca" | "cpa";
export type KpiFormat = "money" | "int" | "pct";
/** up: subir es bueno · down: bajar es bueno (costos) · neutral: ni bueno ni malo (inversión). */
export type Polarity = "up" | "down" | "neutral";

export type KpiDef = {
  key: KpiKey;
  label: string;
  abbr: string;
  block: 1 | 2;
  format: KpiFormat;
  polarity: Polarity;
  formula: string;
  /** Explicación en lenguaje simple, para quien no conoce la sigla. */
  help: string;
  /** De qué sistema sale el dato. */
  source: string;
  /** Se puede graficar por día/semana/mes (el alcance no, porque no es sumable). */
  chartable: boolean;
};

export const KPI_DEFS: KpiDef[] = [
  { key: "inv", label: "Inversión", abbr: "INV", block: 1, format: "money", polarity: "neutral", formula: "Suma de la inversión publicitaria en Meta Ads.", help: "Lo que se pagó a Meta por los anuncios.", source: "Meta Ads: lo que reporta la cuenta publicitaria para el período.", chartable: true },
  { key: "reach", label: "Alcance", abbr: "Reach", block: 1, format: "int", polarity: "up", formula: "Personas únicas alcanzadas (dato de Meta para el período completo; no se suma por días).", help: "Personas distintas que vieron al menos un anuncio.", source: "Meta Ads.", chartable: false },
  { key: "ctr", label: "Tasa de clics", abbr: "CTR", block: 1, format: "pct", polarity: "up", formula: "(Clics / Impresiones) × 100", help: "De cada 100 veces que se mostró un anuncio, cuántas terminaron en clic.", source: "Meta Ads: clics e impresiones de los anuncios.", chartable: true },
  { key: "leads", label: "Leads", abbr: "Leads", block: 1, format: "int", polarity: "up", formula: "Se cuentan los contactos creados en GoHighLevel durante el período que llegaron desde un anuncio de Meta.", help: "Personas que dejaron sus datos en la landing viniendo de un anuncio.", source: "GoHighLevel: contactos creados en el período que llegaron desde un anuncio de Meta (se reconoce por los UTM o el fbclid que manda la landing).", chartable: true },
  { key: "cpl", label: "Costo por lead", abbr: "CPL", block: 1, format: "money", polarity: "down", formula: "Inversión / Leads", help: "Lo que costó, en promedio, conseguir cada lead.", source: "Inversión de Meta Ads dividida entre los leads de GoHighLevel.", chartable: true },
  { key: "cvr", label: "Conversión de la landing", abbr: "Landing CVR", block: 1, format: "pct", polarity: "up", formula: "(Leads / Visitas a la landing) × 100. Visitas = landing page views de Meta.", help: "De cada 100 visitas a la landing, cuántas dejaron sus datos.", source: "Leads de GoHighLevel y visitas a la landing que mide el píxel de Meta.", chartable: true },
  { key: "mql", label: "Leads calificados", abbr: "MQL", block: 2, format: "int", polarity: "up", formula: "Se cuentan los leads del período que hoy cumplen la regla de calificado. Si el equipo califica un lead días después, el número de ese período sube.", help: "Leads que el equipo de ventas considera buenos prospectos.", source: "GoHighLevel: la etapa del pipeline en la que está la oportunidad de cada lead.", chartable: true },
  { key: "mqlRate", label: "Tasa de calificación", abbr: "MQL Rate", block: 2, format: "pct", polarity: "up", formula: "(MQL / Leads) × 100", help: "De cada 100 leads, cuántos resultan calificados.", source: "GoHighLevel.", chartable: true },
  { key: "cpql", label: "Costo por lead calificado", abbr: "CPQL", block: 2, format: "money", polarity: "down", formula: "Inversión / MQL", help: "Lo que costó, en promedio, cada lead calificado.", source: "Inversión de Meta Ads dividida entre los leads calificados de GoHighLevel.", chartable: true },
  { key: "cpca", label: "Costo por llamada agendada", abbr: "CPCA", block: 2, format: "money", polarity: "down", formula: "Inversión / Llamadas agendadas", help: "Lo que costó cada llamada que quedó en agenda.", source: "Inversión de Meta Ads dividida entre las llamadas agendadas de GoHighLevel.", chartable: true },
  { key: "cpa", label: "Costo por asistencia", abbr: "CPA*", block: 2, format: "money", polarity: "down", formula: "Inversión / Asistencias", help: "Lo que costó cada persona que sí se presentó a la llamada.", source: "Inversión de Meta Ads dividida entre las asistencias de GoHighLevel.", chartable: true },
];

export const KPI = Object.fromEntries(KPI_DEFS.map((d) => [d.key, d])) as Record<KpiKey, KpiDef>;

export type Availability = { hasAds: boolean; hasQuality: boolean };
export type KpiInput = Totals & { reach?: number | null };

const ratio = (n: number, d: number, scale = 1) => (d > 0 ? (n / d) * scale : null);

export function kpiValue(key: KpiKey, t: KpiInput, av: Availability): number | null {
  switch (key) {
    case "inv":
      return av.hasAds ? t.spend : null;
    case "reach":
      return av.hasAds ? (t.reach ?? null) : null;
    case "ctr":
      return av.hasAds ? ratio(t.clicks, t.impressions, 100) : null;
    case "leads":
      return t.leads;
    case "cpl":
      return av.hasAds ? ratio(t.spend, t.leads) : null;
    case "cvr":
      return av.hasAds ? ratio(t.leads, t.lpv, 100) : null;
    case "mql":
      return av.hasQuality ? t.mql : null;
    case "mqlRate":
      return av.hasQuality ? ratio(t.mql, t.leads, 100) : null;
    case "cpql":
      return av.hasAds && av.hasQuality ? ratio(t.spend, t.mql) : null;
    case "cpca":
      return av.hasAds && av.hasQuality ? ratio(t.spend, t.booked) : null;
    case "cpa":
      return av.hasAds && av.hasQuality ? ratio(t.spend, t.attended) : null;
  }
}

/** Cambio relativo (0.124 = +12.4 %). null si no hay base para comparar. */
export function deltaPct(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return (current - previous) / Math.abs(previous);
}

export type Tone = "good" | "bad" | "neutral";

export function deltaTone(key: KpiKey, delta: number | null): Tone {
  if (delta === null || Math.abs(delta) < 0.0005) return "neutral";
  const polarity = KPI[key].polarity;
  if (polarity === "neutral") return "neutral";
  const improved = polarity === "up" ? delta > 0 : delta < 0;
  return improved ? "good" : "bad";
}

export type TargetInfo = {
  kind: TargetDef["kind"];
  value: number;
  label: string;
};

/**
 * Meta aplicable al rango. Las de suma (INV, Leads, MQL) se prorratean al
 * número de días del rango sobre los 90 días de Q1.
 */
export function targetFor(key: KpiKey, range: DateRange): TargetInfo | null {
  const def = TARGETS[key as keyof typeof TARGETS];
  if (!def) return null;
  if (def.kind !== "sum") {
    return { kind: def.kind, value: def.value, label: "Meta Q1" };
  }
  const days = rangeLength(range);
  const isQuarter = range.since === QUARTER.since && range.until === QUARTER.until;
  const value = isQuarter ? def.value : Math.round(((def.value * days) / QUARTER.days) * 100) / 100;
  return { kind: "sum", value, label: isQuarter ? "Meta Q1" : `Meta Q1 prorrateada a ${days} ${days === 1 ? "día" : "días"}` };
}

export type TargetStatus = { ratio: number | null; met: boolean | null };

export function targetStatus(key: KpiKey, value: number | null, target: TargetInfo | null): TargetStatus {
  if (!target || value === null) return { ratio: null, met: null };
  const r = target.value > 0 ? value / target.value : null;
  if (target.kind === "sum") {
    // La inversión es ritmo de gasto, no un logro: no se marca como cumplida o no.
    return { ratio: r, met: key === "inv" ? null : value >= target.value };
  }
  if (target.kind === "max") return { ratio: r, met: value <= target.value };
  return { ratio: r, met: value >= target.value };
}

/** Totales por bucket (día, semana o mes) del rango. */
export function totalsByBucket(rows: readonly FactRow[], range: DateRange, granularity: Granularity): Totals[] {
  const buckets = bucketsFor(range, granularity);
  const index = bucketIndexByDate(range, buckets);
  const out = buckets.map(() => ({ ...ZERO }));
  for (const r of rows) {
    const i = index.get(r.date);
    if (i === undefined) continue;
    for (const f of FIELDS) out[i][f] += r[f];
  }
  return out;
}

export function seriesFor(rows: readonly FactRow[], range: DateRange, granularity: Granularity, key: KpiKey, av: Availability) {
  return totalsByBucket(rows, range, granularity).map((t) => kpiValue(key, t, av));
}

export type AdStats = { ad: AdInfo; totals: Totals; reach: number | null };
export type Badge = "cpl" | "ctr" | "mql";

export const BADGE_LABELS: Record<Badge, string> = {
  cpl: "Lead más barato",
  ctr: "Más clics",
  mql: "Más calificados",
};

/** Mejor primero: más leads, luego menor CPL, luego más inversión. */
export function rankAds(stats: readonly AdStats[]): AdStats[] {
  const cpl = (s: AdStats) => (s.totals.leads > 0 ? s.totals.spend / s.totals.leads : Number.POSITIVE_INFINITY);
  return stats
    .filter((s) => s.totals.spend > 0 || s.totals.leads > 0)
    .slice()
    .sort((a, b) => b.totals.leads - a.totals.leads || cpl(a) - cpl(b) || b.totals.spend - a.totals.spend);
}

export type GalleryItem = { stats: AdStats; rank: number };

/**
 * Selección de la galería de piezas ganadoras: los `max` primeros del ranking, pero
 * todo anuncio con insignia entra siempre (desplaza a los últimos sin insignia).
 * Conserva el puesto real del ranking para mostrarlo en la tarjeta.
 */
export function galleryPicks(ranked: readonly AdStats[], badges: ReadonlyMap<string, Badge[]>, max: number): GalleryItem[] {
  const all = ranked.map((stats, i) => ({ stats, rank: i + 1 }));
  const picked = all.slice(0, max);
  for (const item of all.slice(max)) {
    if (!badges.has(item.stats.ad.id)) continue;
    const drop = picked.findLastIndex((p) => !badges.has(p.stats.ad.id));
    if (drop === -1) break;
    picked.splice(drop, 1);
    picked.push(item);
  }
  return picked.sort((a, b) => a.rank - b.rank);
}

/** Insignias de ganadores. Cada una exige un mínimo de datos para no premiar ruido. */
export function winnerBadges(stats: readonly AdStats[], av: Availability, rules = WINNER_RULES): Map<string, Badge[]> {
  const badges = new Map<string, Badge[]>();
  const give = (s: AdStats | undefined, b: Badge) => {
    if (!s) return;
    badges.set(s.ad.id, [...(badges.get(s.ad.id) ?? []), b]);
  };
  const pick = (pool: AdStats[], score: (s: AdStats) => number, lowerIsBetter: boolean) =>
    pool.slice().sort((a, b) => (lowerIsBetter ? score(a) - score(b) : score(b) - score(a)) || b.totals.spend - a.totals.spend)[0];

  if (av.hasAds) {
    give(
      pick(stats.filter((s) => s.totals.leads >= rules.minLeadsForCpl && s.totals.spend > 0), (s) => s.totals.spend / s.totals.leads, true),
      "cpl"
    );
    give(
      pick(stats.filter((s) => s.totals.impressions >= rules.minImpressionsForCtr), (s) => s.totals.clicks / s.totals.impressions, false),
      "ctr"
    );
  }
  if (av.hasQuality) {
    give(pick(stats.filter((s) => s.totals.mql >= rules.minMql), (s) => s.totals.mql, false), "mql");
  }
  return badges;
}
