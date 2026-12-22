"use client";

import { useEffect, useMemo, useState } from "react";
import { MARKETS } from "@/config/markets.ts";
import { PRESETS, formatRange, isValidRange, presetRange, previousPeriod } from "@/lib/dates.ts";
import { adsForSelection, campaignsForMarket } from "@/lib/selection.ts";
import type { MarketingPayload, Mode } from "@/lib/types.ts";
import { clockTime, relativeTime } from "./format";
import { compareRangeOf, type UiState } from "./state";
import { EYEBROW, Icon, OptionRow, Popover, Segmented } from "./ui";
import { logout } from "@/app/actions";

const MODE_BADGE: Record<Mode, { label: string; dot: string; className: string; hint: string }> = {
  live: { label: "Live API", dot: "bg-good", className: "bg-good-bg text-good-text", hint: "Datos reales de Meta Ads y GoHighLevel." },
  partial: { label: "Parcial", dot: "bg-[#d28e05]", className: "bg-warn-bg text-warn-text", hint: "Solo una de las dos fuentes responde; revisa los avisos." },
  demo: { label: "Demo", dot: "bg-ink-faint", className: "bg-silver-100 text-ink-soft", hint: "Datos de ejemplo: faltan las variables de entorno de Meta y GHL." },
  error: { label: "Error de conexión", dot: "bg-bad", className: "bg-bad-bg text-bad-text", hint: "Las APIs configuradas no respondieron." },
};

function DateInputs({ initial, onApply, applyLabel }: { initial: { since: string; until: string }; onApply: (r: { since: string; until: string }) => void; applyLabel: string }) {
  const [since, setSince] = useState(initial.since);
  const [until, setUntil] = useState(initial.until);
  const valid = isValidRange({ since, until });
  return (
    <div className="space-y-2 px-2.5 pb-1.5 pt-1">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] font-medium text-ink-muted">
          Inicio
          <input type="date" value={since} max={until || undefined} onChange={(e) => setSince(e.target.value)} className="mt-1 w-full rounded-lg border border-silver-300 px-2 py-1.5 text-[13px] text-ink" />
        </label>
        <label className="text-[11px] font-medium text-ink-muted">
          Fin
          <input type="date" value={until} min={since || undefined} onChange={(e) => setUntil(e.target.value)} className="mt-1 w-full rounded-lg border border-silver-300 px-2 py-1.5 text-[13px] text-ink" />
        </label>
      </div>
      {!valid && since && until && <p className="text-[11px] text-bad-text">El inicio debe ser anterior al fin (máximo 400 días).</p>}
      <button
        type="button"
        disabled={!valid}
        onClick={() => onApply({ since, until })}
        className="w-full rounded-full bg-ink px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-40"
      >
        {applyLabel}
      </button>
    </div>
  );
}

