"use client";

import { useEffect, useRef, useState } from "react";
import { NUM, longDate, pct, shortDate } from "./format";

export const GOOD = "#0d8a5a";
export const BAD = "#c93b3a";
export const GRID = "#E8EAEC";
export const AXIS_TEXT = "#8A8E94";

/* ------------------------------------------------------------------ */
/* Tooltip                                                             */
/* ------------------------------------------------------------------ */

export function Tooltip({
  x,
  y,
  alignEnd,
  children,
}: {
  x: number | string;
  y: number | string;
  alignEnd?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className="pointer-events-none absolute z-20 min-w-[150px] rounded-lg border border-silver-200 bg-white px-3 py-2 text-[12px] shadow-lg"
      style={{ left: x, top: y, transform: `translate(${alignEnd ? "calc(-100% - 12px)" : "12px"}, -50%)` }}
    >
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tendencia (líneas con crosshair)                                    */
/* ------------------------------------------------------------------ */

export type TrendSeries = { key: string; label: string; color: string; values: number[] };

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

export function TrendChart({ dates, series }: { dates: string[]; series: TrendSeries[] }) {
  const [wrapRef, width] = useWidth<HTMLDivElement>(760);
  const height = width < 500 ? 220 : 280;
  const pad = { top: 14, right: 14, bottom: 26, left: 40 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const [hover, setHover] = useState<number | null>(null);

  const maxValue = Math.max(1, ...series.flatMap((s) => s.values));
  const step = niceStep(maxValue);
  const yMax = Math.ceil((maxValue * 1.08) / step) * step;
  const ticks = Array.from({ length: Math.floor(yMax / step) + 1 }, (_, i) => i * step);

  const n = dates.length;
  const xFor = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * innerW);
  const yFor = (v: number) => innerH - (v / yMax) * innerH;

  const labelEvery = Math.max(1, Math.ceil(n / (width < 500 ? 4 : 7)));
  const single = series.length === 1;

  function onMove(e: React.MouseEvent<SVGRectElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setHover(Math.round(ratio * (n - 1)));
  }

  return (
    <div ref={wrapRef} className="relative">
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="block" role="img" aria-label="Tendencia diaria">
        <g transform={`translate(${pad.left},${pad.top})`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={0} x2={innerW} y1={yFor(t)} y2={yFor(t)} stroke={GRID} />
              <text x={-8} y={yFor(t)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill={AXIS_TEXT}>
                {NUM.format(t)}
              </text>
            </g>
          ))}
          {dates.map((d, i) =>
            i === n - 1 || (i % labelEvery === 0 && n - 1 - i >= labelEvery * 0.7) ? (
              <text key={d} x={xFor(i)} y={innerH + 17} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fontSize={11} fill={AXIS_TEXT}>
                {shortDate(d)}
              </text>
            ) : null
          )}

          {series.map((s) => {
            const line = s.values.map((v, i) => `${i ? "L" : "M"}${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(" ");
            return (
              <g key={s.key}>
                {single && <path d={`${line} L${innerW},${innerH} L0,${innerH} Z`} fill={s.color} opacity={0.08} />}
                <path d={line} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              </g>
            );
          })}

          {hover !== null && (
            <g>
              <line x1={xFor(hover)} x2={xFor(hover)} y1={0} y2={innerH} stroke="#C0C4C9" strokeDasharray="3 3" />
              {series.map((s) => (
                <circle key={s.key} cx={xFor(hover)} cy={yFor(s.values[hover] ?? 0)} r={4.5} fill={s.color} stroke="#fff" strokeWidth={2} />
              ))}
            </g>
          )}

          <rect x={0} y={0} width={innerW} height={innerH} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
        </g>
      </svg>

      {hover !== null && (
        <Tooltip
          x={`${((pad.left + xFor(hover)) / width) * 100}%`}
          y="35%"
          alignEnd={hover > n / 2}
        >
          <p className="font-semibold text-ink">{longDate(dates[hover])}</p>
          {series.map((s) => (
            <p key={s.key} className="mt-1 flex items-center gap-1.5 text-ink-muted">
              <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="font-semibold tabular-nums text-ink">{NUM.format(s.values[hover] ?? 0)}</span>
              {s.label}
            </p>
          ))}
        </Tooltip>
      )}
    </div>
  );
}

function niceStep(max: number) {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(Math.max(1, raw)));
  const norm = raw / mag;
  return (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
}


/* ------------------------------------------------------------------ */
/* Lista de barras horizontales                                        */
/* ------------------------------------------------------------------ */

export function BarList({
  items,
  color,
  total,
  valueSuffix,
}: {
  items: { label: string; sub?: string; value: number; color?: string }[];
  color: string;
  /** Si se pasa, muestra el % sobre este total. */
  total?: number;
  valueSuffix?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const [hover, setHover] = useState<number | null>(null);
  return (
    <ul className="space-y-2.5">
      {items.map((item, i) => (
        <li
          key={`${item.label}-${item.sub ?? i}`}
          onMouseEnter={() => setHover(i)}
          onMouseLeave={() => setHover(null)}
          className="transition-opacity"
          style={{ opacity: hover !== null && hover !== i ? 0.5 : 1 }}
        >
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 truncate text-[13px] text-ink">
              {item.label}
              {item.sub && <span className="ml-1.5 text-[11px] text-ink-faint">{item.sub}</span>}
            </p>
            <p className="shrink-0 text-[13px] tabular-nums text-ink">
              <span className="font-semibold">{NUM.format(item.value)}</span>
              {valueSuffix && <span className="text-ink-faint"> {valueSuffix}</span>}
              {total !== undefined && <span className="ml-1.5 text-[11px] text-ink-faint">{pct(item.value, total, 0)}</span>}
            </p>
          </div>
          <div className="mt-1 h-2 w-full rounded-full bg-silver-100">
            <div
              className="h-full rounded-full transition-[width] duration-700 ease-out"
              style={{ width: `${Math.max(2, (item.value / max) * 100)}%`, backgroundColor: item.color ?? color }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* Barra dividida (dispositivos)                                       */
/* ------------------------------------------------------------------ */

export function SplitBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = Math.max(1, parts.reduce((a, p) => a + p.value, 0));
  return (
    <div>
      <div className="flex h-4 w-full gap-[2px] overflow-hidden rounded-full">
        {parts.map((p) => (
          <div key={p.label} className="h-full transition-[width] duration-700" style={{ width: `${(p.value / total) * 100}%`, backgroundColor: p.color }} />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        {parts.map((p) => (
          <div key={p.label} className="flex items-center gap-2 text-[13px]">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
            <span className="text-ink-muted">{p.label}</span>
            <span className="font-semibold tabular-nums text-ink">{pct(p.value, total, 0)}</span>
            <span className="text-[11px] tabular-nums text-ink-faint">{NUM.format(p.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
