"use client";

// Miami vs. Puerto Rico: conclusiones escritas arriba y, debajo, cada métrica
// con una barra por mercado (misma escala dentro de cada métrica, base en cero).
// Cada barra lleva el nombre del mercado al lado: el color no va solo.

import { MARKETS } from "@/config/markets.ts";
import { KPI, kpiValue, type Availability, type KpiKey, type Totals } from "@/lib/metrics.ts";
import type { MarketKey } from "@/lib/types.ts";
import type { Format } from "./format";
import { Icon, MarketDot, Notice } from "./ui";

type MarketData = { totals: Totals; prev: Totals | null };
type Mk = "miami" | "pr";

const METRICS: KpiKey[] = ["inv", "leads", "cpl", "cvr", "mql", "mqlRate"];

const label = (m: Mk) => MARKETS.find((x) => x.key === m)!.label;
const color = (m: Mk) => MARKETS.find((x) => x.key === m)!.color;

/** ¿Qué mercado va mejor en esta métrica? (según la polaridad; la inversión no compite). */
function better(key: KpiKey, a: number | null, b: number | null): Mk | null {
  const pol = KPI[key].polarity;
  if (pol === "neutral" || a === null || b === null || a === b) return null;
  return (pol === "up" ? a > b : a < b) ? "miami" : "pr";
}

/** Resumen para la tarjeta cerrada. */
export function MarketSummary({ data, fmt, av }: { data: Record<Mk, MarketData>; fmt: Format; av: Availability }) {
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2">
      {(["miami", "pr"] as Mk[]).map((m) => {
        const t = data[m].totals;
        const cpl = kpiValue("cpl", t, av);
        return (
          <li key={m} className="inline-flex items-center gap-2 text-[13px] text-ink-muted">
            <MarketDot market={m} size={10} />
            <span className="font-semibold text-ink">{label(m)}</span>
            <span>
              <span className="font-semibold tabular-nums text-ink">{fmt.int(t.leads)}</span> {t.leads === 1 ? "lead" : "leads"}
              {cpl !== null && (
                <>
                  {" "}
                  a <span className="font-semibold tabular-nums text-ink">{fmt.money(cpl)}</span>
                </>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function verdicts(v: (m: Mk, k: KpiKey) => number | null, fmt: Format, av: Availability) {
  const out: string[] = [];
  const both = (k: KpiKey) => [v("miami", k), v("pr", k)] as const;
  if (av.hasAds) {
    const [a, b] = both("cpl");
    const w = better("cpl", a, b);
    if (w) {
      const o: Mk = w === "miami" ? "pr" : "miami";
      out.push(`${label(w)} consigue leads más baratos: ${fmt.money(v(w, "cpl"))} cada uno, contra ${fmt.money(v(o, "cpl"))} en ${label(o)}.`);
    }
  }
  {
    const [a, b] = both("leads");
    const w = better("leads", a, b);
    if (w) {
      const o: Mk = w === "miami" ? "pr" : "miami";
      out.push(`${label(w)} trae más leads: ${fmt.int(v(w, "leads"))} contra ${fmt.int(v(o, "leads"))}.`);
    }
  }
  if (av.hasQuality) {
    const [a, b] = both("mqlRate");
    const w = better("mqlRate", a, b);
    if (w) {
      const o: Mk = w === "miami" ? "pr" : "miami";
      out.push(`${label(w)} tiene leads de mejor calidad: ${Math.round(v(w, "mqlRate")!)} de cada 100 quedan calificados, contra ${Math.round(v(o, "mqlRate")!)} en ${label(o)}.`);
    }
  }
  return out;
}

export function MarketSplit({
  data,
  marketFilter,
  fmt,
  av,
  noMarketLeads,
}: {
  data: Record<Mk, MarketData>;
  marketFilter: MarketKey | "all";
  fmt: Format;
  av: Availability;
  noMarketLeads: number;
}) {
  const v = (m: Mk, key: KpiKey) => kpiValue(key, data[m].totals, av);
  const metrics = METRICS.filter((k) => (KPI[k].block === 2 ? av.hasQuality : true) && (["inv", "cpl", "cvr"].includes(k) ? av.hasAds : true));

  if (marketFilter !== "all") {
    return (
      <Notice tone="info" icon="info">
        Estás viendo solo {marketFilter === "none" ? "los leads sin mercado" : label(marketFilter)}. Quita el filtro de mercado para comparar Miami con Puerto Rico.
      </Notice>
    );
  }

  const notes = verdicts(v, fmt, av);
  return (
    <div className="space-y-6">
      {notes.length > 0 && (
        <ul className="space-y-2 rounded-xl bg-silver-50 px-4 py-3.5">
          {notes.map((n) => (
            <li key={n} className="flex items-start gap-2 text-[14px] leading-snug text-ink-soft">
              <span className="mt-0.5 text-ink">
                <Icon name="check" size={14} stroke={2.6} />
              </span>
              {n}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-x-5 gap-y-1.5">
        {MARKETS.map((m) => (
          <span key={m.key} className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-muted">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: m.color }} />
            {m.label}
          </span>
        ))}
      </div>

      <ul className="divide-y divide-silver-100">
        {metrics.map((k) => {
          const vals = { miami: v("miami", k), pr: v("pr", k) };
          const max = Math.max(vals.miami ?? 0, vals.pr ?? 0) || 1;
          const winner = better(k, vals.miami, vals.pr);
          const total = k === "inv" || k === "leads" || k === "mql" ? (vals.miami ?? 0) + (vals.pr ?? 0) : null;
          return (
            <li key={k} className="grid gap-x-6 gap-y-2.5 py-4 md:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
              <div>
                <p className="text-[14px] font-semibold text-ink">{KPI[k].label}</p>
                <p className="mt-0.5 text-[12px] leading-snug text-ink-muted">{KPI[k].help}</p>
              </div>
              <div className="space-y-2">
                {(["miami", "pr"] as Mk[]).map((m) => {
                  const val = vals[m];
                  return (
                    <div key={m} className="flex items-center gap-3">
                      <span className="w-[86px] shrink-0 text-[12px] font-medium text-ink-soft">{label(m)}</span>
                      <div className="h-4 min-w-0 flex-1 rounded-[4px] bg-silver-100" title={`${label(m)}: ${fmt.kpi(k, val)}`}>
                        {val !== null && val > 0 && (
                          <div className="h-full rounded-[4px] transition-[width] duration-700" style={{ width: `${Math.max(2, (val / max) * 100)}%`, backgroundColor: color(m) }} />
                        )}
                      </div>
                      <span className="w-[76px] shrink-0 text-right text-[14px] font-semibold tabular-nums text-ink">{fmt.kpi(k, val)}</span>
                      <span className="hidden w-[84px] shrink-0 whitespace-nowrap text-[11px] tabular-nums text-ink-faint sm:inline">
                        {total ? `${Math.round(((val ?? 0) / total) * 100)}% del total` : ""}
                      </span>
                      <span className="w-[62px] shrink-0">
                        {winner === m && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-good-bg px-1.5 py-0.5 text-[10.5px] font-semibold text-good-text">
                            <Icon name="check" size={10} stroke={3} />
                            Mejor
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>

      {noMarketLeads > 0 && (
        <p className="text-[12px] text-ink-faint">
          {noMarketLeads} {noMarketLeads === 1 ? "lead no tiene" : "leads no tienen"} mercado identificado y no entra en esta comparación.
        </p>
      )}
    </div>
  );
}
