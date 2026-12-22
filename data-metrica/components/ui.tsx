"use client";

// Piezas base, con el mismo lenguaje visual del dashboard de landings
// (app/dashboard/parts.tsx del sitio): tarjetas blancas con borde plata,
// controles segmentados en píldora y avisos con ícono + texto.

import { useEffect, useId, useRef, useState } from "react";
import { marketMeta } from "@/config/markets.ts";
import type { MarketKey } from "@/lib/types.ts";
import type { Tone } from "@/lib/metrics.ts";
import { formatDelta } from "./format";

const ICONS = {
  warn: "M12 9v4m0 4h.01M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z",
  check: "M5 13l4 4L19 7",
  down: "M12 5v14m0 0l-6-6m6 6l6-6",
  up: "M12 19V5m0 0l-6 6m6-6l6 6",
  right: "M9 6l6 6-6 6",
  chevron: "M6 9l6 6 6-6",
  info: "M12 11v5m0-8h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  equal: "M5 9h14M5 15h14",
  refresh: "M20 11a8 8 0 00-14.9-3.5M4 4v4h4m-4 5a8 8 0 0014.9 3.5M20 20v-4h-4",
  calendar: "M4 6.5A1.5 1.5 0 015.5 5h13A1.5 1.5 0 0120 6.5v12a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 18.5zM4 10h16M8 3v4m8-4v4",
  compare: "M7 4v16M17 4v16M3 8h8M13 16h8",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zm9 2l-4.35-4.35",
  download: "M12 4v11m0 0l-4-4m4 4l4-4M5 20h14",
  x: "M6 6l12 12M18 6L6 18",
  filter: "M4 5h16l-6 8v5l-4 2v-7z",
  logout: "M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 16l-4-4 4-4M6 12h10",
  table: "M4 5h16v14H4zM4 10h16M4 15h16M10 5v14",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  clock: "M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 14, stroke = 2 }: { name: IconName; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <path d={ICONS[name]} stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Card({
  title,
  subtitle,
  action,
  className = "",
  children,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`min-w-0 rounded-2xl border border-silver-200 bg-white p-4 sm:p-5 md:p-6 ${className}`}>
      {(title || action) && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h3 className="text-[15px] font-semibold text-ink">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-[12px] text-ink-faint">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Section({
  number,
  title,
  lead,
  action,
  children,
}: {
  number?: number;
  title: string;
  lead?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10 md:mt-12">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-start gap-3">
          {number !== undefined && (
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-[13px] font-bold text-white">{number}</span>
          )}
          <div>
            <h2 className="text-[19px] font-semibold leading-tight tracking-[-0.01em] text-ink md:text-[21px]">{title}</h2>
            {lead && <p className="mt-0.5 text-[14px] text-ink-muted">{lead}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-silver-300 px-4 py-8 text-center text-[13px] text-ink-muted">{children}</p>;
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  size = "md",
}: {
  value: T;
  options: { value: T; label: string; short?: string; dot?: string; disabled?: boolean }[];
  onChange: (v: T) => void;
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" aria-label={label} className="no-scrollbar inline-flex max-w-full overflow-x-auto rounded-full border border-silver-200 bg-white p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              size === "sm" ? "px-2.5 py-1 text-[12px]" : "px-3.5 py-1.5 text-[13px]"
            } ${active ? "bg-ink text-white" : "text-ink-muted hover:text-ink"}`}
          >
            {o.dot && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: o.dot }} />}
            {o.short ? (
              <>
                <span className="sm:hidden">{o.short}</span>
                <span className="hidden sm:inline">{o.label}</span>
              </>
            ) : (
              o.label
            )}
          </button>
        );
      })}
    </div>
  );
}

const NOTICE_TONES = {
  good: "bg-good-bg text-good-text",
  warn: "bg-warn-bg text-warn-text",
  bad: "bg-bad-bg text-bad-text",
  info: "bg-silver-100 text-ink-soft",
} as const;

/** Aviso con ícono y texto (el color nunca va solo). */
export function Notice({ tone, icon, children, action }: { tone: keyof typeof NOTICE_TONES; icon: IconName; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className={`flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[13px] leading-snug ${NOTICE_TONES[tone]}`}>
      <span className="mt-0.5">
        <Icon name={icon} size={16} />
      </span>
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

export function Spinner({ size = 14 }: { size?: number }) {
  return (
    <span
      className="inline-block animate-spin rounded-full border-2 border-silver-300 border-t-ink"
      style={{ width: size, height: size }}
      aria-label="Cargando"
      role="status"
    />
  );
}

export function MarketDot({ market, size = 8 }: { market: MarketKey; size?: number }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, backgroundColor: marketMeta(market).color }} aria-hidden="true" />;
}

export function MarketChip({ market }: { market: MarketKey }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-soft">
      <MarketDot market={market} />
      {marketMeta(market).label}
    </span>
  );
}

const TONE_CLASS: Record<Tone, string> = {
  good: "text-good",
  bad: "text-bad",
  neutral: "text-ink-faint",
};

/** Delta % con flecha (forma + color): verde si mejora, rojo si empeora. */
export function Delta({ delta, tone, size = "md" }: { delta: number | null; tone: Tone; size?: "sm" | "md" }) {
  if (delta === null) return <span className={`${size === "sm" ? "text-[11px]" : "text-[12px]"} text-ink-faint`}>—</span>;
  const icon = Math.abs(delta) < 0.0005 ? "equal" : delta > 0 ? "up" : "down";
  return (
    <span className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${size === "sm" ? "text-[11px]" : "text-[12px]"} ${TONE_CLASS[tone]}`}>
      <Icon name={icon} size={size === "sm" ? 10 : 12} stroke={2.6} />
      {formatDelta(delta)}
    </span>
  );
}

