"use client";

// Evolución temporal: dos paneles con el mismo eje de tiempo (métrica A en
// columnas, métrica B en línea). Nunca doble eje Y en un mismo gráfico: cada
// panel tiene su propia escala. El período de comparación va punteado.

import { useEffect, useRef, useState } from "react";
import type { Bucket } from "@/lib/dates.ts";
import { KPI, deltaPct, deltaTone, type KpiKey } from "@/lib/metrics.ts";
import type { Format } from "./format";
import { Delta } from "./ui";

export const COLOR_A = "#3D3D3D";
export const COLOR_B = "#6a4ce2";
export const COLOR_PREV = "#9DA2A8";
const GRID = "#E8EAEC";
const AXIS_TEXT = "#8A8E94";

function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(Math.max(280, Math.round(el.getBoundingClientRect().width)));
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceStep(max: number) {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9)));
  const norm = raw / mag;
  return (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
}

function scale(values: (number | null)[], percent = false) {
  const max = Math.max(0, ...values.filter((v): v is number => v !== null));
  if (max <= 0) return { yMax: 1, ticks: [0, 1] };
  const step = niceStep(max);
  let yMax = Math.ceil((max * 1.08) / step) * step;
  let ticks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => Math.round(i * step * 1e6) / 1e6);
  // Una tasa que no pasa de 100 % no necesita eje más alto que 100 %.
  if (percent && max <= 100 && yMax > 100) {
    yMax = 100;
    ticks = ticks.filter((t) => t <= 100);
  }
  return { yMax, ticks };
}

export type ChartSeries = { key: KpiKey; values: (number | null)[]; prev: (number | null)[] | null };

