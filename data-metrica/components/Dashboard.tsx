"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { syncNow } from "@/app/actions";
import { DEFAULT_TIMEZONE, bucketsFor, formatRange, todayIn } from "@/lib/dates.ts";
import {
  KPI,
  KPI_DEFS,
  galleryPicks,
  kpiValue,
  rankAds,
  seriesFor,
  sumRows,
  targetFor,
  winnerBadges,
  type AdStats,
  type Availability,
  type KpiKey,
} from "@/lib/metrics.ts";
import { buildHierarchy, filterRows, hasFilters, normalizeFilters, reachFor } from "@/lib/selection.ts";
import { WINNER_RULES } from "@/config/targets.ts";
import type { FactRow, MarketingPayload } from "@/lib/types.ts";
import { ControlsBar } from "./ControlsBar";
import { EvolutionChart, COLOR_A, COLOR_B, COLOR_PREV, type ChartSeries } from "./EvolutionChart";
import { makeFormat } from "./format";
import { MarketSplit } from "./MarketSplit";
import { Scorecard, type KpiSnapshot } from "./Scorecard";
import { TopCreatives } from "./TopCreatives";
import { BreakdownTable } from "./BreakdownTable";
import { AdRankingTable, KpiTable, MarketTable, SeriesTable } from "./DetailTables";
import { apiQuery, parseState, serializeState, type UiState } from "./state";
import { Card, Icon, Notice, Section, Spinner } from "./ui";

type Fetch = { status: "loading" | "ready" | "error"; data: MarketingPayload | null; error?: string };

const ERRORS: Record<string, string> = {
  "invalid-range": "El rango de fechas no es válido.",
  "invalid-compare-range": "El período de comparación no es válido.",
  "server-error": "El servidor no pudo armar los datos. Inténtalo de nuevo.",
  network: "No hay conexión con el servidor.",
};

const CHART_OPTIONS = KPI_DEFS.filter((d) => d.chartable);

