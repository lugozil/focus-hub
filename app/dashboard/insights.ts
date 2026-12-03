// Lógica del dashboard (sin interfaz): convierte los conteos en el embudo,
// el detalle del formulario y las sugerencias. Todo son funciones puras.

import { STEP2_GATE, fieldLabels } from "@/lib/landingEvents";
import { per10, per100 } from "./format";
import type { DayRow, FormLeak, LandingKey } from "./types";

export const LANDINGS: { key: LandingKey; label: string; color: string }[] = [
  { key: "performance", label: "Performance", color: "#2a78d6" },
  { key: "studio", label: "Studio", color: "#eb6834" },
];
export const landingMeta = (key: LandingKey) => LANDINGS.find((l) => l.key === key)!;

/** Con menos visitas que esto no se da ninguna sugerencia. */
export const MIN_VISITS_FOR_ADVICE = 50;
/** Con menos visitas que esto se avisa de que los porcentajes son solo una pista. */
export const LOW_DATA_VISITS = 100;

/* ------------------------------------------------------------------ */
/* Totales                                                             */
/* ------------------------------------------------------------------ */

export type Totals = Omit<DayRow, "fecha" | "landing">;
export type MetricKey = keyof Totals;

const EMPTY: Totals = {
  visitas: 0, scroll50: 0, ctaClicks: 0, formInicio: 0, paso2: 0, formCompleto: 0, citas: 0, movil: 0,
};

/**
 * Suma las filas y deja el camino del formulario sin huecos: quien agendó
 * también envió, quien envió también vio el paso 2, y quien vio el paso 2
 * también empezó (si un evento no llegó, el siguiente lo corrige).
 */
export function sumRows(rows: DayRow[]): Totals {
  const t = rows.reduce<Totals>((acc, r) => {
    (Object.keys(EMPTY) as MetricKey[]).forEach((k) => (acc[k] += r[k]));
    return acc;
  }, { ...EMPTY });
  t.formCompleto = Math.max(t.formCompleto, t.citas);
  t.paso2 = Math.max(t.paso2, t.formCompleto);
  t.formInicio = Math.max(t.formInicio, t.paso2);
  return t;
}

/* ------------------------------------------------------------------ */
/* El camino de la gente                                               */
/* ------------------------------------------------------------------ */

const FUNNEL_STEPS: { key: MetricKey; label: string }[] = [
  { key: "visitas", label: "Entraron a la página" },
  { key: "scroll50", label: "Leyeron hasta la mitad" },
  { key: "formInicio", label: "Empezaron el formulario" },
  { key: "formCompleto", label: "Enviaron sus datos" },
  { key: "citas", label: "Agendaron su cita" },
];

export type FunnelRow = {
  key: MetricKey;
  label: string;
  value: number;
  /** Parte de las visitas (0 a 1). */
  share: number;
  /** Cuántos se pierden respecto al paso anterior. */
  lost: number;
  /** Parte del paso anterior que llega a este (0 a 1). */
  rate: number;
  /** Es el paso donde se pierde la mayor parte de la gente. */
  biggestLeak: boolean;
};

export function buildFunnel(t: Totals): FunnelRow[] {
  const rows = FUNNEL_STEPS.map((s, i): FunnelRow => {
    const value = t[s.key];
    const prev = i ? t[FUNNEL_STEPS[i - 1].key] : value;
    return {
      key: s.key,
      label: s.label,
      value,
      share: t.visitas > 0 ? Math.min(1, value / t.visitas) : 0,
      lost: Math.max(0, prev - value),
      rate: prev > 0 ? Math.min(1, value / prev) : 0,
      biggestLeak: false,
    };
  });
  // El freno es el paso con menor proporción que avanza (con base suficiente para no leer ruido).
  let worst = -1;
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1].value;
    if (prev < 5 || rows[i].rate >= 0.9) continue;
    if (worst < 0 || rows[i].rate < rows[worst].rate) worst = i;
  }
  if (worst >= 0) rows[worst].biggestLeak = true;
  return rows;
}

/* ------------------------------------------------------------------ */
/* El formulario                                                       */
/* ------------------------------------------------------------------ */

export type LeakRow = { step: 1 | 2; campo: string; count: number };

export type FormStats = {
  started: number;
  step2: number;
  sent: number;
  booked: number;
  /** Enviaron sus datos pero no agendaron. */
  noBooking: number;
  /** Empezaron y se fueron sin enviar, según dónde se quedaron. */
  left: number;
  step1Left: number;
  step2Left: number;
  rows: LeakRow[];
  /** El campo donde más se van, solo si es claro (único y con 2 o más personas). */
  worst: LeakRow | null;
};

