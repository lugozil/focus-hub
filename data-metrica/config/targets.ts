// Metas del trimestre Q1 2027 (1 ene – 31 mar). Las de suma se prorratean al
// largo del rango elegido; las de umbral se comparan directo.

export const QUARTER = { label: "Q1 2027", since: "2027-01-01", until: "2027-03-31", days: 90 } as const;

export type TargetDef =
  | { kind: "sum"; value: number }
  | { kind: "max"; value: number } // el valor debe quedar por debajo (costos)
  | { kind: "min"; value: number }; // el valor debe llegar al menos a esto (tasas)

export const TARGETS: Partial<Record<"inv" | "leads" | "cpl" | "cvr" | "mql" | "cpql", TargetDef>> = {
  inv: { kind: "sum", value: 4500 },
  leads: { kind: "sum", value: 30 },
  cpl: { kind: "max", value: 150 },
  cvr: { kind: "min", value: 1.5 },
  mql: { kind: "sum", value: 12 },
  cpql: { kind: "max", value: 375 },
};

/** Umbrales para las insignias de «Piezas ganadoras» (evitan premiar ruido). */
export const WINNER_RULES = {
  minLeadsForCpl: 2,
  minImpressionsForCtr: 1000,
  minMql: 1,
  maxCards: 6,
} as const;