export function ControlsBar({
  state,
  update,
  data,
  today,
  loading,
  syncing,
  onSync,
}: {
  state: UiState;
  update: (patch: Partial<UiState>) => void;
  data: MarketingPayload | null;
  today: string;
  loading: boolean;
  syncing: boolean;
  onSync: () => void;
}) {
  const [showFilters, setShowFilters] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const campaigns = useMemo(() => campaignsForMarket(data?.campaigns ?? [], state.filters.market), [data, state.filters.market]);
  const ads = useMemo(() => adsForSelection(data?.ads ?? [], state.filters.market, state.filters.campaignIds), [data, state.filters]);
  const [adQuery, setAdQuery] = useState("");
  const adMatches = ads.filter((a) => a.name.toLowerCase().includes(adQuery.trim().toLowerCase()) || a.id.includes(adQuery.trim()));

  const cmpRange = compareRangeOf(state);
  const presetLabel = state.preset === "custom" ? "Personalizado" : PRESETS.find((p) => p.key === state.preset)?.label;
  const badge = data ? MODE_BADGE[data.mode] : null;
  const activeFilters = (state.filters.market !== "all" ? 1 : 0) + (state.filters.campaignIds.length ? 1 : 0) + (state.filters.adId ? 1 : 0);
  const setFilters = (patch: Partial<UiState["filters"]>) => update({ filters: { ...state.filters, ...patch } });

  const campaignLabel =
    state.filters.campaignIds.length === 0
      ? "Todas las campañas"
      : state.filters.campaignIds.length === 1
        ? (data?.campaigns.find((c) => c.id === state.filters.campaignIds[0])?.name ?? "1 campaña")
        : `${state.filters.campaignIds.length} campañas`;
  const adLabel = state.filters.adId ? (data?.ads.find((a) => a.id === state.filters.adId)?.name ?? "1 anuncio") : "Todos los anuncios";

  return (
    <header className="sticky top-0 z-30 border-b border-silver-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        {/* Fila 1: título, estado y sincronización */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
          <div className="min-w-0">
            <p className={`${EYEBROW} text-ink-faint`}>FOCUS Hub · Meta Ads + GoHighLevel</p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[17px] font-semibold tracking-[-0.02em] text-ink md:text-[19px]">Performance de Marketing · Q1 2027</h1>
              {badge && (
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.className}`} title={badge.hint}>
                  <span className={`h-1.5 w-1.5 rounded-full ${badge.dot} ${data?.mode === "live" ? "animate-pulse" : ""}`} />
                  {badge.label}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {data && (
              <p className="hidden text-right text-[11px] leading-tight text-ink-faint sm:block" title={clockTime(data.syncedAt, data.timezone)}>
                Actualizado
                <span className="block font-medium text-ink-muted">{relativeTime(data.syncedAt)}</span>
              </p>
            )}
            <button
              type="button"
              onClick={onSync}
              disabled={syncing || loading}
              className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-2 text-[12.5px] font-semibold text-white transition hover:bg-ink-soft disabled:opacity-60"
            >
              <span className={syncing ? "animate-spin" : ""}>
                <Icon name="refresh" size={14} />
              </span>
              <span className="hidden sm:inline">{syncing ? "Sincronizando…" : "Sincronizar ahora"}</span>
              <span className="sm:hidden">Sincronizar</span>
            </button>
            <form action={logout}>
              <button type="submit" className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-silver-200 text-ink-muted hover:text-ink" title="Cerrar sesión" aria-label="Cerrar sesión">
                <Icon name="logout" size={15} />
              </button>
            </form>
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              className="inline-flex items-center gap-1.5 rounded-full border border-silver-200 px-3 py-2 text-[12.5px] font-medium text-ink md:hidden"
            >
              <Icon name="filter" size={13} />
              Filtros{activeFilters ? ` (${activeFilters})` : ""}
            </button>
          </div>
        </div>

        {/* Fila 2: fechas, comparación, filtros y presentación */}
        <div className={`${showFilters ? "flex" : "hidden"} flex-wrap items-center gap-2 pb-3 md:flex`}>
          <Popover
            label="Rango de fechas"
            panelClassName="w-80"
            button={() => (
              <>
                <Icon name="calendar" size={14} />
                <span className="truncate">
                  <span className="font-semibold">{presetLabel}</span>
                  <span className="ml-1.5 text-ink-muted">{formatRange(state.range)}</span>
                </span>
              </>
            )}
          >
            {(close) => (
              <div role="menu">
                {PRESETS.map((p) => (
                  <OptionRow
                    key={p.key}
                    selected={state.preset === p.key}
                    hint={formatRange(presetRange(p.key, today))}
                    onClick={() => {
                      update({ preset: p.key, range: presetRange(p.key, today) });
                      close();
                    }}
                  >
                    {p.label}
                  </OptionRow>
                ))}
                <div className="mx-2 my-1.5 border-t border-silver-200" />
                <p className="px-2.5 pt-1 text-[12px] font-semibold text-ink">Rango personalizado</p>
                <DateInputs
                  initial={state.range}
                  applyLabel="Aplicar rango"
                  onApply={(range) => {
                    update({ preset: "custom", range });
                    close();
                  }}
                />
              </div>
            )}
          </Popover>

          <Popover
            label="Comparación"
            panelClassName="w-80"
            button={() => (
              <>
                <Icon name="compare" size={14} />
                <span className="truncate">{cmpRange ? <>vs. {formatRange(cmpRange)}</> : "Sin comparación"}</span>
              </>
            )}
          >
            {(close) => (
              <div role="menu">
                <OptionRow
                  selected={state.cmp === "prev"}
                  hint={formatRange(previousPeriod(state.range))}
                  onClick={() => {
                    update({ cmp: "prev", cmpRange: null });
                    close();
                  }}
                >
                  Período anterior equivalente
                </OptionRow>
                <OptionRow
                  selected={state.cmp === "off"}
                  onClick={() => {
                    update({ cmp: "off", cmpRange: null });
                    close();
                  }}
                >
                  Sin comparación
                </OptionRow>
                <div className="mx-2 my-1.5 border-t border-silver-200" />
                <p className="px-2.5 pt-1 text-[12px] font-semibold text-ink">Período personalizado</p>
                <DateInputs
                  initial={state.cmpRange ?? previousPeriod(state.range)}
                  applyLabel="Comparar con este período"
                  onApply={(range) => {
                    update({ cmp: "custom", cmpRange: range });
                    close();
                  }}
                />
              </div>
            )}
          </Popover>

          <span className="mx-1 hidden h-6 w-px bg-silver-200 lg:block" aria-hidden="true" />

          <Segmented
            label="Mercado"
            value={state.filters.market}
            onChange={(market) => setFilters({ market, campaignIds: [], adId: null })}
            options={[{ value: "all" as const, label: "Todos" }, ...MARKETS.map((m) => ({ value: m.key, label: m.label, dot: m.color }))]}
          />

          <Popover
            label="Campañas"
            panelClassName="w-96 max-w-[calc(100vw-2rem)]"
            button={() => <span className="max-w-[220px] truncate">{campaignLabel}</span>}
          >
            {() => (
              <div role="menu" className="max-h-80 overflow-y-auto">
                <OptionRow role="menuitemcheckbox" selected={state.filters.campaignIds.length === 0} onClick={() => setFilters({ campaignIds: [], adId: null })}>
                  Todas las campañas
                </OptionRow>
                {campaigns.length === 0 && <p className="px-3 py-3 text-[12px] text-ink-faint">No hay campañas en este mercado y período.</p>}
                {campaigns.map((c) => {
                  const selected = state.filters.campaignIds.includes(c.id);
                  return (
                    <OptionRow
                      key={c.id}
                      role="menuitemcheckbox"
                      selected={selected}
                      hint={MARKETS.find((m) => m.key === c.market)?.label ?? "Sin mercado"}
                      onClick={() =>
                        setFilters({
                          campaignIds: selected ? state.filters.campaignIds.filter((id) => id !== c.id) : [...state.filters.campaignIds, c.id],
                          adId: null,
                        })
                      }
                    >
                      {c.name}
                    </OptionRow>
                  );
                })}
              </div>
            )}
          </Popover>

          <Popover
            label="Anuncio"
            panelClassName="w-96 max-w-[calc(100vw-2rem)]"
            button={() => <span className="max-w-[200px] truncate">{adLabel}</span>}
          >
            {(close) => (
              <div>
                <label className="mx-1 mb-1.5 flex items-center gap-2 rounded-xl border border-silver-200 px-2.5 py-1.5 text-ink-faint focus-within:border-ink">
                  <Icon name="search" size={14} />
                  <input
                    autoFocus
                    value={adQuery}
                    onChange={(e) => setAdQuery(e.target.value)}
                    placeholder="Buscar por nombre o ID"
                    aria-label="Buscar anuncio"
                    className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-faint"
                  />
                </label>
                <div role="menu" className="max-h-72 overflow-y-auto">
                  <OptionRow
                    selected={!state.filters.adId}
                    onClick={() => {
                      setFilters({ adId: null });
                      close();
                    }}
                  >
                    Todos los anuncios
                  </OptionRow>
                  {adMatches.length === 0 && <p className="px-3 py-3 text-[12px] text-ink-faint">Ningún anuncio coincide.</p>}
                  {adMatches.map((a) => (
                    <OptionRow
                      key={a.id}
                      selected={state.filters.adId === a.id}
                      hint={a.campaignName}
                      onClick={() => {
                        setFilters({ adId: a.id });
                        close();
                      }}
                    >
                      {a.name}
                    </OptionRow>
                  ))}
                </div>
              </div>
            )}
          </Popover>

          {activeFilters > 0 && (
            <button
              type="button"
              onClick={() => setFilters({ market: "all", campaignIds: [], adId: null })}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[12px] font-medium text-ink-muted hover:text-ink"
            >
              <Icon name="x" size={12} />
              Quitar filtros
            </button>
          )}

          <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
            <Segmented
              label="Granularidad"
              size="sm"
              value={state.granularity}
              onChange={(granularity) => update({ granularity })}
              options={[
                { value: "day" as const, label: "Diario" },
                { value: "week" as const, label: "Semanal" },
                { value: "month" as const, label: "Mensual" },
              ]}
            />
            <Segmented
              label="Modo de visualización"
              size="sm"
              value={state.view}
              onChange={(view) => update({ view })}
              options={[
                { value: "exec" as const, label: "Vista ejecutiva" },
                { value: "detail" as const, label: "Vista detallada" },
              ]}
            />
          </div>
        </div>
      </div>
    </header>
  );
}
