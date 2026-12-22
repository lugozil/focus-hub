"use client";

// Explicación de cada métrica para el ícono ⓘ: qué es, cómo se calcula, de
// dónde sale y, en las de calidad, cuándo cuenta un lead (la regla real de GHL).

import { KPI, type KpiKey } from "@/lib/metrics.ts";
import type { QualityRules } from "@/lib/types.ts";
import { InfoTip } from "./ui";

/** Qué regla de GoHighLevel decide esta métrica (null si no depende de una). */
export function ruleFor(k: KpiKey, rules: QualityRules | undefined): { label: string; text: string } | null {
  if (!rules) return null;
  if (k === "mql" || k === "mqlRate" || k === "cpql") {
    return {
      label: "Cuándo un lead cuenta como calificado",
      text: rules.mql ? `Cuando el lead ${rules.mql} en GoHighLevel.` : "Todavía no está definido: falta elegir la etiqueta o la etapa del pipeline que marca a un lead como calificado.",
    };
  }
  if (k === "cpca") return { label: "Cuándo cuenta una llamada agendada", text: `Cuando el lead ${rules.booked}.` };
  if (k === "cpa") return { label: "Cuándo cuenta una asistencia", text: `Cuando el lead ${rules.attended}.` };
  return null;
}

/** Texto corto bajo el nombre: para calificados, la regla concreta en vez de una frase genérica. */
export function helpFor(k: KpiKey, rules: QualityRules | undefined) {
  if (k === "mql" && rules?.mql) return `Leads que en GoHighLevel ${rules.mql.replace(/\btiene\b/g, "tienen").replace(/\bestá\b/g, "están")}.`;
  return KPI[k].help;
}

export function KpiInfo({ k, rules, approx, align = "left" }: { k: KpiKey; rules: QualityRules | undefined; approx?: boolean; align?: "left" | "right" }) {
  const def = KPI[k];
  const rule = ruleFor(k, rules);
  const row = (title: string, body: React.ReactNode) => (
    <span className="mt-2 block first:mt-0">
      <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-faint">{title}</span>
      <span className="mt-0.5 block">{body}</span>
    </span>
  );
  return (
    <InfoTip label={`Qué es ${def.label}`} align={align} wide>
      {row("Qué es", KPI[k].help)}
      {row("Cómo se calcula", def.formula)}
      {row("De dónde sale", def.source)}
      {rule && row(rule.label, rule.text)}
      {approx && row("Aproximado", "Suma del alcance de cada campaña: una persona que vio dos campañas cuenta dos veces.")}
    </InfoTip>
  );
}
