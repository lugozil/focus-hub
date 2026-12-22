import type { TargetInfo } from "@/lib/metrics.ts";

/** Lo que muestra cada métrica: valor, período anterior y meta. */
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
