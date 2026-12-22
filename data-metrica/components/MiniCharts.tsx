"use client";

// Gráficos pequeños para leer de un vistazo: línea de tendencia (sparkline),
// barras horizontales con base en cero y pasos de un recorrido.
// Una sola serie por gráfico (un color); el estado bueno/malo va siempre con
// ícono y texto, nunca solo con color.

import { useState } from "react";
import { Icon } from "./ui";

const INK = "#3D3D3D";

/** Línea de tendencia con base en cero. Al pasar el cursor muestra el valor de cada punto. */
export function Sparkline({
  values,
  labels,
  format,
  caption,
  color = INK,
  height = 44,
}: {
  values: (number | null)[];
  labels: string[];
  format: (v: number | null) => string;
  caption: string;
  color?: string;
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const n = values.length;
  const nums = values.filter((v): v is number => v !== null);
  if (n < 2 || nums.length < 2) return <p className="mt-3 text-[11px] text-ink-faint">Sin suficientes puntos para la tendencia.</p>;

  const max = Math.max(...nums, 0) || 1;
  const x = (i: number) => (i / (n - 1)) * 100;
  const y = (v: number) => 92 - (v / max) * 84;
  let line = "";
  let open = false;
  values.forEach((v, i) => {
    if (v === null) {
      open = false;
      return;
    }
    line += `${open ? "L" : "M"}${x(i).toFixed(2)},${y(v).toFixed(2)}`;
    open = true;
  });
  const first = values.findIndex((v) => v !== null);
  const last = n - 1 - [...values].reverse().findIndex((v) => v !== null);
  const area = `${line}L${x(last).toFixed(2)},92L${x(first).toFixed(2)},92Z`;
  const shown = hover ?? last;

  function onPointer(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - rect.left) / rect.width) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  }

  return (
    <div className="mt-3">
      <div className="relative touch-none" style={{ height }} onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => setHover(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height={height} className="block overflow-visible" aria-hidden="true">
          <line x1={0} x2={100} y1={92} y2={92} stroke="#E8EAEC" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <path d={area} fill={color} opacity={0.07} />
          <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={92} stroke="#C0C4C9" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
        </svg>
        {values[shown] !== null && (
          <span
            className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white"
            style={{ left: `${x(shown)}%`, top: `${(y(values[shown]!) / 100) * height}px`, backgroundColor: color }}
          />
        )}
      </div>
      <p className="mt-1.5 truncate text-[11px] text-ink-faint" aria-live="polite">
        {hover === null ? (
          caption
        ) : (
          <>
            {labels[hover]}: <span className="font-semibold tabular-nums text-ink-soft">{format(values[hover])}</span>
          </>
        )}
      </p>
    </div>
  );
}

export type BarRow = {
  key: string;
  label: string;
  hint?: string;
  value: number | null;
  display: string;
  /** Texto extra a la derecha del valor (p. ej. «12 leads»). */
  aside?: string;
  target?: { value: number; label: string; met: boolean | null };
};

/** Barras horizontales con base en cero, el valor escrito al lado y, si hay, la marca de la meta. */
export function BarList({ rows, color = INK, max: maxOverride }: { rows: BarRow[]; color?: string; max?: number }) {
  const max = maxOverride ?? (Math.max(0, ...rows.flatMap((r) => [r.value ?? 0, r.target?.value ?? 0])) * 1.08 || 1);
  return (
    <ul className="space-y-4">
      {rows.map((r) => {
        const pct = r.value === null ? 0 : Math.min(100, (r.value / max) * 100);
        const targetPct = r.target ? Math.min(100, (r.target.value / max) * 100) : null;
        return (
          <li key={r.key}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <p className="min-w-0 text-[13px] font-medium text-ink">
                {r.label}
                {r.hint && <span className="ml-1.5 text-[12px] font-normal text-ink-faint">{r.hint}</span>}
              </p>
              <p className="flex shrink-0 items-center gap-1.5 text-[14px] font-semibold tabular-nums text-ink">
                {r.target && r.target.met !== null && (
                  <span className={r.target.met ? "text-good" : "text-bad"} title={r.target.met ? "Cumple la meta" : "No cumple la meta"}>
                    <Icon name={r.target.met ? "check" : "warn"} size={13} stroke={2.6} />
                  </span>
                )}
                {r.display}
                {r.aside && <span className="text-[12px] font-normal text-ink-faint">{r.aside}</span>}
              </p>
            </div>
            <div className="relative h-3 w-full rounded-[4px] bg-silver-100" title={`${r.label}: ${r.display}${r.target ? ` · ${r.target.label}` : ""}`}>
              {r.value !== null && r.value > 0 && (
                <div className="h-full rounded-[4px] transition-[width] duration-700" style={{ width: `${Math.max(1.5, pct)}%`, backgroundColor: color }} />
              )}
              {targetPct !== null && (
                <span className="absolute -top-1 h-5 w-0.5 rounded-full bg-ink" style={{ left: `calc(${targetPct}% - 1px)` }} aria-hidden="true" />
              )}
            </div>
            {r.target && <p className="mt-1 text-[11px] text-ink-faint">{r.target.label}</p>}
          </li>
        );
      })}
    </ul>
  );
}

export type Step = { key: string; label: string; value: string; hint?: string };
export type StepRate = { value: string; text: string };

/**
 * Recorrido en pasos (impresiones → clics → visitas → leads). No dibuja barras
 * proporcionales: entre un paso y otro hay órdenes de magnitud de diferencia y
 * se leería mal; en su lugar, la tasa de paso va escrita en la flecha.
 */
export function Journey({ steps, rates }: { steps: Step[]; rates: StepRate[] }) {
  return (
    <ol className="flex flex-col gap-2 md:flex-row md:items-stretch md:gap-0">
      {steps.map((s, i) => (
        <li key={s.key} className="flex flex-col md:flex-1 md:flex-row md:items-stretch">
          <div className={`flex-1 rounded-xl border px-4 py-3.5 ${i === steps.length - 1 ? "border-ink bg-ink text-white" : "border-silver-200 bg-silver-50"}`}>
            <p className={`text-[12px] font-medium ${i === steps.length - 1 ? "text-white/75" : "text-ink-muted"}`}>{s.label}</p>
            <p className="mt-1 text-[24px] font-bold leading-none tracking-[-0.02em] tabular-nums">{s.value}</p>
            {s.hint && <p className={`mt-1.5 text-[11px] leading-snug ${i === steps.length - 1 ? "text-white/70" : "text-ink-faint"}`}>{s.hint}</p>}
          </div>
          {rates[i] && (
            <div className="flex items-center justify-center py-1 md:w-[92px] md:shrink-0 md:flex-col md:px-1.5 md:py-0">
              <span className="text-silver-500 md:hidden">
                <Icon name="down" size={16} />
              </span>
              <span className="hidden text-silver-500 md:block">
                <Icon name="right" size={18} />
              </span>
              <p className="ml-2 text-center text-[11px] leading-tight text-ink-muted md:ml-0 md:mt-1">
                <span className="block text-[13px] font-semibold tabular-nums text-ink">{rates[i].value}</span>
                {rates[i].text}
              </p>
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
