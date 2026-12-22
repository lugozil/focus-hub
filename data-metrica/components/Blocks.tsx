"use client";

// Contenido de los bloques desplegables:
// Bloque 1 · Publicidad (de la inversión al lead) y Bloque 2 · Calidad (qué pasa con los leads).

import type { Bucket } from "@/lib/dates.ts";
import { KPI, KPI_DEFS, deltaPct, deltaTone, type Availability, type KpiKey, type Totals } from "@/lib/metrics.ts";
import type { Granularity } from "@/lib/types.ts";
import { EvolutionChart, COLOR_PREV, type ChartSeries } from "./EvolutionChart";
import type { Format } from "./format";
import { goalFor, GoalMeter, GoalPill, type Goal } from "./Goal";
import { BarList, Journey, type BarRow } from "./MiniCharts";
import type { KpiSnapshot } from "./snapshot";
import { Delta, Icon, InfoTip, Notice, Segmented } from "./ui";

type Snaps = Record<KpiKey, KpiSnapshot>;

const GRAN_TITLE: Record<Granularity, string> = { day: "Día a día", week: "Semana a semana", month: "Mes a mes" };

/** Fila resumen de la tarjeta cerrada: números clave con su veredicto. */
export function SummaryStats({ items }: { items: { label: string; value: string; goal?: Goal | null }[] }) {
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-3">
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <dt className="text-[12px] text-ink-muted">{it.label}</dt>
          <dd className="mt-0.5 flex items-center gap-2">
            <span className="text-[18px] font-semibold tabular-nums leading-none text-ink">{it.value}</span>
            {it.goal && it.goal.tone !== "neutral" && <GoalPill goal={it.goal} />}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Lista de métricas en filas: nombre y explicación, valor, cambio y meta. */
export function MetricList({ keys, snaps, fmt, compareOn, periodOpen }: { keys: KpiKey[]; snaps: Snaps; fmt: Format; compareOn: boolean; periodOpen: boolean }) {
  return (
    <ul className="divide-y divide-silver-100">
      {keys.map((k) => {
        const def = KPI[k];
        const snap = snaps[k];
        const goal = goalFor(k, snap, fmt, periodOpen);
        const delta = compareOn ? deltaPct(snap.value, snap.prev) : null;
        return (
          <li key={k} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 py-3.5 md:grid-cols-[minmax(0,1.5fr)_120px_minmax(0,0.9fr)_minmax(0,1.3fr)] md:items-center">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                {def.label}
                {def.abbr !== def.label && <span className="rounded-md bg-silver-100 px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-ink-muted">{def.abbr}</span>}
                <InfoTip label={`Cómo se calcula ${def.label}`}>
                  <span className="block font-semibold text-ink">Cómo se calcula</span>
                  <span className="mt-0.5 block">{def.formula}</span>
                  {snap.approx && <span className="mt-1 block text-ink-faint">≈ Suma del alcance de cada campaña: una persona que vio dos campañas cuenta dos veces.</span>}
                </InfoTip>
              </p>
              <p className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">{def.help}</p>
              {snap.note && <p className="mt-0.5 text-[11.5px] text-ink-faint">{snap.note}</p>}
            </div>
            <p className="text-right text-[20px] font-bold tabular-nums tracking-[-0.02em] text-ink md:text-left">
              {snap.approx && snap.value !== null && <span className="mr-0.5 text-ink-faint">≈</span>}
              {fmt.kpi(k, snap.value)}
            </p>
            <div className="text-[12px] text-ink-muted">
              {snap.missing ? (
                <span className="inline-flex items-center gap-1 text-warn-text">
                  <Icon name="warn" size={12} />
                  {snap.missing}
                </span>
              ) : compareOn ? (
                <span className="inline-flex flex-wrap items-center gap-x-1.5">
                  <Delta delta={delta} tone={deltaTone(k, delta)} />
                  <span className="text-ink-faint">vs. {fmt.kpi(k, snap.prev)}</span>
                </span>
              ) : (
                <span className="text-ink-faint">Sin comparación</span>
              )}
            </div>
            <div className="col-span-2 md:col-span-1">
              {goal ? (
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <GoalMeter goal={goal} value={snap.value} />
                    <p className="mt-1 text-[11px] text-ink-muted">{goal.kind === "sum" ? `${goal.detail} · ${k === "inv" ? goal.scope.replace("meta", "presupuesto") : goal.scope}` : goal.detail}</p>
                  </div>
                  {goal.tone !== "neutral" && <GoalPill goal={goal} />}
                </div>
              ) : (
                !snap.missing && <p className="text-[11px] text-ink-faint">Sin meta definida</p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Gráfico temporal de dos paneles con su selector de día / semana / mes. */
export function TrendCard({
  buckets,
  prevBuckets,
  a,
  b,
  fmt,
  granularity,
  onGranularity,
  lead,
}: {
  buckets: Bucket[];
  prevBuckets: Bucket[] | null;
  a: ChartSeries;
  b: ChartSeries;
  fmt: Format;
  granularity: Granularity;
  onGranularity: (g: Granularity) => void;
  lead: string;
}) {
  return (
    <div className="rounded-xl border border-silver-200 p-4 md:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{GRAN_TITLE[granularity]}</h3>
          <p className="mt-0.5 text-[12.5px] text-ink-muted">{lead}</p>
          {(a.prev || b.prev) && (
            <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] text-ink-faint">
              <span className="inline-block w-4 border-t-[1.5px] border-dashed" style={{ borderColor: COLOR_PREV }} aria-hidden="true" />
              Línea punteada: el período anterior, para comparar
            </p>
          )}
        </div>
        <Segmented
          label="Agrupar por"
          size="sm"
          value={granularity}
          onChange={onGranularity}
          options={[
            { value: "day" as const, label: "Día" },
            { value: "week" as const, label: "Semana" },
            { value: "month" as const, label: "Mes" },
          ]}
        />
      </div>
      <EvolutionChart buckets={buckets} prevBuckets={prevBuckets} a={a} b={b} fmt={fmt} />
    </div>
  );
}

const pctOf = (n: number, d: number) => (d > 0 ? (n / d) * 100 : null);

type BlockProps = {
  snaps: Snaps;
  totals: Totals;
  av: Availability;
  fmt: Format;
  compareOn: boolean;
  periodOpen: boolean;
  trend: React.ReactNode;
};

export function Block1({ snaps, totals, av, fmt, compareOn, periodOpen, trend }: BlockProps) {
  const reach = snaps.reach.value;
  const lpvRate = pctOf(totals.lpv, totals.clicks);
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-[15px] font-semibold text-ink">El recorrido del anuncio al lead</h3>
        <p className="mb-3 mt-0.5 text-[12.5px] text-ink-muted">Cuántas personas pasan de un paso al siguiente.</p>
        {av.hasAds ? (
          <Journey
            steps={[
              {
                key: "imp",
                label: "Veces que se vio un anuncio",
                value: fmt.int(totals.impressions),
                hint: reach !== null ? `${snaps.reach.approx ? "≈" : ""}${fmt.int(reach)} personas distintas` : undefined,
              },
              { key: "clk", label: "Clics en el anuncio", value: fmt.int(totals.clicks) },
              { key: "lpv", label: "Visitas a la landing", value: fmt.int(totals.lpv) },
              { key: "lead", label: "Leads", value: fmt.int(totals.leads), hint: snaps.cpl.value !== null ? `a ${fmt.money(snaps.cpl.value)} cada uno` : undefined },
            ]}
            rates={[
              { value: fmt.pct(snaps.ctr.value), text: "hizo clic" },
              { value: fmt.pct(lpvRate), text: "llegó a la landing" },
              { value: fmt.pct(snaps.cvr.value), text: "dejó sus datos" },
            ]}
          />
        ) : (
          <Notice tone="warn" icon="warn">
            Conecta Meta Ads para ver impresiones, clics y visitas a la landing.
          </Notice>
        )}
      </div>

      <div>
        <h3 className="text-[15px] font-semibold text-ink">Las métricas del bloque</h3>
        <MetricList keys={KPI_DEFS.filter((d) => d.block === 1).map((d) => d.key)} snaps={snaps} fmt={fmt} compareOn={compareOn} periodOpen={periodOpen} />
      </div>

      {trend}
    </div>
  );
}

export function Block2({ snaps, totals, av, fmt, compareOn, periodOpen, trend }: BlockProps) {
  if (!av.hasQuality) {
    return (
      <div className="space-y-4">
        <Notice tone="warn" icon="warn">
          Conecta GoHighLevel para ver qué pasa con los leads: calificados, llamadas agendadas y asistencias.
        </Notice>
        <MetricList keys={KPI_DEFS.filter((d) => d.block === 2).map((d) => d.key)} snaps={snaps} fmt={fmt} compareOn={compareOn} periodOpen={periodOpen} />
      </div>
    );
  }
  const leads = totals.leads;
  const outcome = (key: string, label: string, n: number, one: string, many: string): BarRow => {
    const p = pctOf(n, leads);
    return {
      key,
      label,
      value: p === null ? null : Math.min(100, p),
      display: p === null ? "—" : `${Math.round(p)} de cada 100`,
      aside: `(${fmt.int(n)} ${n === 1 ? one : many})`,
    };
  };
  const cost = (k: KpiKey, label: string): BarRow => {
    const goal = goalFor(k, snaps[k], fmt, periodOpen);
    return {
      key: k,
      label,
      value: snaps[k].value,
      display: fmt.money(snaps[k].value),
      target: goal ? { value: goal.targetValue, label: goal.detail, met: goal.tone === "good" ? true : goal.tone === "bad" ? false : null } : undefined,
    };
  };
  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-silver-200 p-4 md:p-5">
          <h3 className="text-[15px] font-semibold text-ink">¿Qué pasa con cada 100 leads?</h3>
          <p className="mb-4 mt-0.5 text-[12.5px] text-ink-muted">
            De los {fmt.int(leads)} leads del período, cuántos avanzan. La barra completa son 100 de cada 100.
          </p>
          {leads > 0 ? (
            <BarList
              max={100}
              rows={[
                outcome("mql", "Quedaron calificados", totals.mql, "lead", "leads"),
                outcome("booked", "Agendaron una llamada", totals.booked, "llamada", "llamadas"),
                outcome("attended", "Asistieron a la llamada", totals.attended, "asistencia", "asistencias"),
              ]}
            />
          ) : (
            <p className="text-[13px] text-ink-faint">Todavía no hay leads en este período.</p>
          )}
        </div>
        <div className="rounded-xl border border-silver-200 p-4 md:p-5">
          <h3 className="text-[15px] font-semibold text-ink">¿Cuánto cuesta cada paso?</h3>
          <p className="mb-4 mt-0.5 text-[12.5px] text-ink-muted">Inversión dividida entre cada resultado. La raya negra es la meta.</p>
          {av.hasAds ? (
            <BarList
              rows={[
                cost("cpl", "Cada lead"),
                cost("cpql", "Cada lead calificado"),
                cost("cpca", "Cada llamada agendada"),
                cost("cpa", "Cada asistencia"),
              ]}
            />
          ) : (
            <p className="text-[13px] text-ink-faint">Conecta Meta Ads para calcular los costos.</p>
          )}
        </div>
      </div>

      <div>
        <h3 className="text-[15px] font-semibold text-ink">Las métricas del bloque</h3>
        <MetricList keys={KPI_DEFS.filter((d) => d.block === 2).map((d) => d.key)} snaps={snaps} fmt={fmt} compareOn={compareOn} periodOpen={periodOpen} />
      </div>

      {trend}
    </div>
  );
}
