import { KPI, type KpiKey } from "@/lib/metrics.ts";

const intFmt = new Intl.NumberFormat("es-US", { maximumFractionDigits: 0 });

export const DASH = "—";

export function makeFormat(currency: string) {
  const money0 = new Intl.NumberFormat("es-US", { style: "currency", currency, maximumFractionDigits: 0 });
  const money2 = new Intl.NumberFormat("es-US", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (v: number | null) => (v === null ? DASH : Math.abs(v) >= 100 ? money0.format(v) : money2.format(v));
  const int = (v: number | null) => (v === null ? DASH : intFmt.format(v));
  const pct = (v: number | null) => (v === null ? DASH : `${v.toFixed(v >= 10 ? 1 : 2)}%`);
  const kpi = (key: KpiKey, v: number | null) => {
    const f = KPI[key].format;
    return f === "money" ? money(v) : f === "pct" ? pct(v) : int(v);
  };
  /** Ticks del eje: enteros completos bajo 10 mil, compactos arriba. */
  const axis = (key: KpiKey, v: number) => {
    const f = KPI[key].format;
    const compact = Math.abs(v) >= 10_000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}K` : null;
    if (f === "money") return compact ? `$${compact}` : money0.format(v);
    if (f === "pct") return `${Number.isInteger(v) ? v : v.toFixed(1)}%`;
    return compact ?? intFmt.format(v);
  };
  return { money, int, pct, kpi, axis };
}

export type Format = ReturnType<typeof makeFormat>;

/** +12.4% / −8.1% (signo menos tipográfico). */
export function formatDelta(d: number | null) {
  if (d === null) return DASH;
  const v = d * 100;
  if (Math.abs(v) < 0.05) return "0%";
  const abs = Math.abs(v);
  return `${v > 0 ? "+" : "−"}${abs >= 100 ? Math.round(abs) : abs.toFixed(1)}%`;
}

export function relativeTime(iso: string, now = Date.now()) {
  const diff = Math.max(0, now - Date.parse(iso));
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function clockTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("es", { timeZone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}
