"use client";

import { Fragment, useMemo, useState } from "react";
import { KPI, deltaPct, deltaTone, kpiValue, type Availability, type KpiKey, type Totals } from "@/lib/metrics.ts";
import type { TableNode } from "@/lib/selection.ts";
import { toCsv, type Cell } from "@/lib/csv.ts";
import { marketMeta } from "@/config/markets.ts";
import type { DateRange } from "@/lib/types.ts";
import type { Format } from "./format";
import { Delta, Icon, InfoTip, MarketDot } from "./ui";
import { Thumb } from "./TopCreatives";

type ColumnKey = KpiKey | "booked" | "attended";

type Column = { key: ColumnKey; abbr: string; label: string; formula: string };

const COLUMNS: Column[] = [
  ...(["inv", "reach", "ctr", "leads", "cpl", "cvr", "mql", "mqlRate"] as KpiKey[]).map((k) => ({ key: k, abbr: KPI[k].abbr, label: KPI[k].label, formula: KPI[k].formula })),
  { key: "booked", abbr: "Llamadas", label: "Llamadas agendadas", formula: "Leads del rango con una cita (no cancelada) o marcados como agendados en GHL." },
  ...(["cpql", "cpca"] as KpiKey[]).map((k) => ({ key: k, abbr: KPI[k].abbr, label: KPI[k].label, formula: KPI[k].formula })),
  { key: "attended", abbr: "Asist.", label: "Asistencias", formula: "Leads del rango cuya cita quedó como «showed» (asistió) en GHL." },
  { key: "cpa", abbr: KPI.cpa.abbr, label: KPI.cpa.label, formula: KPI.cpa.formula },
];

function value(col: ColumnKey, totals: Totals, reach: number | null, av: Availability): number | null {
  if (col === "booked") return av.hasQuality ? totals.booked : null;
  if (col === "attended") return av.hasQuality ? totals.attended : null;
  return kpiValue(col, { ...totals, reach }, av);
}

function format(col: ColumnKey, v: number | null, fmt: Format) {
  return col === "booked" || col === "attended" ? fmt.int(v) : fmt.kpi(col, v);
}

function tone(col: ColumnKey, d: number | null) {
  return col === "booked" || col === "attended" ? deltaTone("mql", d) : deltaTone(col, d);
}

type Sort = { col: ColumnKey; dir: "asc" | "desc" };

function sortNodes(nodes: TableNode[], sort: Sort, av: Availability): TableNode[] {
  const val = (n: TableNode) => value(sort.col, n.totals, n.reach, av);
  return nodes
    .slice()
    .sort((a, b) => {
      if (!!a.unattributed !== !!b.unattributed) return a.unattributed ? 1 : -1;
      const va = val(a);
      const vb = val(b);
      if (va === null && vb === null) return a.label.localeCompare(b.label, "es");
      if (va === null) return 1;
      if (vb === null) return -1;
      return sort.dir === "asc" ? va - vb : vb - va;
    })
    .map((n) => ({ ...n, children: sortNodes(n.children, sort, av) }));
}

