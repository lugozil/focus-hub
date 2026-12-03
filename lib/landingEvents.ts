// Contrato compartido entre el rastreo de las landings (navegador),
// /api/event (servidor) y las consultas del dashboard.

export const LANDING_KEYS = ["performance", "studio"] as const;
export type LandingKey = (typeof LANDING_KEYS)[number];

/** Variante del formulario/pageview → landing del dashboard. */
export const VARIANTE_TO_LANDING: Record<string, LandingKey> = {
  "contacto-b": "performance",
  studio: "studio",
};

export const EVENT_TYPES = [
  "pageview",
  "scroll",
  "cta_click",
  "form_start",
  "form_field",
  /** Pasó del paso 1 (datos personales) al paso 2 (datos del negocio). */
  "form_step",
  "form_submit",
  "cita",
  "video_play",
  "video_progress",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export type TrackedEvent = {
  landing: LandingKey;
  session: string;
  type: EventType;
  name?: string;
  detail?: string;
  value?: number;
  device?: "movil" | "escritorio";
  source?: string;
};

export type FormField = {
  /** id del campo en el formulario. */
  id: string;
  /** Nombre que se muestra en el dashboard. Varios ids pueden compartir nombre. */
  label: string;
  /** Paso del formulario en el que aparece. */
  step: 1 | 2;
  /** Si se indica, el campo solo existe en esas landings. */
  landings?: LandingKey[];
};

/** Campos rastreados, en el orden en que aparecen en el formulario. */
export const FORM_FIELDS: FormField[] = [
  { id: "nombre", label: "Nombre y apellido", step: 1 },
  { id: "apellido", label: "Nombre y apellido", step: 1 },
  { id: "email", label: "Correo electrónico", step: 1 },
  { id: "telefono", label: "Teléfono", step: 1 },
  { id: "dealership", label: "Nombre del dealership", step: 2 },
  { id: "ubicacion", label: "Ubicación del dealership", step: 2, landings: ["performance"] },
  { id: "cargo", label: "Cargo", step: 2 },
  { id: "carrosPorMes", label: "Carros al mes", step: 2 },
  { id: "servicios", label: "Servicios de interés", step: 2, landings: ["studio"] },
];

/** Grupo de quienes llegaron al paso 2 pero se fueron sin tocar ningún campo. */
export const STEP2_GATE = "Al entrar al paso 2";

/** Nombres de campo (sin repetir) de un paso, para una landing, en orden. */
export function fieldLabels(landing: LandingKey, step: 1 | 2): string[] {
  const labels = FORM_FIELDS.filter((f) => f.step === step && (!f.landings || f.landings.includes(landing))).map((f) => f.label);
  return [...new Set(labels)];
}

export const TIMEZONE = "America/Puerto_Rico";
