"use client";

import { MARKETS, marketMeta } from "@/config/markets.ts";
import {
  BADGE_LABELS,
  KPI,
  KPI_DEFS,
  deltaPct,
  deltaTone,
  kpiValue,
  targetStatus,
  type AdStats,
  type Availability,
  type Badge,
  type KpiKey,
  type Totals,
} from "@/lib/metrics.ts";
import type { Bucket } from "@/lib/dates.ts";
import type { Format } from "./format";
import type { KpiSnapshot } from "./Scorecard";
import type { ChartSeries } from "./EvolutionChart";
import { Delta, Icon, MarketDot } from "./ui";
import { Thumb } from "./TopCreatives";

const TH = "px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-faint";
const TD = "px-3 py-2.5 text-[13px] tabular-nums text-ink";

function TableShell({ children, minWidth = 640 }: { children: React.ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-silver-200 bg-white">
      <table className="w-full border-collapse" style={{ minWidth }}>
        {children}
      </table>
    </div>
  );
}

/** Todos los KPI: actual | anterior | Δ | meta | estado. */
export function KpiTable({ snaps, fmt, compareOn }: { snaps: Record<KpiKey, KpiSnapshot>; fmt: Format; compareOn: boolean }) {
  return (
    <TableShell minWidth={760}>
      <thead>
        <tr className="border-b border-silver-200 text-left">
          <th className={TH}>Métrica</th>
          <th className={`${TH} text-right`}>Actual</th>
          {compareOn && <th className={`${TH} text-right`}>Anterior</th>}
          {compareOn && <th className={`${TH} text-right`}>Δ</th>}
          <th className={`${TH} text-right`}>Meta</th>
          <th className={TH}>Estado</th>
        </tr>
      </thead>
      <tbody>
        {KPI_DEFS.map((def) => {
          const s = snaps[def.key];
          const d = compareOn ? deltaPct(s.value, s.prev) : null;
          const st = targetStatus(def.key, s.value, s.target);
          const symbol = s.target?.kind === "max" ? "< " : s.target?.kind === "min" ? "≥ " : "";
          return (
            <tr key={def.key} className="border-b border-silver-100 last:border-0">
              <th scope="row" className="px-3 py-2.5 text-left font-normal">
                <span className="text-[13px] font-semibold text-ink">{def.abbr}</span>
                <span className="ml-1.5 text-[12px] text-ink-muted">{def.label}</span>
                <span className="mt-0.5 block text-[11px] text-ink-faint">{def.formula}</span>
              </th>
              <td className={`${TD} text-right font-semibold`}>
                {s.approx && s.value !== null ? "≈" : ""}
                {fmt.kpi(def.key, s.value)}
              </td>
              {compareOn && <td className={`${TD} text-right text-ink-muted`}>{fmt.kpi(def.key, s.prev)}</td>}
              {compareOn && (
                <td className={`${TD} text-right`}>
                  <Delta delta={d} tone={deltaTone(def.key, d)} />
                </td>
              )}
              <td className={`${TD} text-right text-ink-muted`}>
                {s.target ? (
                  <>
                    {symbol}
                    {fmt.kpi(def.key, s.target.value)}
                    <span className="block text-[11px] text-ink-faint">{s.target.label}</span>
                  </>
                ) : (
                  "—"
                )}
              </td>
              <td className={TD}>
                {st.met === null ? (
                  st.ratio !== null && s.target?.kind === "sum" ? (
                    <span className="text-[12px] text-ink-muted">{Math.round(st.ratio * 100)}% del ritmo</span>
                  ) : (
                    <span className="text-ink-faint">—</span>
                  )
                ) : (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      st.met ? "bg-good-bg text-good-text" : "bg-bad-bg text-bad-text"
                    }`}
                  >
                    <Icon name={st.met ? "check" : "warn"} size={11} stroke={2.6} />
                    {st.met ? "Cumple" : "No cumple"}
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </TableShell>
  );
}

const MARKET_COLS: KpiKey[] = ["inv", "leads", "cpl", "cvr", "mql", "mqlRate", "cpql"];

export function MarketTable({
  data,
  fmt,
  av,
  compareOn,
}: {
  data: Record<"miami" | "pr", { totals: Totals; prev: Totals | null }>;
  fmt: Format;
  av: Availability;
  compareOn: boolean;
}) {
  return (
    <TableShell minWidth={820}>
      <thead>
        <tr className="border-b border-silver-200">
          <th className={`${TH} text-left`}>Mercado</th>
          {MARKET_COLS.map((k) => (
            <th key={k} className={`${TH} text-right`} title={KPI[k].label}>
              {KPI[k].abbr}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {MARKETS.map((m) => (
          <tr key={m.key} className="border-b border-silver-100 last:border-0">
            <th scope="row" className="px-3 py-2.5 text-left">
              <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-ink">
                <MarketDot market={m.key} size={9} />
                {m.label}
              </span>
            </th>
            {MARKET_COLS.map((k) => {
              const v = kpiValue(k, data[m.key].totals, av);
              const p = data[m.key].prev ? kpiValue(k, data[m.key].prev!, av) : null;
              const d = compareOn ? deltaPct(v, p) : null;
              return (
                <td key={k} className={`${TD} text-right`}>
                  <span className="block font-semibold">{fmt.kpi(k, v)}</span>
                  {compareOn && (
                    <span className="mt-0.5 block">
                      <Delta delta={d} tone={deltaTone(k, d)} size="sm" />
                    </span>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </TableShell>
  );
}

/** Vista en tabla del gráfico de evolución (mismos datos, sin depender del hover). */
export function SeriesTable({
  buckets,
  prevBuckets,
  a,
  b,
  fmt,
}: {
  buckets: Bucket[];
  prevBuckets: Bucket[] | null;
  a: ChartSeries;
  b: ChartSeries;
  fmt: Format;
}) {
  const compareOn = !!a.prev;
  const cell = (s: ChartSeries, i: number) => {
    const cur = s.values[i] ?? null;
    const prev = s.prev ? (s.prev[i] ?? null) : null;
    const d = compareOn ? deltaPct(cur, prev) : null;
    return (
      <>
        <td className={`${TD} text-right font-semibold`}>{fmt.kpi(s.key, cur)}</td>
        {compareOn && <td className={`${TD} text-right text-ink-muted`}>{fmt.kpi(s.key, prev)}</td>}
        {compareOn && (
          <td className={`${TD} text-right`}>
            <Delta delta={d} tone={deltaTone(s.key, d)} size="sm" />
          </td>
        )}
      </>
    );
  };
  return (
    <div className="max-h-[420px] overflow-auto rounded-2xl border border-silver-200 bg-white">
      <table className="w-full min-w-[640px] border-collapse">
        <thead className="sticky top-0 bg-white">
          <tr className="border-b border-silver-200">
            <th className={`${TH} text-left`}>Período</th>
            <th className={`${TH} text-right`}>{KPI[a.key].abbr}</th>
            {compareOn && <th className={`${TH} text-right`}>Anterior</th>}
            {compareOn && <th className={`${TH} text-right`}>Δ</th>}
            <th className={`${TH} text-right`}>{KPI[b.key].abbr}</th>
            {compareOn && <th className={`${TH} text-right`}>Anterior</th>}
            {compareOn && <th className={`${TH} text-right`}>Δ</th>}
          </tr>
        </thead>
        <tbody>
          {buckets.map((bk, i) => (
            <tr key={bk.key} className="border-b border-silver-100 last:border-0">
              <th scope="row" className="px-3 py-2 text-left text-[12.5px] font-medium text-ink">
                {bk.longLabel}
                {compareOn && prevBuckets?.[i] && <span className="block text-[11px] font-normal text-ink-faint">vs. {prevBuckets[i].longLabel}</span>}
              </th>
              {cell(a, i)}
              {cell(b, i)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const AD_COLS: KpiKey[] = ["inv", "ctr", "leads", "cpl", "cvr", "mql", "mqlRate", "cpql"];

export function AdRankingTable({ ranked, badges, fmt, av }: { ranked: AdStats[]; badges: Map<string, Badge[]>; fmt: Format; av: Availability }) {
  return (
    <TableShell minWidth={980}>
      <thead>
        <tr className="border-b border-silver-200">
          <th className={`${TH} w-10 text-left`}>#</th>
          <th className={`${TH} text-left`}>Anuncio</th>
          {AD_COLS.map((k) => (
            <th key={k} className={`${TH} text-right`} title={KPI[k].label}>
              {KPI[k].abbr}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ranked.length === 0 && (
          <tr>
            <td colSpan={AD_COLS.length + 2} className="px-4 py-8 text-center text-[13px] text-ink-muted">
              No hay anuncios con datos en este período y filtro.
            </td>
          </tr>
        )}
        {ranked.map((s, i) => (
          <tr key={s.ad.id} className="border-b border-silver-100 last:border-0">
            <td className={`${TD} text-ink-faint`}>{i + 1}</td>
            <th scope="row" className="max-w-[340px] px-3 py-2 text-left font-normal">
              <div className="flex min-w-0 items-center gap-2.5">
                <Thumb src={s.ad.thumbnailUrl} name={s.ad.name} className="h-9 w-9 shrink-0 rounded-lg" />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-ink" title={s.ad.name}>
                    {s.ad.name}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-faint">
                    <MarketDot market={s.ad.market} size={7} />
                    {marketMeta(s.ad.market).label}
                    {(badges.get(s.ad.id) ?? []).map((b) => (
                      <span key={b} className="rounded-full bg-ink px-1.5 py-px text-[10px] font-semibold text-white">
                        {BADGE_LABELS[b]}
                      </span>
                    ))}
                  </p>
                </div>
              </div>
            </th>
            {AD_COLS.map((k) => (
              <td key={k} className={`${TD} text-right`}>
                {fmt.kpi(k, kpiValue(k, s.totals, av))}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </TableShell>
  );
}
