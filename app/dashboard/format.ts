export const NUM = new Intl.NumberFormat("es-US");

export function pct(n: number, d: number, digits = 1) {
  if (d <= 0) return "—";
  return `${((n / d) * 100).toFixed(digits)}%`;
}

/** 0.189 → "18,9"; por encima de 10 se redondea a entero para leerlo rápido. */
export function per100(share: number) {
  const v = share * 100;
  if (v === 0) return "0";
  return v >= 10 ? Math.round(v).toString() : v.toFixed(1).replace(".", ",").replace(",0", "");
}

/** 0.25 → "2,5": «de cada 10». */
export function per10(share: number) {
  const v = Math.round(share * 100) / 10;
  return v.toFixed(1).replace(".", ",").replace(",0", "");
}

export function shortDate(iso: string) {
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "short" }).format(new Date(`${iso}T00:00:00`));
}

export function longDate(iso: string) {
  return new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "long" }).format(new Date(`${iso}T00:00:00`));
}

export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