export function buildForm(landing: LandingKey, t: Totals, leaks: FormLeak[]): FormStats {
  const count = new Map(leaks.filter((l) => l.landing === landing).map((l) => [l.campo, l.count]));
  const row = (step: 1 | 2) => (campo: string): LeakRow => ({ step, campo, count: count.get(campo) ?? 0 });
  const rows = [
    ...fieldLabels(landing, 1).map(row(1)),
    row(2)(STEP2_GATE),
    ...fieldLabels(landing, 2).map(row(2)),
  ];
  const max = Math.max(0, ...rows.map((r) => r.count));
  const top = rows.filter((r) => r.count === max);
  const sumStep = (step: 1 | 2) => rows.filter((r) => r.step === step).reduce((a, r) => a + r.count, 0);

  return {
    started: t.formInicio,
    step2: t.paso2,
    sent: t.formCompleto,
    booked: t.citas,
    noBooking: Math.max(0, t.formCompleto - t.citas),
    left: sumStep(1) + sumStep(2),
    step1Left: sumStep(1),
    step2Left: sumStep(2),
    rows,
    worst: max >= 2 && top.length === 1 ? top[0] : null,
  };
}

/* ------------------------------------------------------------------ */
/* Sugerencias                                                         */
/* ------------------------------------------------------------------ */

export type Level = "alta" | "media" | "info" | "bien";
export type SuggestionIcon = "page" | "click" | "form" | "steps" | "calendar" | "video" | "phone";

export type Suggestion = {
  id: string;
  landing: LandingKey;
  level: Level;
  icon: SuggestionIcon;
  title: string;
  /** La cifra que sostiene la sugerencia, lista para mostrarse en grande. */
  metric: {
    value: string;
    unit: string;
    text: string;
    /** Parte (0 a 1) para dibujar la barra. */
    share?: number;
    detail?: string;
  };
  /** Dato extra, p. ej. el campo donde más se van. */
  note?: string;
  /** Acciones concretas a probar, cortas. */
  tips: string[];
};

const LEVEL_RANK: Record<Level, number> = { alta: 0, media: 1, info: 2, bien: 3 };
export const MAX_SUGGESTIONS = 5;
export const MAX_WORKING = 2;

/** Qué probar según el campo donde más se van. */
const FIELD_TIPS: Record<string, string> = {
  "Nombre y apellido": "Digan arriba del formulario que toma solo 2 minutos.",
  "Correo electrónico": "Expliquen para qué se pide el correo («para confirmar tu cita»).",
  "Teléfono": "Expliquen para qué se pide el teléfono («te llamamos para confirmar tu cita»).",
  [STEP2_GATE]: "Pidan menos datos en el paso 2 y el resto durante la llamada.",
  "Nombre del dealership": "Dejen el paso 2 lo más corto posible: pidan solo lo básico.",
  "Ubicación del dealership": "Hagan la dirección opcional o pidan solo la ciudad.",
  "Cargo": "Revisen que las opciones se entiendan y que «Otro» funcione bien.",
  "Carros al mes": "Digan que la pregunta es solo para preparar la llamada.",
  "Servicios de interés": "Muestren las opciones como casillas visibles en vez de un menú desplegable.",
};
const DEFAULT_FORM_TIP = "Acorten el formulario: pidan solo lo imprescindible y el resto en la llamada.";

export type SuggestionInput = {
  keys: LandingKey[];
  perLanding: Record<LandingKey, Totals>;
  leaks: FormLeak[];
  videos: { landing: LandingKey; titulo: string; plays: number }[];
};

