"use client";

// Tarjeta desplegable: el encabezado siempre muestra un resumen (para que la
// tarjeta cerrada también informe) y el detalle se abre con un clic.
// Qué tarjetas quedan abiertas se recuerda en el navegador.

import { useCallback, useEffect, useId, useState } from "react";
import { EYEBROW, Icon } from "./ui";

const STORAGE_KEY = "fh_metrica_open";

export type SectionId = "goals" | "block1" | "block2" | "markets" | "winners" | "breakdown";

// Arrancan cerradas para no abrumar: el encabezado de cada una ya resume lo esencial.
export const DEFAULT_OPEN: Record<SectionId, boolean> = {
  goals: false,
  block1: false,
  block2: false,
  markets: false,
  winners: false,
  breakdown: false,
};

/** Estado abierto/cerrado de cada tarjeta, guardado en localStorage. */
export function useOpenSections() {
  const [open, setOpen] = useState<Record<SectionId, boolean>>(DEFAULT_OPEN);
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Record<SectionId, boolean>> | null;
      if (saved && typeof saved === "object") setOpen((s) => ({ ...s, ...saved }));
    } catch {
      // Sin acceso a localStorage: se usan los valores por defecto.
    }
  }, []);
  const save = (next: Record<SectionId, boolean>) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Navegación privada sin almacenamiento: solo dura la sesión.
    }
    return next;
  };
  const toggle = useCallback((id: SectionId) => setOpen((s) => save({ ...s, [id]: !s[id] })), []);
  const setAll = useCallback((value: boolean) => setOpen((s) => save(Object.fromEntries(Object.keys(s).map((k) => [k, value])) as Record<SectionId, boolean>)), []);
  return { open, toggle, setAll };
}

export function Collapsible({
  eyebrow,
  title,
  question,
  summary,
  open,
  onToggle,
  children,
}: {
  eyebrow?: string;
  title: string;
  /** La pregunta que responde la tarjeta, en lenguaje simple. */
  question?: string;
  /** Lo que se ve con la tarjeta cerrada (y arriba cuando está abierta). */
  summary?: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section className="mt-5 min-w-0 rounded-2xl border border-silver-200 bg-white md:mt-6">
      {/* Todo el encabezado se puede tocar; el control accesible es el botón del título. */}
      <div onClick={onToggle} className="group flex cursor-pointer items-start gap-3 rounded-2xl p-4 transition-colors hover:bg-silver-50 sm:p-5 md:px-6">
        <div className="min-w-0 flex-1">
          {eyebrow && <p className={`${EYEBROW} text-ink-faint`}>{eyebrow}</p>}
          <h2 className="mt-0.5 text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink md:text-[20px]">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={id}
              onClick={(e) => {
                e.stopPropagation();
                onToggle();
              }}
              className="rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
            >
              {title}
            </button>
          </h2>
          {question && <p className="mt-1 text-[14px] text-ink-muted">{question}</p>}
          {summary && <div className="mt-3">{summary}</div>}
        </div>
        <span
          aria-hidden="true"
          className="mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-silver-200 bg-white px-3 py-1.5 text-[12px] font-medium text-ink-soft transition group-hover:border-silver-400"
        >
          <span className="hidden sm:inline">{open ? "Ocultar" : "Ver detalle"}</span>
          <span className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}>
            <Icon name="chevron" size={14} />
          </span>
        </span>
      </div>
      {open && (
        <div id={id} className="border-t border-silver-100 px-4 pb-5 pt-5 sm:px-5 md:px-6 md:pb-6">
          {children}
        </div>
      )}
    </section>
  );
}
