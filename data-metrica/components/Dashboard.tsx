"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { syncNow } from "@/app/actions";
import { DEFAULT_TIMEZONE, bucketsFor, formatRange, todayIn } from "@/lib/dates.ts";
import {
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
import type { FactRow, Granularity, MarketingPayload } from "@/lib/types.ts";
import { ControlsBar } from "./ControlsBar";
import { COLOR_A, COLOR_B, COLOR_PREV, type ChartSeries } from "./EvolutionChart";
import { makeFormat, type Format } from "./format";
import { MarketSplit, MarketSummary } from "./MarketSplit";
import type { KpiSnapshot } from "./snapshot";
import { Thumb, TopCreatives } from "./TopCreatives";
import { BreakdownTable } from "./BreakdownTable";
import { AdRankingTable, KpiTable, MarketTable, SeriesTable } from "./DetailTables";
import { apiQuery, parseState, serializeState, type UiState } from "./state";
import { Block1, Block2, SummaryStats, TrendCard } from "./Blocks";
import { Collapsible, useOpenSections } from "./Collapsible";
import { goalFor } from "./Goal";
import { Overview } from "./Overview";
import { Icon, Notice, Section, Segmented, Spinner, Card } from "./ui";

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
            {d.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function computeView(data: MarketingPayload, filterState: UiState["filters"], fmt: Format) {
  const filters = normalizeFilters(filterState, data.campaigns, data.ads);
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
}

type View = ReturnType<typeof computeView>;

function computeChart(data: MarketingPayload, view: View, granularity: Granularity, metricA: KpiKey, metricB: KpiKey) {
  const buckets = bucketsFor(data.current.range, granularity);
  const prevBuckets = data.compare ? bucketsFor(data.compare.range, granularity) : null;
  const series = (key: KpiKey): ChartSeries => ({
    key,
    values: seriesFor(view.rows, data.current.range, granularity, key, view.av),
    prev: data.compare && view.prevRows ? seriesFor(view.prevRows, data.compare.range, granularity, key, view.av) : null,
  });
  const trends = Object.fromEntries(
    KPI_DEFS.filter((d) => d.chartable).map((d) => [d.key, seriesFor(view.rows, data.current.range, granularity, d.key, view.av)])
  ) as Partial<Record<KpiKey, (number | null)[]>>;
  return { buckets, prevBuckets, series, trends, a: series(metricA), b: series(metricB) };
}

type Chart = ReturnType<typeof computeChart>;

export function Dashboard() {
  const params = useSearchParams();
  const today = useMemo(() => todayIn(DEFAULT_TIMEZONE), []);
  const [state, setState] = useState<UiState>(() => parseState(new URLSearchParams(params.toString()), today));
  const update = useCallback((patch: Partial<UiState>) => setState((s) => ({ ...s, ...patch })), []);
  const [fetchState, setFetchState] = useState<Fetch>({ status: "loading", data: null });
  const [nonce, setNonce] = useState(0);
  const [syncing, setSyncing] = useState(false);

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

  const view = useMemo(() => (data ? computeView(data, state.filters, fmt) : null), [data, state.filters, fmt]);

  const chart = useMemo(
    () => (data && view ? computeChart(data, view, state.granularity, state.metricA, state.metricB) : null),
    [data, view, state.granularity, state.metricA, state.metricB]
  );

  const sections = useOpenSections();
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
              <ExecView
                data={data}
                view={view}
                chart={chart}
                fmt={fmt}
                compareOn={compareOn}
                periodOpen={today < data.current.range.until}
                granularity={state.granularity}
                onGranularity={(granularity) => update({ granularity })}
                sections={sections}
              />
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
      <Segmented
        label="Agrupar por"
        size="sm"
        value={state.granularity}
        onChange={(granularity: Granularity) => update({ granularity })}
        options={[
          { value: "day" as const, label: "Día" },
          { value: "week" as const, label: "Semana" },
          { value: "month" as const, label: "Mes" },
        ]}
      />
      {compareOn && (
        <span className="inline-flex items-center gap-1.5 px-2 text-[12px] text-ink-muted">
          <span className="inline-block w-4 border-t-[1.5px] border-dashed" style={{ borderColor: COLOR_PREV }} aria-hidden="true" />
          Período de comparación
        </span>
      )}
      <span className="ml-auto text-[11px] text-ink-faint">
        {state.granularity === "week" ? "Semanas = bloques de 7 días" : state.granularity === "day" ? "Por día" : "Por mes"}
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
        <span className="font-semibold">Estos son datos de ejemplo.</span> Meta Ads y GoHighLevel todavía no están conectados. Al conectarlos, el dashboard
        mostrará solo los datos reales.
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

/** Vista «Resumen visual»: resumen arriba y, debajo, tarjetas desplegables por tema. */
function ExecView({
  data,
  view,
  chart,
  fmt,
  compareOn,
  periodOpen,
  granularity,
  onGranularity,
  sections,
}: {
  data: MarketingPayload;
  view: View;
  chart: Chart;
  fmt: Format;
  compareOn: boolean;
  periodOpen: boolean;
  granularity: Granularity;
  onGranularity: (g: Granularity) => void;
  sections: ReturnType<typeof useOpenSections>;
}) {
  const { snaps, totals, av } = view;
  const goal = (k: KpiKey) => goalFor(k, snaps[k], fmt, periodOpen);
  const gallery = galleryPicks(view.ranked, view.badges, WINNER_RULES.maxCards);
  const campaignCount = new Set(view.rows.map((r) => r.campaignId).filter(Boolean)).size;
  const allOpen = Object.values(sections.open).every(Boolean);
  const rules = data.qualityRules;
  const blockProps = { snaps, totals, av, fmt, compareOn, periodOpen, rules };

  return (
    <>
      <Overview
        snaps={snaps}
        av={av}
        fmt={fmt}
        compareOn={compareOn}
        filtered={view.filtered}
        periodOpen={periodOpen}
        trends={chart.trends}
        labels={chart.buckets.map((b) => b.longLabel)}
        granularity={granularity}
        rules={rules}
        goalsOpen={sections.open.goals}
        onToggleGoals={() => sections.toggle("goals")}
      />

      <div className="mt-8 flex items-center justify-between gap-3">
        <p className="text-[13px] text-ink-muted">Toca cada tarjeta para abrir o cerrar el detalle.</p>
        <button
          type="button"
          onClick={() => sections.setAll(!allOpen)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-silver-200 bg-white px-3 py-1.5 text-[12px] font-medium text-ink hover:border-silver-400"
        >
          <Icon name={allOpen ? "minus" : "plus"} size={12} />
          {allOpen ? "Cerrar todo" : "Abrir todo"}
        </button>
      </div>

      <Collapsible
        eyebrow="Bloque 1 · Publicidad"
        title="De la inversión al lead"
        question="¿Cuánto invertimos, cuánta gente vio los anuncios y cuántos leads llegaron?"
        open={sections.open.block1}
        onToggle={() => sections.toggle("block1")}
        summary={
          <SummaryStats
            items={[
              { label: "Inversión", value: fmt.money(snaps.inv.value) },
              { label: "Leads", value: fmt.int(snaps.leads.value), goal: goal("leads") },
              { label: "Costo por lead", value: fmt.money(snaps.cpl.value), goal: goal("cpl") },
              { label: "Conversión de la landing", value: fmt.pct(snaps.cvr.value), goal: goal("cvr") },
            ]}
          />
        }
      >
        <Block1
          {...blockProps}
          trend={
            <TrendCard
              buckets={chart.buckets}
              prevBuckets={chart.prevBuckets}
              a={chart.series("inv")}
              b={chart.series("leads")}
              fmt={fmt}
              granularity={granularity}
              onGranularity={onGranularity}
              lead="Arriba, lo invertido; abajo, los leads que llegaron."
            />
          }
        />
      </Collapsible>

      <Collapsible
        eyebrow="Bloque 2 · Calidad del lead"
        title="Qué pasa con los leads"
        question="¿Cuántos son buenos prospectos, agendan una llamada y se presentan?"
        open={sections.open.block2}
        onToggle={() => sections.toggle("block2")}
        summary={
          <SummaryStats
            items={[
              { label: "Leads calificados", value: fmt.int(snaps.mql.value), goal: goal("mql") },
              { label: "Costo por lead calificado", value: fmt.money(snaps.cpql.value), goal: goal("cpql") },
              { label: "Llamadas agendadas", value: av.hasQuality ? fmt.int(totals.booked) : "—" },
              { label: "Asistieron", value: av.hasQuality ? fmt.int(totals.attended) : "—" },
            ]}
          />
        }
      >
        <Block2
          {...blockProps}
          trend={
            <TrendCard
              buckets={chart.buckets}
              prevBuckets={chart.prevBuckets}
              a={chart.series("mql")}
              b={chart.series("mqlRate")}
              fmt={fmt}
              granularity={granularity}
              onGranularity={onGranularity}
              lead="Arriba, los leads calificados; abajo, cuántos de cada 100 califican."
            />
          }
        />
      </Collapsible>

      <Collapsible
        eyebrow="Mercados"
        title="Miami vs. Puerto Rico"
        question="¿Qué mercado rinde mejor?"
        open={sections.open.markets}
        onToggle={() => sections.toggle("markets")}
        summary={view.filters.market === "all" ? <MarketSummary data={view.perMarket} fmt={fmt} av={av} /> : undefined}
      >
        <MarketSplit data={view.perMarket} marketFilter={view.filters.market} fmt={fmt} av={av} noMarketLeads={view.noMarketLeads} />
      </Collapsible>

      <Collapsible
        eyebrow="Anuncios"
        title="Las piezas que mejor funcionan"
        question="¿Qué anuncios traen más leads y a mejor costo?"
        open={sections.open.winners}
        onToggle={() => sections.toggle("winners")}
        summary={
          gallery.length > 0 ? (
            <ul className="flex flex-wrap gap-3">
              {gallery.slice(0, 3).map(({ stats: s, rank }) => (
                <li key={s.ad.id} className="flex min-w-0 max-w-[260px] items-center gap-2.5">
                  <span className="relative">
                    <Thumb src={s.ad.thumbnailUrl} name={s.ad.name} className="h-10 w-14 shrink-0 rounded-md" />
                    <span className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-[10px] font-bold text-white">{rank}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-semibold text-ink">{s.ad.name}</span>
                    <span className="block text-[11.5px] text-ink-muted">
                      {fmt.int(s.totals.leads)} {s.totals.leads === 1 ? "lead" : "leads"}
                      {av.hasAds && s.totals.leads > 0 && <> a {fmt.money(s.totals.spend / s.totals.leads)}</>}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : undefined
        }
      >
        <p className="mb-4 text-[12.5px] text-ink-muted">
          Ordenadas por cantidad de leads y, si empatan, por menor costo por lead. Las etiquetas premian solo con datos suficientes: al menos {WINNER_RULES.minLeadsForCpl}{" "}
          leads para «lead más barato» y {fmt.int(WINNER_RULES.minImpressionsForCtr)} impresiones para «más clics».
        </p>
        <TopCreatives items={gallery} badges={view.badges} fmt={fmt} av={av} />
      </Collapsible>

      <Collapsible
        eyebrow="Detalle"
        title="Todas las campañas y anuncios"
        question="La tabla completa por mercado, campaña y anuncio, para revisar o descargar en CSV."
        open={sections.open.breakdown}
        onToggle={() => sections.toggle("breakdown")}
        summary={
          <p className="text-[13px] text-ink-muted">
            {campaignCount} {campaignCount === 1 ? "campaña" : "campañas"} · {view.ranked.length} {view.ranked.length === 1 ? "anuncio" : "anuncios"} con actividad
          </p>
        }
      >
        <BreakdownTable
          nodes={view.nodes}
          total={{ totals: view.totals, prev: view.prevTotals, reach: view.reach.value, prevReach: view.prevReach?.value ?? null }}
          fmt={fmt}
          av={av}
          compareOn={compareOn}
          range={data.current.range}
          compareRange={data.compare?.range ?? null}
        />
      </Collapsible>
    </>
  );
}
