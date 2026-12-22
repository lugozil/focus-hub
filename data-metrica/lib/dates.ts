// Fechas como texto YYYY-MM-DD (día calendario en la zona de la cuenta).
// Toda la aritmética se hace a mediodía UTC para no tropezar con el horario de verano.

import type { DateRange, Granularity } from "./types.ts";
import { QUARTER } from "../config/targets.ts";

export const DEFAULT_TIMEZONE = "America/Puerto_Rico";
export const MAX_RANGE_DAYS = 400;

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_RE.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function todayIn(timeZone: string = DEFAULT_TIMEZONE, now: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
}

/** Fecha local (YYYY-MM-DD) de un instante ISO en la zona dada. */
export function localDate(instant: string | number | Date, timeZone: string) {
  const d = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
}

export function addDays(iso: string, delta: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** Días del rango, contando ambos extremos. */
export function rangeLength(range: DateRange) {
  const a = Date.parse(`${range.since}T12:00:00Z`);
  const b = Date.parse(`${range.until}T12:00:00Z`);
  return Math.round((b - a) / 86_400_000) + 1;
}

export function eachDay(range: DateRange) {
  const out: string[] = [];
  for (let d = range.since; d <= range.until; d = addDays(d, 1)) out.push(d);
  return out;
}

export function isValidRange(range: Partial<DateRange> | null | undefined): range is DateRange {
  if (!range || !isIsoDate(range.since) || !isIsoDate(range.until)) return false;
  if (range.since > range.until) return false;
  return rangeLength(range as DateRange) <= MAX_RANGE_DAYS;
}

export type Preset = "last7" | "last30" | "month" | "q1" | "custom";

export const PRESETS: { key: Exclude<Preset, "custom">; label: string }[] = [
  { key: "last7", label: "Últimos 7 días" },
  { key: "last30", label: "Últimos 30 días" },
  { key: "month", label: "Este mes" },
  { key: "q1", label: "Q1 2027 completo" },
];

/** Igual que Meta: «últimos N días» termina ayer (hoy aún no está completo). */
export function presetRange(preset: Exclude<Preset, "custom">, today: string): DateRange {
  switch (preset) {
    case "last7":
      return { since: addDays(today, -7), until: addDays(today, -1) };
    case "last30":
      return { since: addDays(today, -30), until: addDays(today, -1) };
    case "month":
      return { since: `${today.slice(0, 7)}-01`, until: today };
    case "q1":
      return { since: QUARTER.since, until: QUARTER.until };
  }
}

/** Período anterior equivalente: mismo número de días, justo antes. */
export function previousPeriod(range: DateRange): DateRange {
  const n = rangeLength(range);
  return { since: addDays(range.since, -n), until: addDays(range.since, -1) };
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function shortDate(iso: string, withYear = false) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}

export function formatRange(range: DateRange) {
  const sameYear = range.since.slice(0, 4) === range.until.slice(0, 4);
  if (range.since === range.until) return shortDate(range.since, true);
  return `${shortDate(range.since, !sameYear)} – ${shortDate(range.until, true)}`;
}

export type Bucket = {
  key: string;
  start: string;
  end: string;
  /** Etiqueta corta para el eje. */
  label: string;
  /** Etiqueta completa para el tooltip y las tablas. */
  longLabel: string;
};

/**
 * Cortes del rango según la granularidad. Las semanas son bloques de 7 días
 * desde el inicio del rango (igual que time_increment=7 de Meta), así el
 * período de comparación queda alineado posición por posición.
 */
export function bucketsFor(range: DateRange, granularity: Granularity): Bucket[] {
  const out: Bucket[] = [];
  if (granularity === "day") {
    for (const d of eachDay(range)) out.push({ key: d, start: d, end: d, label: shortDate(d), longLabel: shortDate(d, true) });
    return out;
  }
  if (granularity === "week") {
    let i = 1;
    for (let start = range.since; start <= range.until; start = addDays(start, 7), i++) {
      const end = addDays(start, 6) < range.until ? addDays(start, 6) : range.until;
      out.push({
        key: start,
        start,
        end,
        label: shortDate(start),
        longLabel: `Semana ${i} · ${shortDate(start)} – ${shortDate(end, true)}`,
      });
    }
    return out;
  }
  let start = range.since;
  while (start <= range.until) {
    const [y, m] = start.split("-").map(Number);
    const nextMonth = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
    const monthEnd = addDays(nextMonth, -1);
    const end = monthEnd < range.until ? monthEnd : range.until;
    const partial = start.slice(8) !== "01" || end !== monthEnd;
    out.push({
      key: start,
      start,
      end,
      label: `${MONTHS[m - 1]} ${String(y).slice(2)}`,
      longLabel: partial ? `${shortDate(start)} – ${shortDate(end, true)}` : `${MONTHS[m - 1]} ${y}`,
    });
    start = nextMonth;
  }
  return out;
}

/** Índice de bucket para cada día del rango. */
export function bucketIndexByDate(range: DateRange, buckets: Bucket[]) {
  const map = new Map<string, number>();
  buckets.forEach((b, i) => {
    for (let d = b.start; d <= b.end; d = addDays(d, 1)) map.set(d, i);
  });
  return map;
}
