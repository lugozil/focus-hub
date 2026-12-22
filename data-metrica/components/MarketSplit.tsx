"use client";

import { MARKETS } from "@/config/markets.ts";
import { KPI, deltaPct, deltaTone, kpiValue, type Availability, type KpiKey, type Totals } from "@/lib/metrics.ts";
import type { MarketKey } from "@/lib/types.ts";
import type { Format } from "./format";
import { Card, Delta, EYEBROW, Icon, MarketDot } from "./ui";

type MarketData = { totals: Totals; prev: Totals | null };

const METRICS: KpiKey[] = ["inv", "leads", "cpl", "mql", "mqlRate"];
const SHARES: { key: "spend" | "leads" | "mql"; kpi: KpiKey; label: string }[] = [
  { key: "spend", kpi: "inv", label: "Inversión" },
  { key: "leads", kpi: "leads", label: "Leads" },
  { key: "mql", kpi: "mql", label: "MQL" },
];

// Texto dentro de cada bloque: blanco sobre azul, casi negro sobre naranja (por luminancia).
const INSIDE_TEXT: Record<string, string> = { miami: "#ffffff", pr: "#191919" };

function ShareBar({ parts, label, format }: { parts: { market: MarketKey; value: number }[]; label: string; format: (v: number) => string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <p className="text-[13px] font-medium text-ink">{label}</p>
        <p className="text-[12px] tabular-nums text-ink-faint">{format(total)}</p>
      </div>
      {total <= 0 ? (
        <div className="flex h-7 items-center justify-center rounded-[4px] bg-silver-100 text-[11px] text-ink-faint">Sin datos</div>
      ) : (
        <div className="flex h-7 w-full gap-[2px]" role="img" aria-label={`${label}: ${parts.map((p) => `${MARKETS.find((m) => m.key === p.market)?.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}`}>
          {parts
            .filter((p) => p.value > 0)
            .map((p) => {
              const share = p.value / total;
              const m = MARKETS.find((x) => x.key === p.market)!;
              return (
                <div
                  key={p.market}
                  className="flex h-full items-center overflow-hidden rounded-[4px] px-2 text-[12px] font-semibold tabular-nums transition-[width] duration-700"
                  style={{ width: `${share * 100}%`, backgroundColor: m.color, color: INSIDE_TEXT[p.market] }}
                  title={`${m.label}: ${format(p.value)} (${Math.round(share * 100)}%)`}
                >
                  {share >= 0.12 ? `${Math.round(share * 100)}%` : ""}
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}

/** ¿Qué mercado va mejor en esta métrica? (según la polaridad; INV no compite). */
function better(key: KpiKey, a: number | null, b: number | null): "a" | "b" | null {
  const pol = KPI[key].polarity;
  if (pol === "neutral" || a === null || b === null || a === b) return null;
  return (pol === "up" ? a > b : a < b) ? "a" : "b";
}

export function MarketSplit({
  data,
  marketFilter,
  fmt,
  av,
  compareOn,
  noMarketLeads,
}: {
  data: Record<"miami" | "pr", MarketData>;
  marketFilter: MarketKey | "all";
  fmt: Format;
  av: Availability;
  compareOn: boolean;
  noMarketLeads: number;
}) {
  const values = (k: "miami" | "pr", key: KpiKey) => kpiValue(key, data[k].totals, av);
  return (
    <div className="space-y-4">
      <Card title="Distribución entre mercados" subtitle="Qué parte del total aporta cada mercado">
        <div className="grid gap-5 md:grid-cols-3">
          {SHARES.map((s) => (
            <ShareBar
              key={s.key}
              label={s.label}
              format={(v) => fmt.kpi(s.kpi, v)}
              parts={MARKETS.map((m) => ({ market: m.key, value: s.key === "mql" && !av.hasQuality ? 0 : data[m.key].totals[s.key] }))}
            />
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5">
          {MARKETS.map((m) => (
            <span key={m.key} className="inline-flex items-center gap-1.5 text-[12px] text-ink-muted">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: m.color }} />
              {m.label}
            </span>
          ))}
        </div>
        {noMarketLeads > 0 && (
          <p className="mt-3 text-[12px] text-ink-faint">
            {noMarketLeads} {noMarketLeads === 1 ? "lead no tiene" : "leads no tienen"} mercado identificado y no se reparte aquí.
          </p>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {MARKETS.map((m, idx) => {
          const hidden = marketFilter !== "all" && marketFilter !== m.key;
          const other = MARKETS[1 - idx].key;
          return (
            <Card key={m.key} className={hidden ? "opacity-60" : ""}>
              <div className="mb-4 flex items-center justify-between gap-3">
                <p className="inline-flex items-center gap-2 text-[16px] font-semibold text-ink">
                  <MarketDot market={m.key} size={10} />
                  {m.label}
                </p>
                {hidden && <span className={`${EYEBROW} text-ink-faint`}>Fuera del filtro</span>}
              </div>
              {hidden ? (
                <p className="text-[13px] text-ink-muted">El filtro de mercado muestra solo {MARKETS.find((x) => x.key === marketFilter)?.label}. Cambia a «Todos» para comparar.</p>
              ) : (
                <dl className="divide-y divide-silver-100">
                  {METRICS.map((key) => {
                    const v = values(m.key, key);
                    const prev = data[m.key].prev ? kpiValue(key, data[m.key].prev!, av) : null;
                    const d = compareOn ? deltaPct(v, prev) : null;
                    const wins = marketFilter === "all" && better(key, v, values(other, key)) === "a";
                    return (
                      <div key={key} className="flex items-center justify-between gap-3 py-2.5">
                        <dt className="min-w-0 text-[13px] text-ink-muted">
                          <span className="font-semibold text-ink-soft">{KPI[key].abbr}</span> · {KPI[key].label}
                        </dt>
                        <dd className="flex shrink-0 items-center gap-2.5">
                          {wins && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-good-bg px-1.5 py-0.5 text-[10px] font-semibold text-good-text" title="Mejor que el otro mercado">
                              <Icon name="check" size={10} stroke={3} />
                              Mejor
                            </span>
                          )}
                          <span className="text-[15px] font-semibold tabular-nums text-ink">{fmt.kpi(key, v)}</span>
                          {compareOn && (
                            <span className="w-16 text-right">
                              <Delta delta={d} tone={deltaTone(key, d)} size="sm" />
                            </span>
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
