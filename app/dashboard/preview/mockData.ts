// Datos FALSOS para visualizar el dashboard antes de conectar el backend.
// Se generan con una semilla fija para que el servidor y el navegador
// produzcan exactamente los mismos números (sin errores de hidratación).

import { STEP2_GATE, fieldLabels } from "@/lib/landingEvents";
import type { DashboardData, DayRow, FormLeak, LandingKey, LeadRow } from "../types";

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TODAY = new Date(2026, 9, 14);
export const TOTAL_DAYS = 90;

function isoDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Proporción de las visitas que llega a cada paso, por landing. */
const RATES: Record<LandingKey, { scroll50: number; cta: number; ini: number; paso2: number; comp: number; cita: number }> = {
  performance: { scroll50: 0.34, cta: 0.035, ini: 0.03, paso2: 0.021, comp: 0.013, cita: 0.011 },
  studio: { scroll50: 0.88, cta: 0.025, ini: 0.045, paso2: 0.03, comp: 0.011, cita: 0.009 },
};

function buildDays(): DayRow[] {
  const rand = mulberry32(20261014);
  const jitter = (spread: number) => 1 + (rand() - 0.5) * spread;
  const rows: DayRow[] = [];

  for (let i = TOTAL_DAYS - 1; i >= 0; i--) {
    const d = new Date(TODAY);
    d.setDate(d.getDate() - i);
    const weekday = d.getDay();
    const weekFactor = weekday === 0 ? 0.62 : weekday === 6 ? 0.74 : weekday === 2 || weekday === 3 ? 1.12 : 1;

    for (const landing of ["performance", "studio"] as const) {
      const base = landing === "performance" ? 52 : 40;
      const visitas = Math.round(base * weekFactor * jitter(0.5));
      const r = RATES[landing];
      const at = (rate: number, spread: number, cap: number) => Math.min(cap, Math.round(visitas * rate * jitter(spread)));

      const scroll50 = at(r.scroll50, 0.12, visitas);
      const ctaClicks = at(r.cta, 0.5, visitas);
      const formInicio = at(r.ini, 0.6, visitas);
      const paso2 = at(r.paso2, 0.7, formInicio);
      const formCompleto = at(r.comp, 0.9, paso2);
      const citas = at(r.cita, 1, formCompleto);

      rows.push({
        fecha: isoDate(d),
        landing,
        visitas,
        scroll50,
        ctaClicks,
        formInicio,
        paso2,
        formCompleto,
        citas,
        movil: Math.round(visitas * (landing === "performance" ? 0.8 : 0.78) * jitter(0.1)),
      });
    }
  }
  return rows;
}

export const DAYS = buildDays();

/** Reparto de los clics por botón (proporción del período). */
export const CTA_BUTTONS: Record<LandingKey, { label: string; ubicacion: string; share: number }[]> = {
  performance: [
    { label: "INICIAR MI APLICACION", ubicacion: "Hero, bajo el VSL", share: 0.5 },
    { label: "INICIAR MI APLICACION", ubicacion: "Bajo preguntas frecuentes", share: 0.3 },
    { label: "INICIAR MI APLICACION", ubicacion: "Bajo los testimonios", share: 0.2 },
  ],
  studio: [
    { label: "Quiero destacar mi marca", ubicacion: "Hero", share: 0.55 },
    { label: "Iniciar mi aplicación", ubicacion: "Bajo preguntas frecuentes", share: 0.45 },
  ],
};

/** Cuántos de los que se van a medias se quedan en cada campo (proporción). */
const LEAK_SHARE: Record<LandingKey, Record<string, number>> = {
  performance: {
    "Nombre y apellido": 0.08,
    "Correo electrónico": 0.06,
    "Teléfono": 0.1,
    [STEP2_GATE]: 0.26,
    "Nombre del dealership": 0.08,
    "Ubicación del dealership": 0.2,
    "Cargo": 0.1,
    "Carros al mes": 0.12,
  },
  studio: {
    "Nombre y apellido": 0.08,
    "Correo electrónico": 0.05,
    "Teléfono": 0.07,
    [STEP2_GATE]: 0.12,
    "Nombre del dealership": 0.06,
    "Cargo": 0.17,
    "Carros al mes": 0.08,
    "Servicios de interés": 0.37,
  },
};

