"use client";

import { useMemo, useState } from "react";
import { BarList, SplitBar, TrendChart, type TrendSeries } from "./charts";
import { NUM, pct, plural } from "./format";
import {
  LANDINGS,
  LOW_DATA_VISITS,
  MAX_SUGGESTIONS,
  MIN_VISITS_FOR_ADVICE,
  buildForm,
  buildFunnel,
  buildSuggestions,
  landingMeta,
  sumRows,
  type MetricKey,
  type Totals,
} from "./insights";
import {
  Card,
  Empty,
  FormCard,
  FunnelCard,
  Icon,
  Notice,
  Section,
  Segmented,
  SuggestionCard,
  SummaryTile,
  WorkingCard,
} from "./parts";
import type { DashboardData, DayRow, LandingFilter, LandingKey } from "./types";

export const RANGES = [7, 30] as const;
export type Range = (typeof RANGES)[number];

const TREND_METRICS: { key: MetricKey; label: string }[] = [
  { key: "visitas", label: "Visitas" },
  { key: "formInicio", label: "Empezaron el formulario" },
  { key: "citas", label: "Citas" },
];

export function DashboardView({
  data: source,
  range,
  onRangeChange,
  sample = false,
  loading = false,
  onLogout,
}: {
  data: DashboardData;
  range: Range;
  onRangeChange: (r: Range) => void;
  /** Muestra la etiqueta "Datos de ejemplo". */
  sample?: boolean;
  loading?: boolean;
  onLogout?: () => void;
}) {
  const [landing, setLanding] = useState<LandingFilter>("todas");
  const [trendMetric, setTrendMetric] = useState<MetricKey>("visitas");
  const [showMore, setShowMore] = useState(false);

  const keys: LandingKey[] = landing === "todas" ? ["performance", "studio"] : [landing];
  const { dates, prevDates, days } = source;

  const { totals, prev, perLanding, daily } = useMemo(() => {
    const inWindow = (ds: string[], ks: LandingKey[]): DayRow[] => {
      const set = new Set(ds);
      return days.filter((r) => set.has(r.fecha) && ks.includes(r.landing));
    };
    const perLanding = Object.fromEntries(
      LANDINGS.map((l) => [l.key, sumRows(inWindow(dates, [l.key]))])
    ) as Record<LandingKey, Totals>;
    const daily = (metric: MetricKey, only?: LandingKey) =>
      dates.map((f) =>
        days.filter((r) => r.fecha === f && (only ? r.landing === only : keys.includes(r.landing))).reduce((a, r) => a + r[metric], 0)
      );
    return {
      totals: sumRows(inWindow(dates, keys)),
      prev: sumRows(inWindow(prevDates, keys)),
      perLanding,
      daily,
    };
  }, [source, keys.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const suggestions = useMemo(
    () => buildSuggestions({ keys, perLanding, leaks: source.dropoff, videos: source.videos }),
    [source, keys.join()] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const toImprove = suggestions.filter((s) => s.level !== "bien");
  const working = suggestions.filter((s) => s.level === "bien");

  const lowData = keys.filter((k) => perLanding[k].visitas < LOW_DATA_VISITS);
  const compareLabel = `los ${range} días anteriores`;

  const summary =
    totals.visitas === 0
      ? "Todavía no hay visitas en este período."
      : `En los últimos ${range} días entraron ${NUM.format(totals.visitas)} personas. ${
          totals.formInicio === 0
            ? "Nadie empezó el formulario"
            : `${NUM.format(totals.formInicio)} ${plural(totals.formInicio, "persona empezó", "personas empezaron")} el formulario`
        } y ${
          totals.citas === 0 ? "nadie agendó una cita" : `${NUM.format(totals.citas)} ${plural(totals.citas, "agendó", "agendaron")} una cita`
        }.`;

  return (
    <div className="min-h-screen bg-silver-50">
      {/* ---------- Barra superior ---------- */}
      <div className="border-b border-silver-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-6">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold tracking-[-0.02em] text-ink md:text-xl">Cómo van las landings</h1>
              {sample && (
                <span className="rounded-full bg-[#fff4e5] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#a15c00]">
                  Datos de ejemplo
                </span>
              )}
              {loading && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-silver-300 border-t-ink" aria-label="Cargando" />
              )}
            </div>
            <p className="mt-0.5 text-[12px] text-ink-faint">
              FOCUS Hub · {dates.length} días · {shortRange(dates)}
            </p>
          </div>
          {onLogout && (
            <button onClick={onLogout} className="inline-flex items-center gap-1.5 rounded-full border border-silver-200 px-3 py-1.5 text-[12px] font-medium text-ink-muted hover:text-ink">
              Cerrar sesión
            </button>
          )}
        </div>
      </div>

      <div className={`mx-auto max-w-6xl px-4 py-6 transition-opacity md:px-6 md:py-8 ${loading ? "opacity-60" : ""}`}>
        {/* ---------- Filtros ---------- */}
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Landing"
            value={landing}
            onChange={setLanding}
            options={[
              { value: "todas", label: "Las dos" },
              ...LANDINGS.map((l) => ({ value: l.key as LandingFilter, label: l.label, dot: l.color })),
            ]}
          />
          <Segmented
            label="Rango de fechas"
            value={range}
            onChange={onRangeChange}
            options={RANGES.map((r) => ({ value: r, label: `${r} días` }))}
          />
        </div>

        {lowData.length > 0 && totals.visitas > 0 && (
          <div className="mt-4">
            <Notice tone="warn" icon="info">
              <span className="font-semibold">Todavía hay pocos datos.</span>{" "}
              {lowData.map((k) => `${landingMeta(k).label} (${perLanding[k].visitas} ${plural(perLanding[k].visitas, "visita", "visitas")})`).join(" y ")}{" "}
              {lowData.length === 1 ? "tiene" : "tienen"} menos de {LOW_DATA_VISITS} visitas. Con tan poca gente, una o dos personas cambian mucho los
              porcentajes: tómenlos como una pista, no como una conclusión.
            </Notice>
          </div>
        )}

        {/* ---------- Resumen ---------- */}
        <p className="mt-6 max-w-3xl text-[22px] font-semibold leading-snug tracking-[-0.02em] text-ink md:text-[26px]">{summary}</p>
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryTile label="Visitas" hint="Personas que entraron" value={totals.visitas} previous={prev.visitas} compareLabel={compareLabel} />
          <SummaryTile
            label="Empezaron el formulario"
            hint={totals.visitas > 0 ? `${pct(totals.formInicio, totals.visitas, 1)} de las visitas` : undefined}
            value={totals.formInicio}
            previous={prev.formInicio}
            compareLabel={compareLabel}
          />
          <SummaryTile
            label="Enviaron sus datos"
            hint={totals.formInicio > 0 ? `${pct(totals.formCompleto, totals.formInicio, 0)} de los que empiezan` : "Nadie lo ha empezado"}
            value={totals.formCompleto}
            previous={prev.formCompleto}
            compareLabel={compareLabel}
          />
          <SummaryTile
            label="Agendaron cita"
            hint={totals.formCompleto > 0 ? `${pct(totals.citas, totals.formCompleto, 0)} de los que envían` : "Nadie ha enviado sus datos"}
            value={totals.citas}
            previous={prev.citas}
            compareLabel={compareLabel}
          />
        </div>

        {/* ---------- 1. El camino ---------- */}
        <Section number={1} title="El camino de la gente" lead="Cuántas personas llegan a cada paso, y dónde se pierden.">
          <div className={`grid items-start gap-4 ${keys.length > 1 ? "lg:grid-cols-2" : ""}`}>
            {keys.map((k) => (
              <FunnelCard key={k} landing={k} rows={buildFunnel(perLanding[k])} />
            ))}
          </div>
        </Section>

        {/* ---------- 2. El formulario ---------- */}
        <Section number={2} title="El formulario" lead="Cuántos lo empiezan, cuántos lo terminan y en qué campo se van.">
          <div className={`grid items-start gap-4 ${keys.length > 1 ? "lg:grid-cols-2" : ""}`}>
            {keys.map((k) => (
              <FormCard key={k} landing={k} form={buildForm(k, perLanding[k], source.dropoff)} />
            ))}
          </div>
        </Section>

        {/* ---------- 3. Sugerencias ---------- */}
        <Section number={3} title="Qué hacemos ahora" lead="Ideas para probar según los números de arriba. No son órdenes: son pistas.">
          {suggestions.length ? (
            <>
              {toImprove.length > 0 && (
                <div className="grid gap-4 md:grid-cols-2">
                  {toImprove.map((s, i) => (
                    <SuggestionCard key={`${s.landing}-${s.id}`} s={s} showLanding={keys.length > 1} first={i === 0} />
                  ))}
                </div>
              )}
              {working.length > 0 && (
                <>
                  <p className="mb-3 mt-8 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">Lo que ya funciona</p>
                  <div className="grid gap-3 md:grid-cols-2">
                    {working.map((s) => (
                      <WorkingCard key={`${s.landing}-${s.id}`} s={s} showLanding={keys.length > 1} />
                    ))}
                  </div>
                </>
              )}
            </>
          ) : (
            <Empty>
              Todavía no hay suficiente información para sugerir cambios. Cuando una landing llegue a {MIN_VISITS_FOR_ADVICE} visitas, las
              sugerencias aparecerán aquí.
            </Empty>
          )}
          <p className="mt-4 text-[12px] text-ink-faint">
            Se ordenan de la más importante a la menos importante (máximo {MAX_SUGGESTIONS}) y solo se calculan para landings con al menos{" "}
            {MIN_VISITS_FOR_ADVICE} visitas.
          </p>
        </Section>

        {/* ---------- Más detalle ---------- */}
        <div className="mt-12 border-t border-silver-200 pt-6">
          <button
            onClick={() => setShowMore((v) => !v)}
            aria-expanded={showMore}
            className="inline-flex items-center gap-2 rounded-full border border-silver-300 bg-white px-4 py-2 text-[13px] font-medium text-ink hover:border-ink-faint"
          >
            <span className={`transition-transform ${showMore ? "rotate-90" : ""}`}>
              <Icon name="right" size={14} />
            </span>
            {showMore ? "Ocultar el detalle" : "Ver más detalle"}
          </button>
          {!showMore && (
            <p className="mt-2 text-[12px] text-ink-faint">Tendencia por día, botones, de dónde vienen, videos y últimos contactos.</p>
          )}
          {showMore && <Detail keys={keys} source={source} totals={totals} daily={daily} trendMetric={trendMetric} onTrendMetric={setTrendMetric} />}
        </div>

        {sample && (
          <p className="mt-8 text-center text-[11px] text-ink-faint">Vista previa con datos de ejemplo. Los números reales están en /dashboard.</p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Detalle (plegado por defecto)                                       */
/* ------------------------------------------------------------------ */

function Detail({
  keys,
  source,
  totals,
  daily,
  trendMetric,
  onTrendMetric,
}: {
  keys: LandingKey[];
  source: DashboardData;
  totals: Totals;
  daily: (metric: MetricKey, only?: LandingKey) => number[];
  trendMetric: MetricKey;
  onTrendMetric: (m: MetricKey) => void;
}) {
  const multi = keys.length > 1;

  const trendSeries: TrendSeries[] = multi
    ? LANDINGS.map((l) => ({ key: l.key, label: l.label, color: l.color, values: daily(trendMetric, l.key) }))
    : [{ key: keys[0], label: landingMeta(keys[0]).label, color: landingMeta(keys[0]).color, values: daily(trendMetric) }];

  const ctaItems = source.ctas
    .filter((c) => keys.includes(c.landing))
    .map((c) => ({
      label: c.label,
      sub: multi ? `${landingMeta(c.landing).label} · ${c.ubicacion}` : c.ubicacion,
      value: c.clicks,
      color: multi ? landingMeta(c.landing).color : undefined,
    }))
    .sort((a, b) => b.value - a.value);
  const totalCtaClicks = ctaItems.reduce((a, c) => a + c.value, 0);

  const fuentes = (() => {
    const byFuente = new Map<string, number>();
    source.fuentes
      .filter((f) => keys.includes(f.landing))
      .forEach((f) => byFuente.set(f.fuente, (byFuente.get(f.fuente) ?? 0) + f.visitas));
    return [...byFuente].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  })();

  const videos = source.videos.filter((v) => keys.includes(v.landing)).sort((a, b) => b.plays - a.plays);
  const showStudio = keys.includes("studio");
  const servicios = source.servicios.map((s) => ({ label: s.servicio, value: s.count }));
  const leads = source.leads.filter((l) => keys.includes(l.landing)).slice(0, 8);

  return (
    <div className="mt-5 space-y-4">
      <Card
        title="Cómo cambia día a día"
        subtitle="Pasa el cursor sobre la gráfica para ver cada día"
        action={
          <Segmented
            label="Qué contar"
            value={trendMetric}
            onChange={onTrendMetric}
            options={TREND_METRICS.map((m) => ({ value: m.key, label: m.label }))}
          />
        }
      >
        {multi && (
          <div className="-mt-2 mb-3 flex gap-4">
            {trendSeries.map((s) => (
              <div key={s.key} className="flex items-center gap-1.5 text-[12px] text-ink-muted">
                <span className="h-0.5 w-4 rounded-full" style={{ backgroundColor: s.color }} />
                {s.label}
              </div>
            ))}
          </div>
        )}
        <TrendChart dates={source.dates} series={trendSeries} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Botones que más se pulsan" subtitle={`${NUM.format(totalCtaClicks)} clics en total`}>
          {ctaItems.length ? (
            <BarList items={ctaItems} color="#2a78d6" total={totalCtaClicks} />
          ) : (
            <Empty>Todavía no hay clics en los botones en este período.</Empty>
          )}
        </Card>
        <Card title="De dónde vienen" subtitle="Desde qué equipo y de qué sitio">
          <SplitBar
            parts={[
              { label: "Celular", value: totals.movil, color: "#2a78d6" },
              { label: "Computadora", value: totals.visitas - totals.movil, color: "#1baf7a" },
            ]}
          />
          <div className="mt-6">
            {fuentes.length ? (
              <BarList items={fuentes} color="#2a78d6" total={totals.visitas} />
            ) : (
              <Empty>Todavía no hay visitas en este período.</Empty>
            )}
          </div>
        </Card>
      </div>

      <div className={`grid gap-4 ${showStudio ? "lg:grid-cols-2" : ""}`}>
        <Card title="Videos" subtitle="Cuántos le dan play y hasta dónde lo ven">
          {videos.length === 0 ? (
            <Empty>Todavía no hay reproducciones en este período.</Empty>
          ) : (
            <div className="space-y-5">
              {videos.map((v) => (
                <div key={`${v.landing}-${v.titulo}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-[13px] font-medium text-ink">
                      {multi && <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: landingMeta(v.landing).color }} />}
                      {v.titulo}
                    </p>
                    <p className="shrink-0 text-[12px] text-ink-muted">
                      <span className="font-semibold text-ink">{NUM.format(v.plays)}</span> {plural(v.plays, "reproducción", "reproducciones")}
                    </p>
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    {v.retencion.map((r, i) => (
                      <div key={i}>
                        <div className="flex h-10 items-end overflow-hidden rounded-md bg-silver-100">
                          <div className="w-full rounded-md transition-[height] duration-700" style={{ height: `${r * 100}%`, backgroundColor: landingMeta(v.landing).color }} />
                        </div>
                        <p className="mt-1 text-center text-[10px] text-ink-faint">
                          llegan al {25 * (i + 1)}% · <span className="font-semibold text-ink-soft">{Math.round(r * 100)}%</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {showStudio && (
          <Card title="Servicios que más piden" subtitle="Studio · cada persona puede elegir varios">
            {servicios.length ? (
              <BarList items={servicios} color={landingMeta("studio").color} valueSuffix="personas" />
            ) : (
              <Empty>Todavía no hay contactos de Studio en este período.</Empty>
            )}
          </Card>
        )}
      </div>

      <Card title="Últimos contactos" subtitle="Personas que enviaron sus datos">
        <div className="-mx-4 overflow-x-auto sm:-mx-5 md:-mx-6">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-silver-200 text-[11px] uppercase tracking-wide text-ink-faint">
                <th className="px-4 py-2 font-semibold sm:px-5 md:px-6">Fecha</th>
                <th className="py-2 pr-4 font-semibold">Nombre</th>
                <th className="py-2 pr-4 font-semibold">Dealership</th>
                <th className="py-2 pr-4 font-semibold">Landing</th>
                <th className="py-2 pr-5 font-semibold md:pr-6">Cita</th>
              </tr>
            </thead>
            <tbody>
              {leads.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-ink-muted sm:px-5 md:px-6">Todavía no hay contactos.</td>
                </tr>
              )}
              {leads.map((l) => (
                <tr key={l.fecha + l.nombre} className="border-b border-silver-100 last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-ink-muted sm:px-5 md:px-6">{l.fecha}</td>
                  <td className="py-3 pr-4 font-medium text-ink">{l.nombre}</td>
                  <td className="py-3 pr-4 text-ink-soft">{l.dealership}</td>
                  <td className="py-3 pr-4">
                    <span className="inline-flex items-center gap-1.5 text-ink-soft">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: landingMeta(l.landing).color }} />
                      {landingMeta(l.landing).label}
                    </span>
                  </td>
                  <td className="py-3 pr-5 md:pr-6">
                    {l.estado === "Cita agendada" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#e7f6ef] px-2 py-0.5 text-[11px] font-semibold text-[#0a6e49]">
                        <Icon name="check" size={10} stroke={3} />
                        {l.cita}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#fff4e5] px-2 py-0.5 text-[11px] font-semibold text-[#a15c00]">
                        <Icon name="warn" size={10} stroke={3} />
                        No agendó
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function shortRange(dates: string[]) {
  if (!dates.length) return "";
  const f = (iso: string) => new Intl.DateTimeFormat("es", { day: "numeric", month: "short" }).format(new Date(`${iso}T00:00:00`));
  return `${f(dates[0])} – ${f(dates[dates.length - 1])}`;
}