export function EvolutionChart({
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
  const [wrapRef, width] = useWidth<HTMLDivElement>(820);
  const [hover, setHover] = useState<number | null>(null);
  const n = buckets.length;
  const compact = width < 520;
  const pad = { left: compact ? 46 : 58, right: 12 };
  const innerW = width - pad.left - pad.right;
  const band = innerW / Math.max(1, n);
  const panelH = compact ? 130 : 160;
  const gap = 30;
  const xAxisH = 26;
  const height = panelH * 2 + gap + xAxisH + 16;
  const topA = 16;
  const topB = topA + panelH + gap;

  const labelEvery = Math.max(1, Math.ceil(n / (compact ? 4 : 8)));
  const xCenter = (i: number) => pad.left + i * band + band / 2;

  function onPointer(e: React.PointerEvent<SVGRectElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    setHover(Math.min(n - 1, Math.max(0, Math.floor(ratio * n))));
  }
  function onKey(e: React.KeyboardEvent<SVGSVGElement>) {
    if (e.key === "ArrowRight") setHover((h) => (h === null ? 0 : Math.min(n - 1, h + 1)));
    else if (e.key === "ArrowLeft") setHover((h) => (h === null ? n - 1 : Math.max(0, h - 1)));
    else if (e.key === "Escape") setHover(null);
    else return;
    e.preventDefault();
  }

  const panel = (s: ChartSeries, top: number, kind: "bar" | "line", color: string) => {
    const { yMax, ticks } = scale([...s.values, ...(s.prev ?? []).slice(0, n)], KPI[s.key].format === "pct");
    const y = (v: number) => top + panelH - (v / yMax) * panelH;
    const barW = Math.max(2, Math.min(24, band * 0.68));

    const linePath = (values: (number | null)[]) => {
      let d = "";
      let open = false;
      values.slice(0, n).forEach((v, i) => {
        if (v === null) {
          open = false;
          return;
        }
        d += `${open ? "L" : "M"}${xCenter(i).toFixed(1)},${y(v).toFixed(1)}`;
        open = true;
      });
      return d;
    };

    return (
      <g>
        <text x={pad.left} y={top - 6} fontSize={11} fontWeight={600} fill="#3D3D3D">
          {KPI[s.key].label}
        </text>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={GRID} />
            <text x={pad.left - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill={AXIS_TEXT} className="tabular-nums">
              {fmt.axis(s.key, t)}
            </text>
          </g>
        ))}
        {kind === "bar" &&
          s.values.map((v, i) => {
            if (v === null || v <= 0) return null;
            const x = pad.left + i * band + (band - barW) / 2;
            const yTop = y(v);
            const h = top + panelH - yTop;
            const r = Math.min(4, barW / 2, h);
            return (
              <path
                key={i}
                d={`M${x},${top + panelH} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + barW - r} Q${x + barW},${yTop} ${x + barW},${yTop + r} V${top + panelH} Z`}
                fill={color}
                opacity={hover === null || hover === i ? 1 : 0.45}
              />
            );
          })}
        {kind === "line" && <path d={linePath(s.values)} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {s.prev && <path d={linePath(s.prev)} fill="none" stroke={COLOR_PREV} strokeWidth={1.5} strokeDasharray="5 4" strokeLinejoin="round" />}
        {hover !== null && kind === "line" && s.values[hover] !== null && (
          <circle cx={xCenter(hover)} cy={y(s.values[hover]!)} r={4.5} fill={color} stroke="#fff" strokeWidth={2} />
        )}
        {hover !== null && s.prev && s.prev[hover] != null && (
          <circle cx={xCenter(hover)} cy={y(s.prev[hover]!)} r={4} fill="#fff" stroke={COLOR_PREV} strokeWidth={2} />
        )}
        <rect
          x={pad.left}
          y={top}
          width={innerW}
          height={panelH}
          fill="transparent"
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setHover(null)}
        />
      </g>
    );
  };

  const tooltipLeft = hover !== null ? (xCenter(hover) / width) * 100 : 0;
  const alignEnd = hover !== null && hover > n / 2;

  return (
    <div ref={wrapRef} className="relative">
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="block outline-none focus-visible:ring-2 focus-visible:ring-ink/20"
        role="img"
        aria-label={`Evolución de ${KPI[a.key].label} y ${KPI[b.key].label}. Usa las flechas para recorrer los períodos.`}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
      >
        {panel(a, topA, "bar", COLOR_A)}
        {panel(b, topB, "line", COLOR_B)}
        {hover !== null && (
          <line x1={xCenter(hover)} x2={xCenter(hover)} y1={topA} y2={topB + panelH} stroke="#C0C4C9" strokeWidth={1} pointerEvents="none" />
        )}
        {buckets.map((bk, i) =>
          i === n - 1 || (i % labelEvery === 0 && n - 1 - i >= labelEvery * 0.6) ? (
            <text
              key={bk.key}
              x={xCenter(i)}
              y={topB + panelH + 18}
              textAnchor={n === 1 ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
              fontSize={11}
              fill={AXIS_TEXT}
            >
              {bk.label}
            </text>
          ) : null
        )}
      </svg>

      {hover !== null && (
        <div
          className="pointer-events-none absolute top-6 z-20 min-w-[200px] rounded-lg border border-silver-200 bg-white px-3 py-2.5 text-[12px] shadow-lg"
          style={{ left: `${tooltipLeft}%`, transform: `translateX(${alignEnd ? "calc(-100% - 14px)" : "14px"})` }}
        >
          <p className="font-semibold text-ink">{buckets[hover].longLabel}</p>
          {prevBuckets?.[hover] && <p className="text-[11px] text-ink-faint">vs. {prevBuckets[hover].longLabel}</p>}
          {[
            { s: a, color: COLOR_A },
            { s: b, color: COLOR_B },
          ].map(({ s, color }) => {
            const cur = s.values[hover] ?? null;
            const prev = s.prev ? (s.prev[hover] ?? null) : null;
            const d = s.prev ? deltaPct(cur, prev) : null;
            return (
              <div key={s.key} className="mt-2">
                <p className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-3 rounded-full" style={{ backgroundColor: color }} />
                  <span className="font-semibold tabular-nums text-ink">{fmt.kpi(s.key, cur)}</span>
                  <span className="text-ink-muted">{KPI[s.key].label.toLowerCase()}</span>
                  {s.prev && <Delta delta={d} tone={deltaTone(s.key, d)} size="sm" />}
                </p>
                {s.prev && (
                  <p className="mt-0.5 flex items-center gap-1.5 text-ink-faint">
                    <span className="inline-block w-3 border-t-[1.5px] border-dashed" style={{ borderColor: COLOR_PREV }} />
                    <span className="tabular-nums">{fmt.kpi(s.key, prev)}</span> antes
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