/** Tooltip accesible (hover y foco) para fórmulas y aclaraciones. Se coloca siempre dentro de la pantalla. */
export function InfoTip({ label, children, align = "left", wide = false }: { label: string; children: React.ReactNode; align?: "left" | "right"; wide?: boolean }) {
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);
  const place = () => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.min(wide ? 320 : 256, window.innerWidth - 16);
    const desired = align === "right" ? r.right - width : r.left;
    setShift(Math.min(Math.max(8, desired), window.innerWidth - 8 - width) - r.left);
  };
  return (
    <span ref={ref} className="group relative inline-flex" onPointerEnter={place} onFocus={place}>
      <button
        type="button"
        aria-describedby={id}
        aria-label={label}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-ink-faint transition hover:text-ink focus-visible:text-ink focus-visible:outline-2 focus-visible:outline-ink"
      >
        <Icon name="info" size={14} />
      </button>
      <span
        id={id}
        role="tooltip"
        style={{ left: shift }}
        className={`pointer-events-none absolute top-full z-30 mt-1.5 hidden rounded-lg ${wide ? "w-[min(20rem,calc(100vw_-_1rem))]" : "w-[min(16rem,calc(100vw_-_1rem))]"} border border-silver-200 bg-white px-3 py-2 text-left text-[12px] font-normal normal-case leading-snug tracking-normal text-ink-soft shadow-lg group-focus-within:block group-hover:block`}
      >
        {children}
      </span>
    </span>
  );
}

/** Botón + panel flotante; se cierra con clic afuera o Escape. */
export function Popover({
  button,
  children,
  align = "left",
  panelClassName = "w-72",
  label,
}: {
  button: (open: boolean) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: "left" | "right";
  panelClassName?: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex max-w-full items-center gap-2 rounded-full border bg-white px-3.5 py-1.5 text-[13px] font-medium text-ink transition ${
          open ? "border-ink" : "border-silver-200 hover:border-silver-400"
        }`}
      >
        {button(open)}
        <span className={`text-ink-faint transition-transform ${open ? "rotate-180" : ""}`}>
          <Icon name="chevron" size={14} />
        </span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          className={`absolute top-full z-40 mt-2 rounded-2xl border border-silver-200 bg-white p-2 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.18)] ${
            align === "right" ? "right-0" : "left-0"
          } ${panelClassName}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** Fila seleccionable dentro de un Popover (check de 16 px en negrita para la elegida). */
export function OptionRow({
  selected,
  onClick,
  children,
  hint,
  role = "menuitemradio",
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  hint?: React.ReactNode;
  role?: "menuitemradio" | "menuitemcheckbox";
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      onClick={onClick}
      className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] text-ink transition hover:bg-silver-100"
    >
      <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center ${selected ? "text-ink" : "text-transparent"}`}>
        <Icon name="check" size={16} stroke={3} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate ${selected ? "font-semibold" : ""}`}>{children}</span>
        {hint && <span className="mt-0.5 block text-[11px] text-ink-faint">{hint}</span>}
      </span>
    </button>
  );
}

export const EYEBROW = "text-[11px] font-semibold uppercase tracking-[0.14em]";