export function BreakdownTable({
  nodes,
  total,
  fmt,
  av,
  compareOn,
  range,
  compareRange,
}: {
  nodes: TableNode[];
  total: { totals: Totals; prev: Totals | null; reach: number | null; prevReach: number | null };
  fmt: Format;
  av: Availability;
  compareOn: boolean;
  range: DateRange;
  compareRange: DateRange | null;
}) {
  const [sort, setSort] = useState<Sort>({ col: "inv", dir: "desc" });
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(nodes.map((n) => n.id)));
  const sorted = useMemo(() => sortNodes(nodes, sort, av), [nodes, sort, av]);

  const allIds = useMemo(() => {
    const ids: string[] = [];
    const walk = (list: TableNode[]) => list.forEach((n) => n.children.length && (ids.push(n.id), walk(n.children)));
    walk(nodes);
    return ids;
  }, [nodes]);
  const allOpen = allIds.every((id) => expanded.has(id));

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Primer clic: lo mejor arriba (costos de menor a mayor; el resto de mayor a menor).
  const firstDir = (col: ColumnKey): Sort["dir"] => (col in KPI && KPI[col as KpiKey].polarity === "down" ? "asc" : "desc");
  const onSort = (col: ColumnKey) => setSort((s) => (s.col === col ? { col, dir: s.dir === "desc" ? "asc" : "desc" } : { col, dir: firstDir(col) }));

  function exportCsv() {
    const header: Cell[] = ["Nivel", "Mercado", "Campaña", "Anuncio"];
    for (const c of COLUMNS) {
      header.push(c.abbr);
      if (compareOn) header.push(`${c.abbr} (anterior)`, `${c.abbr} Δ%`);
    }
    const rows: Cell[][] = [header];
    const push = (n: TableNode, campaign: string) => {
      const level = n.level === "market" ? "Mercado" : n.level === "campaign" ? "Campaña" : "Anuncio";
      const row: Cell[] = [level, marketMeta(n.market).label, n.level === "market" ? "" : n.level === "campaign" ? n.label : campaign, n.level === "ad" ? n.label : ""];
      for (const c of COLUMNS) {
        const v = value(c.key, n.totals, n.reach, av);
        row.push(v);
        if (compareOn) {
          const p = n.prev ? value(c.key, n.prev, n.prevReach, av) : null;
          const d = deltaPct(v, p);
          row.push(p, d === null ? null : Math.round(d * 1000) / 10);
        }
      }
      rows.push(row);
      n.children.forEach((child) => push(child, n.level === "campaign" ? n.label : campaign));
    };
    sorted.forEach((n) => push(n, ""));
    const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `focushub-performance_${range.since}_${range.until}${compareRange ? `_vs_${compareRange.since}_${compareRange.until}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const renderRow = (n: TableNode, depth: number): React.ReactNode => {
    const open = expanded.has(n.id);
    const canOpen = n.children.length > 0;
    const strong = n.level === "market";
    return (
      <Fragment key={n.id}>
        <tr className={`border-b border-silver-100 ${strong ? "bg-silver-50" : "bg-white"} hover:bg-silver-50`}>
          <th
            scope="row"
            className={`sticky left-0 z-10 shadow-[inset_-1px_0_0_var(--color-silver-200)] max-w-[280px] py-2.5 pr-3 text-left font-normal ${strong ? "bg-silver-50" : "bg-white"}`}
            style={{ paddingLeft: 12 + depth * 20 }}
          >
            <div className="flex min-w-0 items-center gap-2">
              {canOpen ? (
                <button
                  type="button"
                  onClick={() => toggle(n.id)}
                  aria-expanded={open}
                  aria-label={`${open ? "Contraer" : "Expandir"} ${n.label}`}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-faint hover:bg-silver-200 hover:text-ink"
                >
                  <span className={`transition-transform ${open ? "rotate-90" : ""}`}>
                    <Icon name="right" size={13} stroke={2.4} />
                  </span>
                </button>
              ) : (
                <span className="w-5 shrink-0" />
              )}
              {n.level === "market" && <MarketDot market={n.market} size={9} />}
              {n.level === "ad" && !n.unattributed && <Thumb src={n.thumbnailUrl ?? null} name={n.label} className="h-7 w-7 shrink-0 rounded-md" />}
              <span
                className={`truncate ${strong ? "text-[13px] font-semibold text-ink" : n.level === "campaign" ? "text-[13px] font-medium text-ink" : "text-[12.5px] text-ink-soft"} ${n.unattributed ? "italic text-ink-muted" : ""}`}
                title={n.label}
              >
                {n.label}
              </span>
            </div>
          </th>
          {COLUMNS.map((c) => {
            const v = value(c.key, n.totals, n.reach, av);
            const p = compareOn && n.prev ? value(c.key, n.prev, n.prevReach, av) : null;
            const d = compareOn ? deltaPct(v, p) : null;
            return (
              <td key={c.key} className="whitespace-nowrap px-2 py-2.5 text-right align-top">
                <span className={`block tabular-nums ${strong ? "text-[13px] font-semibold text-ink" : "text-[13px] text-ink"}`}>
                  {c.key === "reach" && n.reachApprox && v !== null ? "≈" : ""}
                  {format(c.key, v, fmt)}
                </span>
                {compareOn && (
                  <span className="mt-0.5 block">
                    <Delta delta={d} tone={tone(c.key, d)} size="sm" />
                  </span>
                )}
              </td>
            );
          })}
        </tr>
        {open && n.children.map((child) => renderRow(child, depth + 1))}
      </Fragment>
    );
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded(allOpen ? new Set() : new Set(allIds))}
          className="inline-flex items-center gap-1.5 rounded-full border border-silver-200 bg-white px-3 py-1.5 text-[12px] font-medium text-ink hover:border-silver-400"
        >
          <Icon name={allOpen ? "minus" : "plus"} size={12} />
          {allOpen ? "Contraer todo" : "Expandir todo"}
        </button>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-ink-soft"
        >
          <Icon name="download" size={13} />
          Exportar CSV
        </button>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-silver-200 bg-white">
        <table className="w-full min-w-[1180px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-silver-200 text-[11px] uppercase tracking-wide text-ink-faint">
              <th scope="col" className="sticky left-0 z-10 shadow-[inset_-1px_0_0_var(--color-silver-200)] bg-white py-2.5 pl-3 pr-4 text-left font-semibold">
                Mercado › Campaña › Anuncio
              </th>
              {COLUMNS.map((c) => {
                const active = sort.col === c.key;
                return (
                  <th key={c.key} scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className="px-1.5 py-2 text-right font-semibold">
                    <span className="inline-flex items-center justify-end gap-0.5">
                      <button
                        type="button"
                        onClick={() => onSort(c.key)}
                        className={`inline-flex items-center gap-1 rounded px-1 py-0.5 uppercase hover:text-ink ${active ? "text-ink" : ""}`}
                        title={`Ordenar por ${c.label}`}
                      >
                        {c.abbr}
                        <span className={active ? "" : "opacity-0"}>
                          <Icon name={sort.dir === "asc" && active ? "up" : "down"} size={11} stroke={2.6} />
                        </span>
                      </button>
                      <InfoTip label={`Qué es ${c.label}`} align="right">
                        <span className="block font-semibold text-ink">{c.label}</span>
                        <span className="mt-0.5 block">{c.formula}</span>
                      </InfoTip>
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={COLUMNS.length + 1} className="px-4 py-10 text-center text-ink-muted">
                  No hay datos para este período y filtro.
                </td>
              </tr>
            ) : (
              sorted.map((n) => renderRow(n, 0))
            )}
          </tbody>
          {sorted.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-silver-200 bg-white">
                <th scope="row" className="sticky left-0 z-10 shadow-[inset_-1px_0_0_var(--color-silver-200)] bg-white py-3 pl-3 pr-4 text-left text-[13px] font-bold text-ink">
                  Total
                </th>
                {COLUMNS.map((c) => {
                  const v = value(c.key, total.totals, total.reach, av);
                  const p = compareOn && total.prev ? value(c.key, total.prev, total.prevReach, av) : null;
                  const d = compareOn ? deltaPct(v, p) : null;
                  return (
                    <td key={c.key} className="whitespace-nowrap px-2 py-3 text-right">
                      <span className="block text-[13px] font-bold tabular-nums text-ink">{format(c.key, v, fmt)}</span>
                      {compareOn && (
                        <span className="mt-0.5 block">
                          <Delta delta={d} tone={tone(c.key, d)} size="sm" />
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