export const VIDEOS: { landing: LandingKey; titulo: string; playRate: number; retencion: [number, number, number, number] }[] = [
  { landing: "performance", titulo: "VSL principal", playRate: 0.06, retencion: [0.78, 0.55, 0.38, 0.24] },
  { landing: "performance", titulo: "Testimonio · Voices", playRate: 0.03, retencion: [0.71, 0.49, 0.33, 0.21] },
];

export const SERVICIOS_STUDIO: { servicio: string; share: number }[] = [
  { servicio: "Producciones audiovisuales", share: 0.64 },
  { servicio: "Creación completa de contenido", share: 0.52 },
  { servicio: "Planificación de contenido", share: 0.41 },
];

export const FUENTES: { fuente: string; share: number }[] = [
  { fuente: "Facebook", share: 0.78 },
  { fuente: "Directo", share: 0.18 },
  { fuente: "Instagram", share: 0.04 },
];

export const LEADS_RECIENTES: LeadRow[] = [
  { fecha: "14 oct · 9:42 a.m.", nombre: "Carlos M.", dealership: "Auto Group Norte", cargo: "Dueño / CEO", landing: "performance", estado: "Cita agendada", cita: "16 oct · 10:00 a.m." },
  { fecha: "14 oct · 8:15 a.m.", nombre: "Lourdes R.", dealership: "Bayamón Motors", cargo: "Gerente General", landing: "studio", servicios: "Audiovisuales, Creación completa", estado: "Cita agendada", cita: "15 oct · 2:30 p.m." },
  { fecha: "13 oct · 7:58 p.m.", nombre: "José A.", dealership: "Caguas Auto Plaza", cargo: "Director de Ventas", landing: "performance", estado: "No agendó" },
  { fecha: "13 oct · 4:20 p.m.", nombre: "Ana V.", dealership: "Ponce Car Center", cargo: "Gerente General", landing: "performance", estado: "Cita agendada", cita: "15 oct · 9:30 a.m." },
  { fecha: "13 oct · 11:05 a.m.", nombre: "Ricardo P.", dealership: "Mayagüez Autos", cargo: "Dueño / CEO", landing: "studio", servicios: "Planificación", estado: "No agendó" },
];

/* ------------------------------------------------------------------ */
/* Adaptador: datos de ejemplo con la misma forma que /api/dashboard   */
/* ------------------------------------------------------------------ */

const ALL_DATES = Array.from(new Set(DAYS.map((d) => d.fecha)));
const KEYS = ["performance", "studio"] as const;

export function mockDashboardData(range: number): DashboardData {
  const dates = ALL_DATES.slice(-range);
  const prevDates = ALL_DATES.slice(-2 * range, -range);
  const inWindow = new Set(dates);
  const sum = (k: LandingKey, metric: Exclude<keyof DayRow, "fecha" | "landing">) =>
    DAYS.filter((r) => r.landing === k && inWindow.has(r.fecha)).reduce((a, r) => a + r[metric], 0);

  return {
    dates,
    prevDates,
    days: DAYS.filter((r) => inWindow.has(r.fecha) || prevDates.includes(r.fecha)),
    ctas: KEYS.flatMap((k) =>
      CTA_BUTTONS[k].map((b) => ({ landing: k, label: b.label, ubicacion: b.ubicacion, clicks: Math.round(sum(k, "ctaClicks") * b.share) }))
    ),
    dropoff: KEYS.flatMap((k): FormLeak[] => {
      const lost = Math.max(0, sum(k, "formInicio") - sum(k, "formCompleto"));
      const labels = [...fieldLabels(k, 1), STEP2_GATE, ...fieldLabels(k, 2)];
      return labels.map((campo) => ({
        landing: k,
        step: campo === STEP2_GATE || fieldLabels(k, 2).includes(campo) ? 2 : 1,
        campo,
        count: Math.round(lost * (LEAK_SHARE[k][campo] ?? 0)),
      }));
    }),
    videos: VIDEOS.map((v) => ({
      landing: v.landing,
      titulo: v.titulo,
      plays: Math.round(sum(v.landing, "visitas") * v.playRate),
      retencion: v.retencion,
    })),
    servicios: SERVICIOS_STUDIO.map((s) => ({ servicio: s.servicio, count: Math.round(sum("studio", "formCompleto") * s.share) })),
    fuentes: KEYS.flatMap((k) => FUENTES.map((f) => ({ landing: k, fuente: f.fuente, visitas: Math.round(sum(k, "visitas") * f.share) }))),
    leads: LEADS_RECIENTES,
  };
}
