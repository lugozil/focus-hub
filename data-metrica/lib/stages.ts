// Etapas del pipeline de GHL: la configuración las nombra como las ve el equipo
// («Application Meeting») y aquí se traducen a los IDs de las oportunidades.

import type { GhlMapping } from "../config/ghl-mapping.ts";

export type PipelineInfo = { id: string; name: string; stages: { id: string; name: string }[] };

/** names = etapas configuradas con su nombre real; laterNames = posteriores que también cuentan. */
export type StageSet = { ids: string[]; names: string[]; laterNames: string[] };

export type StageResolution = {
  /** Pipeline configurado, si se encontró. */
  pipeline: { id: string; name: string } | null;
  mql: StageSet;
  booked: StageSet;
  attended: StageSet;
  warnings: string[];
};

/** Compara nombres sin mayúsculas, tildes, signos ni letras dobles: «Aplication» = «Application». */
export const looseKey = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/(.)\1+/g, "$1");

const sameRef = (ref: string, item: { id: string; name: string }) => ref === item.id || looseKey(ref) === looseKey(item.name);
const names = (list: { name: string }[]) => list.map((x) => `«${x.name}»`).join(", ");

export function resolveStages(pipelines: PipelineInfo[], m: GhlMapping): StageResolution {
  const warnings: string[] = [];
  const pipeline = m.pipeline ? (pipelines.find((p) => sameRef(m.pipeline!, p)) ?? null) : null;
  if (m.pipeline && !pipeline) {
    warnings.push(`No encontré el pipeline «${m.pipeline}» en GoHighLevel (hay: ${names(pipelines) || "ninguno"}). Las etapas se buscaron en todos.`);
  }
  const scope = pipeline ? [pipeline] : pipelines;

  // Una misma etapa puede servir a varias reglas: se avisa una sola vez por nombre.
  const missing = new Map<string, string[]>();
  const find = (refs: string[], what: string) =>
    refs.flatMap((ref) => {
      for (const p of scope) {
        const index = p.stages.findIndex((s) => sameRef(ref, s));
        if (index >= 0) return [{ p, index }];
      }
      missing.set(ref, [...(missing.get(ref) ?? []), what]);
      return [];
    });

  const set = (hits: { p: PipelineInfo; index: number }[]): StageSet => {
    const out: StageSet = { ids: [], names: [], laterNames: [] };
    for (const { p, index } of hits) {
      const own = p.stages[index];
      if (!out.ids.includes(own.id)) out.ids.push(own.id);
      out.names.push(own.name);
    }
    if (m.includeLaterStages) {
      for (const { p, index } of hits) {
        for (const s of p.stages.slice(index + 1)) {
          if (out.ids.includes(s.id) || m.excludeStages.some((ref) => sameRef(ref, s))) continue;
          out.ids.push(s.id);
          out.laterNames.push(s.name);
        }
      }
    }
    return out;
  };

  const result = {
    pipeline: pipeline && { id: pipeline.id, name: pipeline.name },
    mql: set(find(m.mqlStages, "calificado")),
    booked: set(find(m.bookedStages, "llamada agendada")),
    attended: set(find(m.attendedStages, "asistencia")),
    warnings,
  };
  for (const [ref, uses] of missing) {
    warnings.push(
      `No encontré la etapa «${ref}» (${uses.join(" y ")}) en ${pipeline ? `el pipeline «${pipeline.name}» (etapas: ${names(pipeline.stages)})` : "los pipelines de GoHighLevel"}. Revisa el nombre.`
    );
  }
  return result;
}

/** Si no se pudieron leer los pipelines: los valores configurados se usan como IDs. */
export function unresolvedStages(m: GhlMapping, warning: string): StageResolution {
  return {
    pipeline: null,
    mql: { ids: [...m.mqlStages], names: [], laterNames: [] },
    booked: { ids: [...m.bookedStages], names: [], laterNames: [] },
    attended: { ids: [...m.attendedStages], names: [], laterNames: [] },
    warnings: [warning],
  };
}
