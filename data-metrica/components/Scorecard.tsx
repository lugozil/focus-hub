"use client";

import { KPI_DEFS, deltaPct, deltaTone, targetStatus, type KpiDef, type KpiKey, type TargetInfo } from "@/lib/metrics.ts";
import type { Format } from "./format";
import { DASH } from "./format";
import { Delta, EYEBROW, Icon, InfoTip } from "./ui";

export type KpiSnapshot = {
  value: number | null;
  prev: number | null;
  target: TargetInfo | null;
  /** Alcance sumado por campañas (aproximado). */
  approx?: boolean;
  note?: string;
  /** Si falta la fuente de datos de esta métrica, qué hay que conectar. */
  missing?: string;
};

function TargetMeter({ def, snap, fmt }: { def: KpiDef; snap: KpiSnapshot; fmt: Format }) {
  const t = snap.target;
  if (!t) return <div className="min-h-[34px]" />;
  const status = targetStatus(def.key, snap.value, t);
  const targetText = fmt.kpi(def.key, t.value);

  if (t.kind === "sum") {
    const pct = status.ratio === null ? null : Math.round(status.ratio * 100);
    const over = def.key === "inv" && status.ratio !== null && status.ratio > 1.05;
    const fill = status.met ? "bg-good" : over ? "bg-[#d28e05]" : "bg-ink";
    return (
      <div className="min-h-[34px]">
        <div className="h-1.5 w-full rounded-full bg-silver-100" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? 0} aria-label={`Avance a la meta: ${pct ?? 0}%`}>
          <div className={`h-full rounded-full transition-[width] duration-700 ${fill}`} style={{ width: `${Math.min(100, Math.max(pct ?? 0, pct ? 2 : 0))}%` }} />
        </div>
        <p className="mt-1.5 flex items-center gap-1 text-[11px] leading-tight text-ink-muted">
          {status.met && (
            <span className="text-good">
              <Icon name="check" size={11} stroke={3} />
            </span>
          )}
          <span>
            <span className="font-semibold text-ink-soft">{pct === null ? DASH : `${pct}%`}</span> de {targetText} · {t.label}
          </span>
        </p>
      </div>
    );
  }

  // Umbral: regla de 0 a un poco más que el mayor entre el valor y la meta, con la marca de la meta.
  const max = Math.max(t.value, snap.value ?? 0) * 1.15 || 1;
  const valuePct = snap.value === null ? 0 : (snap.value / max) * 100;
  const targetPct = (t.value / max) * 100;
  const symbol = t.kind === "max" ? "<" : "≥";
  return (
    <div className="min-h-[34px]">
      <div className="relative h-1.5 w-full rounded-full bg-silver-100">
        {snap.value !== null && (
          <div className={`h-full rounded-full transition-[width] duration-700 ${status.met ? "bg-good" : "bg-bad"}`} style={{ width: `${Math.max(2, valuePct)}%` }} />
        )}
        <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-ink" style={{ left: `calc(${targetPct}% - 1px)` }} aria-hidden="true" />
      </div>
      <p className="mt-1.5 flex items-center gap-1 text-[11px] leading-tight text-ink-muted">
        {status.met !== null && (
          <span className={status.met ? "text-good" : "text-bad"}>
            <Icon name={status.met ? "check" : "warn"} size={11} stroke={2.6} />
          </span>
        )}
        <span>
          Meta {symbol} {targetText}
          {status.met !== null && <span className={`font-semibold ${status.met ? "text-good-text" : "text-bad-text"}`}> · {status.met ? "Cumple" : "No cumple"}</span>}
        </span>
      </p>
    </div>
  );
}

export function KpiCard({ def, snap, fmt, compareOn }: { def: KpiDef; snap: KpiSnapshot; fmt: Format; compareOn: boolean }) {
  const delta = compareOn ? deltaPct(snap.value, snap.prev) : null;
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-silver-200 bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={`${EYEBROW} text-ink-faint`}>{def.abbr}</p>
          <p className="mt-0.5 text-[13px] font-semibold leading-snug text-ink">{def.label}</p>
        </div>
        <InfoTip label={`Fórmula de ${def.label}`} align="right">
          <span className="block font-semibold text-ink">{def.abbr}</span>
          <span className="mt-0.5 block">{def.formula}</span>
          {snap.approx && <span className="mt-1 block text-ink-faint">≈ Suma del alcance de cada campaña: una persona que vio dos campañas cuenta dos veces.</span>}
        </InfoTip>
      </div>
      <p className="mt-3 text-[28px] font-bold leading-none tracking-[-0.03em] text-ink">
        {snap.approx && snap.value !== null && <span className="mr-0.5 text-ink-faint">≈</span>}
        {fmt.kpi(def.key, snap.value)}
      </p>
      <div className="mt-2 flex min-h-[18px] flex-wrap items-center gap-x-1.5 text-[12px] text-ink-muted">
        {snap.missing ? (
          <span className="inline-flex items-center gap-1 text-warn-text">
            <Icon name="warn" size={12} />
            {snap.missing}
          </span>
        ) : compareOn ? (
          <>
            <Delta delta={delta} tone={deltaTone(def.key, delta)} />
            <span className="text-ink-faint">vs. {fmt.kpi(def.key, snap.prev)}</span>
          </>
        ) : (
          <span className="text-ink-faint">Sin comparación</span>
        )}
      </div>
      {snap.note && <p className="mt-1 text-[11px] leading-snug text-ink-faint">{snap.note}</p>}
      {!snap.missing && (
        <div className="mt-auto pt-4">
          <TargetMeter def={def} snap={snap} fmt={fmt} />
        </div>
      )}
    </article>
  );
}

export function Scorecard({ snaps, fmt, compareOn }: { snaps: Record<KpiKey, KpiSnapshot>; fmt: Format; compareOn: boolean }) {
  const block = (n: 1 | 2) => KPI_DEFS.filter((d) => d.block === n);
  return (
    <div className="space-y-6">
      <div>
        <p className={`${EYEBROW} mb-3 text-ink-faint`}>Bloque 1 · Inversión y rendimiento publicitario</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {block(1).map((d) => (
            <KpiCard key={d.key} def={d} snap={snaps[d.key]} fmt={fmt} compareOn={compareOn} />
          ))}
        </div>
      </div>
      <div>
        <p className={`${EYEBROW} mb-3 text-ink-faint`}>Bloque 2 · Calidad del lead y rendimiento comercial (pre-venta)</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {block(2).map((d) => (
            <KpiCard key={d.key} def={d} snap={snaps[d.key]} fmt={fmt} compareOn={compareOn} />
          ))}
        </div>
      </div>
    </div>
  );
}
