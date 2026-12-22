"use client";

// Lectura de metas en lenguaje simple. Las metas de volumen (leads, MQL) no se
// marcan en rojo mientras el período sigue en curso: se muestran «En curso».

import { targetStatus, type KpiKey } from "@/lib/metrics.ts";
import type { Format } from "./format";
import type { KpiSnapshot } from "./snapshot";
import { Icon, type IconName } from "./ui";

export type GoalTone = "good" | "bad" | "pending" | "neutral";

export type Goal = {
  tone: GoalTone;
  /** Veredicto corto: «Cumple», «En curso»… */
  verdict: string;
  /** Qué meta es, en palabras: «33 de 30» / «Meta: menos de $150». */
  detail: string;
  /** Valor / meta (para la barra). */
  ratio: number | null;
  kind: "sum" | "max" | "min";
  targetValue: number;
  targetText: string;
  /** De dónde sale la meta: «meta Q1» o «meta Q1 prorrateada a 30 días». */
  scope: string;
};

export function goalFor(key: KpiKey, snap: KpiSnapshot, fmt: Format, periodOpen: boolean): Goal | null {
  const t = snap.target;
  if (!t || snap.value === null || snap.missing) return null;
  const st = targetStatus(key, snap.value, t);
  const targetText = fmt.kpi(key, t.value);
  const pct = st.ratio === null ? null : Math.round(st.ratio * 100);
  const scope = t.label.charAt(0).toLowerCase() + t.label.slice(1);
  if (t.kind === "sum") {
    if (key === "inv") {
      return { tone: "neutral", verdict: `${pct ?? 0}% del presupuesto`, detail: `${fmt.kpi(key, snap.value)} de ${targetText}`, ratio: st.ratio, kind: "sum", targetValue: t.value, targetText, scope };
    }
    if (st.met) return { tone: "good", verdict: "Meta cumplida", detail: `${fmt.kpi(key, snap.value)} de ${targetText}`, ratio: st.ratio, kind: "sum", targetValue: t.value, targetText, scope };
    return {
      tone: periodOpen ? "pending" : "bad",
      verdict: periodOpen ? "En curso" : "No se alcanzó",
      detail: `${fmt.kpi(key, snap.value)} de ${targetText} (${pct ?? 0}%)`,
      ratio: st.ratio,
      kind: "sum",
      targetValue: t.value,
      targetText,
      scope,
    };
  }
  const words = t.kind === "max" ? "menos de" : "al menos";
  return { tone: st.met ? "good" : "bad", verdict: st.met ? "Cumple" : "No cumple", detail: `Meta: ${words} ${targetText}`, ratio: st.ratio, kind: t.kind, targetValue: t.value, targetText, scope };
}

const TONE: Record<GoalTone, { text: string; bg: string; icon: IconName | null }> = {
  good: { text: "text-good-text", bg: "bg-good-bg", icon: "check" },
  bad: { text: "text-bad-text", bg: "bg-bad-bg", icon: "warn" },
  pending: { text: "text-ink-soft", bg: "bg-silver-100", icon: "clock" },
  neutral: { text: "text-ink-soft", bg: "bg-silver-100", icon: null },
};

/** Píldora con ícono + texto (el color nunca va solo). */
export function GoalPill({ goal, label }: { goal: Goal; label?: string }) {
  const t = TONE[goal.tone];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${t.bg} ${t.text}`}>
      {t.icon && <Icon name={t.icon} size={11} stroke={2.8} />}
      {label ? `${label}: ${goal.verdict.toLowerCase()}` : goal.verdict}
    </span>
  );
}

/** Barra de avance (metas de volumen) o regla con la marca de la meta (umbrales). */
export function GoalMeter({ goal, value }: { goal: Goal; value: number | null }) {
  if (goal.kind === "sum") {
    const pct = goal.ratio === null ? 0 : Math.round(goal.ratio * 100);
    const fill = goal.tone === "good" ? "bg-good" : goal.tone === "neutral" && pct > 105 ? "bg-[#d28e05]" : "bg-ink";
    return (
      <div className="h-1.5 w-full rounded-full bg-silver-100" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)} aria-label={`Avance a la meta: ${pct}%`}>
        <div className={`h-full rounded-full transition-[width] duration-700 ${fill}`} style={{ width: `${Math.min(100, Math.max(pct, pct ? 2 : 0))}%` }} />
      </div>
    );
  }
  const max = Math.max(goal.targetValue, value ?? 0) * 1.15 || 1;
  const valuePct = value === null ? 0 : (value / max) * 100;
  const targetPct = (goal.targetValue / max) * 100;
  return (
    <div className="relative h-1.5 w-full rounded-full bg-silver-100" aria-hidden="true">
      {value !== null && <div className={`h-full rounded-full transition-[width] duration-700 ${goal.tone === "good" ? "bg-good" : "bg-bad"}`} style={{ width: `${Math.max(2, valuePct)}%` }} />}
      {<span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-ink" style={{ left: `calc(${targetPct}% - 1px)` }} />}
    </div>
  );
}
