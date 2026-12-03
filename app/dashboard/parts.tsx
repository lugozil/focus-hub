"use client";

import { BAD, GOOD } from "./charts";
import { NUM, per10, per100, plural } from "./format";
import { landingMeta, type FormStats, type FunnelRow, type Level, type Suggestion, type SuggestionIcon } from "./insights";
import type { LandingKey } from "./types";

const GOOD_TEXT = "#0a6e49";
const WARN = "#a15c00";

/* ------------------------------------------------------------------ */
/* Base                                                                */
/* ------------------------------------------------------------------ */

const ICONS = {
  warn: "M12 9v4m0 4h.01M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z",
  check: "M5 13l4 4L19 7",
  down: "M12 5v14m0 0l-6-6m6 6l6-6",
  right: "M9 6l6 6-6 6",
  up: "M12 19V5m0 0l-6 6m6-6l6 6",
  info: "M12 11v5m0-8h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  equal: "M5 9h14M5 15h14",
} as const;

export function Icon({ name, size = 14, stroke = 2.2 }: { name: keyof typeof ICONS; size?: number; stroke?: number }) {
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
  title: React.ReactNode;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`min-w-0 rounded-2xl border border-silver-200 bg-white p-4 sm:p-5 md:p-6 ${className}`}>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[12px] text-ink-faint">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-silver-300 px-4 py-8 text-center text-[13px] text-ink-muted">{children}</p>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; dot?: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-full border border-silver-200 bg-white p-1 [scrollbar-width:none]">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
              active ? "bg-ink text-white" : "text-ink-muted hover:text-ink"
            }`}
          >
            {o.dot && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: o.dot }} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Section({
  number,
  title,
  lead,
  children,
}: {
  number: number;
  title: string;
  lead: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10 md:mt-12">
      <div className="mb-4 flex items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-[13px] font-bold text-white">{number}</span>
        <div>
          <h2 className="text-[19px] font-semibold leading-tight tracking-[-0.01em] text-ink md:text-[21px]">{title}</h2>
          <p className="mt-0.5 text-[14px] text-ink-muted">{lead}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

export function LandingChip({ landing }: { landing: LandingKey }) {
  const l = landingMeta(landing);
  return (
    <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-ink">
      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: l.color }} />
      {l.label}
    </span>
  );
}

/** Aviso con icono y texto (el color nunca va solo). */
export function Notice({
  tone,
  icon,
  children,
}: {
  tone: "good" | "warn" | "bad" | "info";
  icon: keyof typeof ICONS;
  children: React.ReactNode;
}) {
  const t = {
    good: { bg: "#e7f6ef", fg: GOOD_TEXT },
    warn: { bg: "#fff4e5", fg: WARN },
    bad: { bg: "#fdeeee", fg: "#a92f2e" },
    info: { bg: "#f2f4f5", fg: "#3d3d3d" },
  }[tone];
  return (
    <div className="flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[13px] leading-snug" style={{ backgroundColor: t.bg, color: t.fg }}>
      <span className="mt-0.5">
        <Icon name={icon} size={16} />
      </span>
      <div>{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Resumen                                                             */
/* ------------------------------------------------------------------ */

export function SummaryTile({
  label,
  hint,
  value,
  previous,
  compareLabel,
}: {
  label: string;
  hint?: string;
  value: number;
  previous: number;
  compareLabel: string;
}) {
  const diff = value - previous;
  const tone = diff > 0 ? GOOD : diff < 0 ? BAD : "#8A8E94";
  return (
    <div className="flex flex-col rounded-2xl border border-silver-200 bg-white p-4 sm:p-5">
      <p className="text-[13px] font-semibold text-ink">{label}</p>
      <p className="mt-2 text-[42px] font-bold leading-none tracking-[-0.03em] text-ink">{NUM.format(value)}</p>
      <p className="mt-1.5 min-h-[18px] text-[12px] text-ink-muted">{hint}</p>
      <p className="mt-auto flex items-center gap-1.5 pt-3 text-[12px] text-ink-muted">
        <span style={{ color: tone }}>
          <Icon name={diff > 0 ? "up" : diff < 0 ? "down" : "equal"} size={12} stroke={2.6} />
        </span>
        {diff === 0
          ? `Igual que ${compareLabel}`
          : `${NUM.format(Math.abs(diff))} ${diff > 0 ? "más" : "menos"} que ${compareLabel}`}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* El camino de la gente                                               */
/* ------------------------------------------------------------------ */

export function FunnelCard({ landing, rows }: { landing: LandingKey; rows: FunnelRow[] }) {
  const color = landingMeta(landing).color;
  const visits = rows[0].value;
  const booked = rows[rows.length - 1];
  return (
    <Card
      title={<LandingChip landing={landing} />}
      action={
        visits > 0 ? (
          <p className="text-right text-[12px] leading-tight text-ink-muted">
            <span className="block text-[22px] font-bold leading-none tracking-[-0.02em] text-ink">{per100(booked.share)}</span>
            de cada 100 agendan cita
          </p>
        ) : undefined
      }
    >
      {visits === 0 ? (
        <Empty>Todavía no hay visitas en este período.</Empty>
      ) : (
        <ol>
          {rows.map((r, i) => (
            <li key={r.key}>
              {i > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 pl-1 text-[12px] text-ink-faint">
                  <span className="flex items-center gap-1">
                    <Icon name="down" size={12} />
                    {r.lost > 0 ? `se van ${NUM.format(r.lost)}` : "no se pierde nadie"}
                  </span>
                  {r.biggestLeak && (
                    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: "#fdeeee", color: "#a92f2e" }}>
                      <Icon name="warn" size={11} />
                      Aquí se pierde más gente
                    </span>
                  )}
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[14px] font-medium text-ink">
                  <span className="mr-1.5 text-ink-faint">{i + 1}.</span>
                  {r.label}
                </p>
                <p className="shrink-0 text-[14px] text-ink">
                  <span className="font-bold">{NUM.format(r.value)}</span>
                  {i > 0 && <span className="ml-1.5 text-[12px] text-ink-faint">{per100(r.share)} de cada 100</span>}
                </p>
              </div>
              <div className="mt-1.5 h-2.5 w-full rounded-full bg-silver-100">
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-out"
                  style={{ width: r.value > 0 ? `${Math.max(1.5, r.share * 100)}%` : "0%", backgroundColor: color }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* El formulario                                                       */
/* ------------------------------------------------------------------ */

const STEP_TITLES = { 1: "Paso 1 · Datos personales", 2: "Paso 2 · Datos del negocio" } as const;

function Stage({ label, value, last }: { label: string; value: number; last?: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <div className="min-w-0 flex-1 rounded-xl bg-silver-50 px-3 py-2.5 ring-1 ring-silver-200">
        <p className="text-[11px] leading-tight text-ink-muted">{label}</p>
        <p className="mt-1 text-[26px] font-bold leading-none tracking-[-0.02em] text-ink">{NUM.format(value)}</p>
      </div>
      {!last && (
        <span className="text-silver-400">
          <Icon name="right" size={16} />
        </span>
      )}
    </div>
  );
}

export function FormCard({ landing, form }: { landing: LandingKey; form: FormStats }) {
  const color = landingMeta(landing).color;
  const max = Math.max(1, ...form.rows.map((r) => r.count));
  const done = form.started > 0 ? form.sent / form.started : 0;

  return (
    <Card title={<LandingChip landing={landing} />}>
      {form.started === 0 ? (
        <Empty>Nadie empezó a llenar el formulario en este período.</Empty>
      ) : (
        <>
          <div className="flex items-stretch gap-1.5">
            <Stage label="Empezaron" value={form.started} />
            <Stage label="Llegaron al paso 2" value={form.step2} />
            <Stage label="Enviaron" value={form.sent} last />
          </div>
          <p className="mt-3 text-[14px] text-ink">
            De cada 10 que lo empiezan, <span className="font-bold">{per10(done)}</span> lo {plural(Math.round(done * 10), "termina", "terminan")}.
          </p>

          <div className="mt-6 border-t border-silver-100 pt-5">
            <p className="text-[14px] font-semibold text-ink">¿Dónde se van los que no terminan?</p>
            <p className="mt-0.5 text-[12px] text-ink-faint">Último campo que tocaron antes de irse</p>

            {form.left === 0 ? (
              <p className="mt-4 text-[13px] text-ink-muted">Nadie se ha ido a medias en este período.</p>
            ) : (
              <div className="mt-4 space-y-5">
                {([1, 2] as const).map((step) => {
                  const rows = form.rows.filter((r) => r.step === step);
                  const left = step === 1 ? form.step1Left : form.step2Left;
                  return (
                    <div key={step}>
                      <div className="mb-2 flex items-baseline justify-between gap-2 border-b border-silver-100 pb-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-ink-muted">{STEP_TITLES[step]}</p>
                        <p className="text-[12px] text-ink-muted">
                          <span className="font-bold text-ink">{left}</span> se {plural(left, "va", "van")}
                        </p>
                      </div>
                      <ul className="space-y-2">
                        {rows.map((r) => {
                          const worst = form.worst === r;
                          return (
                            <li key={r.campo}>
                              <div className="flex items-center gap-3">
                                <p className={`min-w-0 flex-1 text-[13px] ${r.count === 0 ? "text-ink-faint" : worst ? "font-semibold text-ink" : "text-ink"}`}>
                                  {r.campo}
                                </p>
                                <div className="h-2 w-24 shrink-0 rounded-full bg-silver-100 sm:w-36">
                                  <div
                                    className="h-full rounded-full transition-[width] duration-700 ease-out"
                                    style={{ width: r.count > 0 ? `${Math.max(4, (r.count / max) * 100)}%` : "0%", backgroundColor: worst ? BAD : color }}
                                  />
                                </div>
                                <p className="w-6 shrink-0 text-right text-[13px] font-semibold tabular-nums text-ink">{r.count}</p>
                              </div>
                              {worst && (
                                <p className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: "#fdeeee", color: "#a92f2e" }}>
                                  <Icon name="warn" size={11} />
                                  Aquí se van más
                                </p>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {form.sent > 0 && (
            <div className="mt-6">
              {form.noBooking === 0 ? (
                <Notice tone="good" icon="check">
                  <span className="font-semibold">Todos los que enviaron sus datos agendaron su cita.</span>
                </Notice>
              ) : (
                <Notice tone="warn" icon="warn">
                  <span className="font-semibold">
                    {form.noBooking} {plural(form.noBooking, "persona dejó", "personas dejaron")} sus datos pero no {plural(form.noBooking, "agendó", "agendaron")} cita.
                  </span>{" "}
                  Ya tenemos su contacto: se les puede escribir.
                </Notice>
              )}
            </div>
          )}
        </>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Sugerencias                                                         */
/* ------------------------------------------------------------------ */
// Mismo lenguaje que el sitio: tarjeta blanca con borde plata, ícono de línea
// fina en el cuadro oscuro de marca, cifra grande en peso ligero y puntitos.
// Sin colores de estado: la prioridad se lee en los puntitos y en el orden.

/** Íconos de línea fina (los mismos trazos que usa el sitio). */
const GLYPHS: Record<SuggestionIcon, React.ReactNode> = {
  page: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </>
  ),
  click: <path d="M5 3l14 7-6 2-2 6z" />,
  form: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 2.5h6v3H9zM9 12h6M9 16h4" />
    </>
  ),
  steps: <path d="M4 19h5v-5h5V9h6M16 5l4 4-4 4" />,
  calendar: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M8 3v4M16 3v4" />
    </>
  ),
  video: (
    <>
      <rect x="3" y="6" width="13" height="12" rx="2" />
      <path d="M16 10l5-3v10l-5-3" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
};

function Glyph({ name }: { name: SuggestionIcon }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {GLYPHS[name]}
    </svg>
  );
}

const PRIORITY: Record<Exclude<Level, "bien">, { label: string; dots: number }> = {
  alta: { label: "Prioridad alta", dots: 3 },
  media: { label: "Prioridad media", dots: 2 },
  info: { label: "Para tener en cuenta", dots: 1 },
};

const EYEBROW = "text-[11px] font-semibold uppercase tracking-[0.14em]";

function Dots({ filled }: { filled: number }) {
  return (
    <span className="flex items-center gap-1.5" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className={`h-1.5 w-1.5 rounded-full ${i < filled ? "bg-ink" : "bg-silver-300"}`} />
      ))}
    </span>
  );
}

/** Cifra grande + barra fina: lo que dicen los números, de un vistazo. */
function Metric({ m }: { m: Suggestion["metric"] }) {
  return (
    <div>
      <div className="flex items-baseline gap-2.5">
        <span className="text-[46px] font-light leading-none tracking-tight text-ink">{m.value}</span>
        <span className="text-[13px] text-ink-muted">{m.unit}</span>
      </div>
      <p className="mt-2 text-[14px] leading-snug text-ink-soft">{m.text}</p>
      {m.share !== undefined && (
        <div className="mt-3 h-1.5 w-full rounded-full bg-silver-100">
          <div className="h-full rounded-full bg-ink" style={{ width: `${Math.min(100, Math.max(m.share > 0 ? 2 : 0, m.share * 100))}%` }} />
        </div>
      )}
      {m.detail && <p className="mt-1.5 text-[12px] text-ink-faint">{m.detail}</p>}
    </div>
  );
}

export function SuggestionCard({ s, showLanding, first }: { s: Suggestion; showLanding: boolean; first: boolean }) {
  const p = PRIORITY[s.level as Exclude<Level, "bien">];
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-silver-200 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.02)] sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <span className="icon-squircle">
          <Glyph name={s.icon} />
        </span>
        <div className="flex items-center gap-2 pt-1.5">
          <Dots filled={p.dots} />
          <span className={`${EYEBROW} text-ink-muted`}>{p.label}</span>
        </div>
      </div>

      <div className="mt-5 flex min-h-[22px] flex-wrap items-center gap-2">
        {showLanding && <span className={`${EYEBROW} text-ink-faint`}>{landingMeta(s.landing).label}</span>}
        {first && <span className="rounded-full bg-ink px-2.5 py-0.5 text-[11px] font-medium text-white">Empiecen por aquí</span>}
      </div>
      <h3 className="mt-2 text-[17px] font-medium leading-snug tracking-tight text-ink">{s.title}</h3>

      <div className="mt-5 border-t border-silver-200 pb-5 pt-5">
        <Metric m={s.metric} />
        {s.note && (
          <p className="mt-4 rounded-xl border border-silver-200 bg-silver-50 px-3 py-2 text-[13px] leading-snug text-ink-soft">{s.note}</p>
        )}
      </div>

      <div className="mt-auto border-t border-silver-200 pt-5">
        <p className={`${EYEBROW} text-ink-faint`}>Qué probar</p>
        <ul className="mt-3 space-y-2.5">
          {s.tips.map((tip) => (
            <li key={tip} className="flex items-start gap-2.5 text-[14px] leading-snug text-ink">
              <span className="mt-[3px] h-4 w-4 shrink-0 rounded-full border border-silver-400" aria-hidden="true" />
              {tip}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

/** Lo que ya funciona: más compacto, para no competir con lo que hay que mejorar. */
export function WorkingCard({ s, showLanding }: { s: Suggestion; showLanding: boolean }) {
  return (
    <article className="flex min-w-0 items-start gap-4 rounded-2xl border border-silver-200 bg-white p-4 sm:p-5">
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-silver-300 text-ink">
        <Icon name="check" size={16} stroke={1.8} />
      </span>
      <div className="min-w-0">
        {showLanding && <p className={`${EYEBROW} text-ink-faint`}>{landingMeta(s.landing).label}</p>}
        <h3 className="mt-0.5 text-[15px] font-medium leading-snug tracking-tight text-ink">{s.title}</h3>
        <p className="mt-1.5 text-[13px] leading-snug text-ink-muted">
          <span className="text-[18px] font-light text-ink">{s.metric.value}</span> {s.metric.unit} {s.metric.text}
        </p>
        <p className="mt-1.5 text-[13px] leading-snug text-ink-faint">{s.tips[0]}</p>
      </div>
    </article>
  );
}