function MetricSelect({ value, onChange, label, color, dashed }: { value: KpiKey; onChange: (k: KpiKey) => void; label: string; color: string; dashed?: boolean }) {
  return (
    <label className="inline-flex items-center gap-2 rounded-full border border-silver-200 bg-white py-1 pl-3 pr-1 text-[12px] text-ink-muted">
      <span className={`inline-block w-4 ${dashed ? "h-3 rounded-[3px]" : "h-0.5 rounded-full"}`} style={{ backgroundColor: color }} aria-hidden="true" />
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as KpiKey)}
        className="rounded-full bg-silver-100 px-2 py-1 text-[12px] font-semibold text-ink outline-none focus:ring-2 focus:ring-ink/15"
      >
        {CHART_OPTIONS.map((d) => (
          <option key={d.key} value={d.key}>
            {d.abbr} · {d.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Dashboard() {
  const params = useSearchParams();
  const today = useMemo(() => todayIn(DEFAULT_TIMEZONE), []);
  const [state, setState] = useState<UiState>(() => parseState(new URLSearchParams(params.toString()), today));
  const update = useCallback((patch: Partial<UiState>) => setState((s) => ({ ...s, ...patch })), []);
  const [fetchState, setFetchState] = useState<Fetch>({ status: "loading", data: null });
  const [nonce, setNonce] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [showSeriesTable, setShowSeriesTable] = useState(false);

  // La URL siempre refleja la vista (para compartirla con un enlace).
  useEffect(() => {
    const q = serializeState(state);
    if (q !== window.location.search) window.history.replaceState(null, "", `${window.location.pathname}${q}`);
  }, [state]);

  const query = apiQuery(state);
  useEffect(() => {
    let cancelled = false;
    setFetchState((prev) => ({ ...prev, status: "loading" }));
    fetch(`/api/marketing?${query}`, { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
          return;
        }
        const json = (await res.json()) as { ok: boolean; data?: MarketingPayload; error?: string };
        if (cancelled) return;
        if (json.ok && json.data) setFetchState({ status: "ready", data: json.data });
        else setFetchState((prev) => ({ status: "error", data: prev.data, error: json.error }));
      })
      .catch(() => !cancelled && setFetchState((prev) => ({ status: "error", data: prev.data, error: "network" })));
    return () => {
      cancelled = true;
    };
  }, [query, nonce]);

  async function onSync() {
    setSyncing(true);
    try {
      await syncNow();
    } finally {
      setNonce((n) => n + 1);
      setSyncing(false);
    }
  }

  const data = fetchState.data;
  const fmt = useMemo(() => makeFormat(data?.currency ?? "USD"), [data?.currency]);

  const view = useMemo(() => {
    if (!data) return null;
    const filters = normalizeFilters(state.filters, data.campaigns, data.ads);
    const av: Availability = { hasAds: data.hasAds, hasQuality: data.hasQuality };
    const rows = filterRows(data.current.rows, filters);
    const prevRows = data.compare ? filterRows(data.compare.rows, filters) : null;
    const totals = sumRows(rows);
    const prevTotals = prevRows ? sumRows(prevRows) : null;
    const reach = reachFor(data.current.reach, filters, data.campaigns);
    const prevReach = data.compare ? reachFor(data.compare.reach, filters, data.campaigns) : null;

    // Las metas de volumen (INV, Leads, MQL) son de la cuenta completa: con un filtro no aplican.
    // Las de umbral (CPL, CVR, CPQL) valen para cualquier segmento.
    const filtered = hasFilters(filters);
    const snaps = Object.fromEntries(
      KPI_DEFS.map((d) => {
        const target = targetFor(d.key, data.current.range);
        const snap: KpiSnapshot = {
          value: kpiValue(d.key, { ...totals, reach: reach.value }, av),
          prev: prevTotals ? kpiValue(d.key, { ...prevTotals, reach: prevReach?.value ?? null }, av) : null,
          target: target && target.kind === "sum" && filtered ? null : target,
          approx: d.key === "reach" && reach.approx,
        };
        const needsAds = ["inv", "reach", "ctr", "cpl", "cvr", "cpql", "cpca", "cpa"].includes(d.key);
        const needsQuality = ["mql", "mqlRate", "cpql", "cpca", "cpa"].includes(d.key);
        if (needsAds && !av.hasAds) snap.missing = needsQuality && !av.hasQuality ? "Requiere Meta y GHL" : "Requiere Meta Ads";
        else if (needsQuality && !av.hasQuality) snap.missing = "Requiere GoHighLevel";
        if (d.key === "leads") {
          snap.note = data.leadSource === "meta" ? "Fuente: píxel de Meta (GHL sin conectar)." : `Píxel de Meta: ${fmt.int(totals.metaLeads)} (referencia).`;
        }
        if (d.key === "cvr" && av.hasAds) snap.note = `${fmt.int(totals.lpv)} ${totals.lpv === 1 ? "visita" : "visitas"} a la landing.`;
        if (d.key === "cpca" && av.hasQuality) snap.note = `${fmt.int(totals.booked)} ${totals.booked === 1 ? "llamada agendada" : "llamadas agendadas"}.`;
        if (d.key === "cpa" && av.hasQuality) snap.note = `${fmt.int(totals.attended)} ${totals.attended === 1 ? "asistencia" : "asistencias"}.`;
        return [d.key, snap];
      })
    ) as Record<KpiKey, KpiSnapshot>;

    const marketData = (key: "miami" | "pr") => ({
      totals: sumRows(rows.filter((r) => r.market === key)),
      prev: prevRows ? sumRows(prevRows.filter((r) => r.market === key)) : null,
    });
    const perMarket = { miami: marketData("miami"), pr: marketData("pr") };
    const noMarketLeads = rows.filter((r) => r.market === "none").reduce((a, r) => a + r.leads, 0);

    const byAd = new Map<string, FactRow[]>();
    for (const r of rows) if (r.adId) byAd.set(r.adId, [...(byAd.get(r.adId) ?? []), r]);
    const stats: AdStats[] = data.ads
      .filter((a) => byAd.has(a.id))
      .map((ad) => ({ ad, totals: sumRows(byAd.get(ad.id)!), reach: data.current.reach.byAd[ad.id] ?? null }));
    const ranked = rankAds(stats);
    const badges = winnerBadges(stats, av);

    const nodes = buildHierarchy({
      rows,
      prevRows,
      reach: data.current.reach,
      prevReach: data.compare?.reach ?? null,
      campaigns: data.campaigns,
      ads: data.ads,
    });

    return { filtered, filters, av, rows, prevRows, totals, prevTotals, reach, prevReach, snaps, perMarket, noMarketLeads, ranked, badges, nodes };
  }, [data, state.filters, fmt]);

  const chart = useMemo(() => {
    if (!data || !view) return null;
    const buckets = bucketsFor(data.current.range, state.granularity);
    const prevBuckets = data.compare ? bucketsFor(data.compare.range, state.granularity) : null;
    const series = (key: KpiKey): ChartSeries => ({
      key,
      values: seriesFor(view.rows, data.current.range, state.granularity, key, view.av),
      prev: data.compare && view.prevRows ? seriesFor(view.prevRows, data.compare.range, state.granularity, key, view.av) : null,
    });
    return { buckets, prevBuckets, a: series(state.metricA), b: series(state.metricB) };
  }, [data, view, state.granularity, state.metricA, state.metricB]);

  const loading = fetchState.status === "loading";
  const compareOn = !!data?.compare;

  return (
    <div className="min-h-screen bg-silver-50">
      <ControlsBar state={state} update={update} data={data} today={today} loading={loading} syncing={syncing} onSync={onSync} />

      <main className="mx-auto max-w-7xl px-4 pb-16 pt-6 md:px-6 md:pt-8">
        {!data && fetchState.status !== "error" && (
          <div className="flex min-h-[50vh] items-center justify-center">
            <Spinner size={24} />
          </div>
        )}

        {!data && fetchState.status === "error" && (
          <ErrorCard message={ERRORS[fetchState.error ?? ""] ?? "No se pudieron cargar los datos."} onRetry={() => setNonce((n) => n + 1)} />
        )}

        {data && data.mode === "error" && (
          <ErrorCard message={data.error ?? "Las APIs configuradas no respondieron."} onRetry={onSync} retrying={syncing} />
        )}

        {data && view && chart && data.mode !== "error" && (
          <div className={`transition-opacity duration-200 ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
            <Notices data={data} fetchError={fetchState.status === "error" ? (ERRORS[fetchState.error ?? ""] ?? "No se pudo actualizar.") : null} />

            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[13px] text-ink-muted">
                <span className="font-semibold text-ink">{formatRange(data.current.range)}</span>
                {data.compare && <> vs. {formatRange(data.compare.range)}</>}
                {hasFilters(view.filters) && <span className="text-ink-faint"> · con filtros</span>}
              </p>
              {loading && (
                <span className="inline-flex items-center gap-2 text-[12px] text-ink-faint">
                  <Spinner size={12} /> Consultando…
                </span>
              )}
            </div>

            {state.view === "exec" ? (
              <>
                <Section
                  number={1}
                  title="Scorecard ejecutivo"
                  lead={
                    view.filtered
                      ? "Resultados del segmento filtrado. Las metas de volumen (INV, Leads, MQL) son de la cuenta completa y se ocultan con filtros."
                      : "Resultados del período contra el período anterior y la meta de Q1."
                  }
                >
                  <Scorecard snaps={view.snaps} fmt={fmt} compareOn={compareOn} />
                </Section>

                <Section
                  number={2}
                  title="Evolución temporal"
                  lead="Elige qué dos métricas cruzar. La línea punteada es el período de comparación."
                  action={
                    <button
                      type="button"
                      onClick={() => setShowSeriesTable((v) => !v)}
                      aria-pressed={showSeriesTable}
                      className="inline-flex items-center gap-1.5 rounded-full border border-silver-200 bg-white px-3 py-1.5 text-[12px] font-medium text-ink hover:border-silver-400"
                    >
                      <Icon name="table" size={13} />
                      {showSeriesTable ? "Ver gráfico" : "Ver como tabla"}
                    </button>
                  }
                >
                  <Card>
                    <ChartControls state={state} update={update} compareOn={compareOn} />
                    {showSeriesTable ? (
                      <SeriesTable buckets={chart.buckets} prevBuckets={chart.prevBuckets} a={chart.a} b={chart.b} fmt={fmt} />
                    ) : (
                      <EvolutionChart buckets={chart.buckets} prevBuckets={chart.prevBuckets} a={chart.a} b={chart.b} fmt={fmt} />
                    )}
                  </Card>
                </Section>

                <Section number={3} title="Miami vs. Puerto Rico" lead="Reparto de la inversión y los resultados entre los dos mercados.">
                  <MarketSplit data={view.perMarket} marketFilter={view.filters.market} fmt={fmt} av={view.av} compareOn={compareOn} noMarketLeads={view.noMarketLeads} />
                </Section>

                <Section
                  number={4}
                  title="Piezas publicitarias ganadoras"
                  lead={`Los mejores anuncios del período (por leads y CPL). Insignias con mínimo de datos: ${WINNER_RULES.minLeadsForCpl} leads para CPL y ${fmt.int(WINNER_RULES.minImpressionsForCtr)} impresiones para CTR.`}
                >
                  <TopCreatives items={galleryPicks(view.ranked, view.badges, WINNER_RULES.maxCards)} badges={view.badges} fmt={fmt} av={view.av} />
                </Section>

                <Section number={5} title="Desglose por campaña y anuncio" lead="Mercado › Campaña › Anuncio. Toca un encabezado para ordenar.">
                  <BreakdownTable
                    nodes={view.nodes}
                    total={{ totals: view.totals, prev: view.prevTotals, reach: view.reach.value, prevReach: view.prevReach?.value ?? null }}
                    fmt={fmt}
                    av={view.av}
                    compareOn={compareOn}
                    range={data.current.range}
                    compareRange={data.compare?.range ?? null}
                  />
                </Section>
              </>
            ) : (
              <>
                <Section number={1} title="KPIs contra meta" lead="Valor actual, período anterior, variación y meta de Q1 de cada métrica.">
                  <KpiTable snaps={view.snaps} fmt={fmt} compareOn={compareOn} />
                </Section>
                <Section number={2} title="Evolución en tabla" lead="Los mismos datos del gráfico, período por período.">
                  <Card>
                    <ChartControls state={state} update={update} compareOn={compareOn} />
                    <SeriesTable buckets={chart.buckets} prevBuckets={chart.prevBuckets} a={chart.a} b={chart.b} fmt={fmt} />
                  </Card>
                </Section>
                <Section number={3} title="Comparativa por mercado">
                  <MarketTable data={view.perMarket} fmt={fmt} av={view.av} compareOn={compareOn} />
                </Section>
                <Section number={4} title="Ranking de anuncios" lead="Ordenados por leads y, a igualdad, por menor CPL.">
                  <AdRankingTable ranked={view.ranked} badges={view.badges} fmt={fmt} av={view.av} />
                </Section>
                <Section number={5} title="Desglose por campaña y anuncio" lead="Mercado › Campaña › Anuncio, con Δ % contra el período de comparación.">
                  <BreakdownTable
                    nodes={view.nodes}
                    total={{ totals: view.totals, prev: view.prevTotals, reach: view.reach.value, prevReach: view.prevReach?.value ?? null }}
                    fmt={fmt}
                    av={view.av}
                    compareOn={compareOn}
                    range={data.current.range}
                    compareRange={data.compare?.range ?? null}
                  />
                </Section>
              </>
            )}

            <footer className="mt-12 border-t border-silver-200 pt-5 text-[11.5px] leading-relaxed text-ink-faint">
              Fuentes: Meta Marketing API (inversión, alcance, impresiones, clics, visitas a la landing, miniaturas) y GoHighLevel API v2 (leads,
              MQL, llamadas y asistencias, cruzados por UTM). Leads por cohorte: contactos captados en el rango y su etapa actual. Zona horaria:{" "}
              {data.timezone} · Moneda: {data.currency}. Las métricas de ventas quedan fuera del alcance de este dashboard.
            </footer>
          </div>
        )}
      </main>
    </div>
  );
}

function ChartControls({ state, update, compareOn }: { state: UiState; update: (p: Partial<UiState>) => void; compareOn: boolean }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <MetricSelect label="Barras" value={state.metricA} onChange={(metricA) => update({ metricA })} color={COLOR_A} dashed />
      <MetricSelect label="Línea" value={state.metricB} onChange={(metricB) => update({ metricB })} color={COLOR_B} />
      {compareOn && (
        <span className="inline-flex items-center gap-1.5 px-2 text-[12px] text-ink-muted">
          <span className="inline-block w-4 border-t-[1.5px] border-dashed" style={{ borderColor: COLOR_PREV }} aria-hidden="true" />
          Período de comparación
        </span>
      )}
      <span className="ml-auto text-[11px] text-ink-faint">
        {state.granularity === "day" ? "Por día" : state.granularity === "week" ? "Por semana (bloques de 7 días)" : "Por mes"} · {KPI[state.metricA].abbr} y{" "}
        {KPI[state.metricB].abbr} tienen escalas separadas
      </span>
    </div>
  );
}

function Notices({ data, fetchError }: { data: MarketingPayload; fetchError: string | null }) {
  const items: React.ReactNode[] = [];
  if (fetchError) {
    items.push(
      <Notice key="fetch" tone="bad" icon="warn">
        <span className="font-semibold">No se pudo actualizar.</span> {fetchError} Se muestran los últimos datos cargados.
      </Notice>
    );
  }
  if (data.mode === "demo") {
    items.push(
      <Notice key="demo" tone="info" icon="info">
        <span className="font-semibold">Datos de ejemplo.</span> Meta y GoHighLevel aún no están conectados: configura las variables del archivo .env.example
        (ver README) y el dashboard pasará solo a datos reales.
      </Notice>
    );
  }
  for (const [i, w] of data.warnings.entries()) {
    items.push(
      <Notice key={`w${i}`} tone="warn" icon="warn">
        {w}
      </Notice>
    );
  }
  if (!items.length) return null;
  return <div className="mb-4 space-y-2">{items}</div>;
}

function ErrorCard({ message, onRetry, retrying }: { message: string; onRetry: () => void; retrying?: boolean }) {
  return (
    <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-silver-200 bg-white p-6 text-center">
      <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-bad-bg text-bad-text">
        <Icon name="warn" size={18} />
      </span>
      <p className="mt-3 text-[15px] font-semibold text-ink">No se pudieron cargar las métricas</p>
      <p className="mt-1 text-[13px] leading-snug text-ink-muted">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-60"
      >
        <span className={retrying ? "animate-spin" : ""}>
          <Icon name="refresh" size={14} />
        </span>
        Reintentar
      </button>
    </div>
  );
}
