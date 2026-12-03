// Forma de los datos que consume el dashboard, venga de la base de datos
// (/api/dashboard) o de los datos de ejemplo (/dashboard/preview).

import type { LandingKey } from "@/lib/landingEvents";

export type { LandingKey };
export type LandingFilter = LandingKey | "todas";

/** Personas distintas (sesiones) por día y landing que llegaron a cada paso. */
export type DayRow = {
  fecha: string;
  landing: LandingKey;
  visitas: number;
  /** Bajaron al menos hasta la mitad de la página. */
  scroll50: number;
  /** Pulsaron algún botón hacia el formulario. */
  ctaClicks: number;
  /** Tocaron el primer campo del formulario. */
  formInicio: number;
  /** Llegaron al paso 2 del formulario (datos del negocio). */
  paso2: number;
  /** Enviaron el formulario (el lead ya queda guardado). */
  formCompleto: number;
  /** Agendaron la cita en el calendario. */
  citas: number;
  movil: number;
};

export type LeadRow = {
  fecha: string;
  nombre: string;
  dealership: string;
  cargo: string;
  landing: LandingKey;
  servicios?: string;
  estado: "Cita agendada" | "No agendó";
  cita?: string;
};

/** Personas que empezaron el formulario, no lo enviaron, y dónde se quedaron. */
export type FormLeak = {
  landing: LandingKey;
  step: 1 | 2;
  /** Último campo que tocaron, o "Al entrar al paso 2" si pasaron al paso 2 sin tocar nada. */
  campo: string;
  count: number;
};

export type DashboardData = {
  /** Días del período seleccionado (YYYY-MM-DD, hora de Puerto Rico). */
  dates: string[];
  /** Días del período anterior, del mismo largo, para la comparación. */
  prevDates: string[];
  /** Una fila por día y landing que cubre ambos períodos. */
  days: DayRow[];
  ctas: { landing: LandingKey; label: string; ubicacion: string; clicks: number }[];
  dropoff: FormLeak[];
  /** retencion: proporción de reproducciones que llega al 25/50/75/100%. */
  videos: { landing: LandingKey; titulo: string; plays: number; retencion: number[] }[];
  /** Leads de Studio por servicio (cada lead puede elegir varios). */
  servicios: { servicio: string; count: number }[];
  fuentes: { landing: LandingKey; fuente: string; visitas: number }[];
  leads: LeadRow[];
};