export function buildSuggestions({ keys, perLanding, leaks, videos }: SuggestionInput): Suggestion[] {
  const out: Suggestion[] = [];

  for (const landing of keys) {
    const t = perLanding[landing];
    const V = t.visitas;
    if (V < MIN_VISITS_FOR_ADVICE) continue;
    const add = (s: Omit<Suggestion, "landing">) => out.push({ ...s, landing });

    // 1. Se van antes de leer la página.
    const read = t.scroll50 / V;
    if (read < 0.5) {
      add({
        id: "lectura",
        level: read < 0.35 ? "alta" : "media",
        icon: "page",
        title: "Muchos se van antes de llegar a la mitad de la página",
        metric: {
          value: per100(read),
          unit: "de cada 100",
          text: "visitantes llegan a la mitad de la página",
          share: read,
          detail: `${t.scroll50} de ${V} personas`,
        },
        tips: ["Pongan un título más claro arriba.", "Muestren el video desde el inicio.", "Revisen que cargue rápido en el celular."],
      });
    }

    // 2. Pocos empiezan el formulario.
    const start = t.formInicio / V;
    if (start < 0.05) {
      add({
        id: "inicio",
        level: start < 0.02 ? "alta" : "media",
        icon: "click",
        title: t.formInicio === 0 ? "Nadie empezó el formulario" : "Pocos empiezan el formulario",
        metric:
          t.formInicio === 0
            ? { value: "0", unit: `de ${V}`, text: "visitantes empezaron el formulario", share: 0 }
            : {
                value: per100(start),
                unit: "de cada 100",
                text: "visitantes empiezan el formulario",
                share: start,
                detail: `${t.formInicio} de ${V} personas`,
              },
        tips: ["Repitan el botón arriba y abajo.", "Revisen que lleve directo al formulario.", "Digan en una frase qué ganan al llenarlo."],
      });
    }

    // 3. Empiezan pero no terminan (o sí terminan).
    const form = buildForm(landing, t, leaks);
    if (form.started >= 5) {
      const done = form.sent / form.started;
      if (done < 0.5) {
        add({
          id: "termino",
          level: done < 0.3 ? "alta" : "media",
          icon: "form",
          title: "Empiezan el formulario pero muchos no lo terminan",
          metric: {
            value: per10(done),
            unit: "de cada 10",
            text: "personas que empiezan el formulario lo terminan",
            share: done,
            detail: `${form.sent} de ${form.started} personas`,
          },
          note: form.worst ? `Donde más se van: «${form.worst.campo}» (${form.worst.count} de ${form.left}).` : undefined,
          tips: [form.worst ? (FIELD_TIPS[form.worst.campo] ?? DEFAULT_FORM_TIP) : DEFAULT_FORM_TIP],
        });
      } else if (done >= 0.7) {
        add({
          id: "termino-bien",
          level: "bien",
          icon: "form",
          title: "El formulario funciona bien",
          metric: {
            value: per10(done),
            unit: "de cada 10",
            text: "personas que empiezan el formulario lo terminan",
            share: done,
            detail: `${form.sent} de ${form.started} personas`,
          },
          tips: ["No lo cambien: concéntrense en lograr que más gente lo empiece."],
        });
      }

      // 4. Se pierden contactos en el paso 2.
      if (form.step2Left >= 3 && form.step2Left >= form.step1Left) {
        add({
          id: "paso2",
          level: "media",
          icon: "steps",
          title: "Se pierden contactos en el paso 2",
          metric: {
            value: String(form.step2Left),
            unit: `de ${form.left}`,
            text: "personas que se fueron sin enviar lo hicieron en el paso 2",
            share: form.step2Left / form.left,
          },
          note: "Ya habían escrito su correo y teléfono, pero esos datos solo se guardan al final.",
          tips: ["Guarden el contacto al terminar el paso 1.", "Así pueden escribirles aunque no terminen."],
        });
      }
    }

    // 5. Dejan sus datos pero no agendan (o sí agendan).
    if (t.formCompleto >= 3) {
      const book = t.citas / t.formCompleto;
      const missing = t.formCompleto - t.citas;
      if (book < 0.5) {
        add({
          id: "cita",
          level: book < 0.3 ? "alta" : "media",
          icon: "calendar",
          title: "Dejan sus datos pero no agendan la cita",
          metric: {
            value: String(missing),
            unit: `de ${t.formCompleto}`,
            text: "personas que enviaron sus datos no agendaron cita",
            share: missing / t.formCompleto,
          },
          tips: ["Escríbanles o llámenlos el mismo día.", "Recuérdenles agendar: ya tenemos su contacto."],
        });
      } else if (book >= 0.8) {
        add({
          id: "cita-bien",
          level: "bien",
          icon: "calendar",
          title: "Quienes envían sus datos casi siempre agendan",
          metric: {
            value: String(t.citas),
            unit: `de ${t.formCompleto}`,
            text: "personas que enviaron sus datos agendaron su cita",
            share: book,
          },
          tips: ["El calendario funciona bien: no hace falta cambiarlo."],
        });
      }
    }

    // 6. Casi nadie reproduce el video.
    const video = videos.filter((v) => v.landing === landing).sort((a, b) => b.plays - a.plays)[0];
    if (video && video.plays / V < 0.1) {
      add({
        id: "video",
        level: "media",
        icon: "video",
        title: "Casi nadie le da play al video",
        metric: {
          value: per100(video.plays / V),
          unit: "de cada 100",
          text: `visitantes reproducen «${video.titulo}»`,
          share: video.plays / V,
          detail: `${video.plays} de ${V} personas`,
        },
        tips: ["Pongan una portada con una frase que invite a verlo.", "O prueben que arranque solo y sin sonido."],
      });
    }

    // 7. Mayoría desde el celular.
    if (t.movil / V >= 0.7) {
      add({
        id: "movil",
        level: "info",
        icon: "phone",
        title: "La mayoría entra desde el celular",
        metric: {
          value: per100(t.movil / V),
          unit: "de cada 100",
          text: "visitas son de celular",
          share: t.movil / V,
          detail: `${t.movil} de ${V} personas`,
        },
        tips: ["Revisen la landing y el formulario en un celular antes de cambiar otra cosa."],
      });
    }
  }

  const order = (s: Suggestion) => LEVEL_RANK[s.level] * 10 + LANDINGS.findIndex((l) => l.key === s.landing);
  const sorted = out.sort((a, b) => order(a) - order(b));
  // Lo que ya funciona tiene su propio tope, para que no lo desplace lo que hay que mejorar.
  return [
    ...sorted.filter((s) => s.level !== "bien").slice(0, MAX_SUGGESTIONS),
    ...sorted.filter((s) => s.level === "bien").slice(0, MAX_WORKING),
  ];
}
