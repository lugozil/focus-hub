"use client";

// Resumen del período en lenguaje simple: una frase con lo esencial, el estado
// de las metas y los cuatro números que más importan con su tendencia.

import { useId } from "react";
import { KPI, deltaPct, deltaTone, type Availability, type KpiKey } from "@/lib/metrics.ts";
import type { Granularity, QualityRules } from "@/lib/types.ts";
import { KpiInfo, helpFor } from "./KpiExplain";
import type { Format } from "./format";
import { goalFor, GoalMeter, GoalPill, type Goal } from "./Goal";
import { Sparkline } from "./MiniCharts";
import type { KpiSnapshot } from "./snapshot";
import { Delta, EYEBROW, Icon } from "./ui";

export const GRANULARITY_WORD: Record<Granularity, string> = { day: "Por día", week: "Por semana", month: "Por mes" };

const HERO: KpiKey[] = ["inv", "leads", "cpl", "mql"];
const GOAL_KEYS: KpiKey[] = ["inv", "leads", "cpl", "cvr", "mql", "cpql"];

const b = (x: React.ReactNode) => <strong className="font-semibold text-ink">{x}</strong>;

function plural(n: number, one: string, many: string) {
  return `${n === 1 ? one : many}`;
}

function Headline({ snaps, av, fmt }: { snaps: Record<KpiKey, KpiSnapshot>; av: Availability; fmt: Format }) {
  const leads = snaps.leads.value ?? 0;
  const inv = snaps.inv.value;
  const mql = snaps.mql.value;
  return (
    <p className="text-[19px] leading-snug text-ink-soft md:text-[22px]">
      {av.hasAds && inv !== null ? (
        leads > 0 ? (
          <>
            Invertiste {b(fmt.money(inv))} en Meta y conseguiste {b(`${fmt.int(leads)} ${plural(leads, "lead", "leads")}`)}, a {b(fmt.money(snaps.cpl.value))} cada uno.
          </>
        ) : (
          <>Invertiste {b(fmt.money(inv))} en Meta, pero en este período todavía no llegan leads.</>
        )
      ) : (
        <>
          Llegaron {b(`${fmt.int(leads)} ${plural(leads, "lead", "leads")}`)} desde anuncios de Meta.
        </>
      )}{" "}
      {av.hasQuality && mql !== null && leads > 0 && (
        <>
          De ellos, {b(`${fmt.int(mql)} ${plural(mql, "quedó calificado", "quedaron calificados")}`)} ({fmt.int(Math.round((mql / leads) * 100))} de cada 100).
        </>
      )}
    </p>
  );
}

function CompareLine({ snaps, av, fmt }: { snaps: Record<KpiKey, KpiSnapshot>; av: Availability; fmt: Format }) {
  const facts: { text: string; tone: "good" | "bad" | "neutral" }[] = [];
  const count = (key: KpiKey, one: string, many: string) => {
    const cur = snaps[key].value;
    const prev = snaps[key].prev;
    if (cur === null || prev === null) return;
    const d = cur - prev;
    if (d === 0) facts.push({ text: `los mismos ${many}`, tone: "neutral" });
    else facts.push({ text: `${fmt.int(Math.abs(d))} ${plural(Math.abs(d), one, many)} ${d > 0 ? "más" : "menos"}`, tone: d > 0 ? "good" : "bad" });
  };
  count("leads", "lead", "leads");
  if (av.hasAds) {
    const d = deltaPct(snaps.cpl.value, snaps.cpl.prev);
    if (d !== null && Math.abs(d) >= 0.005) {
      facts.push({ text: `cada lead costó ${Math.round(Math.abs(d) * 100)}% ${d < 0 ? "menos" : "más"}`, tone: d < 0 ? "good" : "bad" });
    }
  }
  if (av.hasQuality) count("mql", "calificado", "calificados");
  if (!facts.length) return null;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-ink-muted">
      <span>Frente al período anterior:</span>
      {facts.map((f) => (
        <span key={f.text} className={`inline-flex items-center gap-1 font-medium ${f.tone === "good" ? "text-good-text" : f.tone === "bad" ? "text-bad-text" : "text-ink-soft"}`}>
          {f.tone !== "neutral" && <Icon name={f.tone === "good" ? "check" : "warn"} size={12} stroke={2.6} />}
          {f.text}
        </span>
      ))}
    </p>
  );
}

const SEGMENT: Record<Goal["tone"], string> = { good: "bg-good", bad: "bg-bad", pending: "bg-silver-400", neutral: "bg-silver-300" };

function objective(key: KpiKey, goal: Goal) {
  const scope = goal.scope === "meta Q1" ? "" : ` (${goal.scope})`;
  if (goal.kind === "max") return `Menos de ${goal.targetText}`;
  if (goal.kind === "min") return `Al menos ${goal.targetText}`;
  return key === "inv" ? `Presupuesto de ${goal.targetText}${scope}` : `Llegar a ${goal.targetText}${scope}`;
}

/** Metas del trimestre: una línea con el balance y, al abrirla, cada meta con su avance. */
function GoalsPanel({ goals, open, onToggle }: { goals: { key: KpiKey; goal: Goal; value: string }[]; open: boolean; onToggle: () => void }) {
  const id = useId();
  if (!goals.length) return null;
  const judgedGoals = goals.filter((g) => g.goal.tone !== "neutral");
  const met = judgedGoals.filter((g) => g.goal.tone === "good").length;
  const pending = judgedGoals.filter((g) => g.goal.tone === "pending").length;
  const below = judgedGoals.filter((g) => g.goal.tone === "bad").length;
  return (
    <div className="mt-5 rounded-xl border border-silver-200 bg-silver-50">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className="flex w-full items-center gap-4 rounded-xl px-4 py-3.5 text-left transition-colors hover:bg-silver-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold text-ink">Metas del trimestre</span>
          <span className="mt-0.5 block text-[12.5px] text-ink-muted">
            <span className="font-semibold text-ink-soft">
              {met} de {judgedGoals.length}
            </span>{" "}
            {met === 1 ? "cumplida" : "cumplidas"}
            {pending > 0 && ` · ${pending} en curso`}
            {below > 0 && ` · ${below} por debajo de la meta`}
          </span>
        </span>
        <span className="hidden items-center gap-1 sm:flex" aria-hidden="true">
          {judgedGoals.map((g) => (
            <span key={g.key} className={`h-2 w-7 rounded-full ${SEGMENT[g.goal.tone]}`} />
          ))}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-silver-200 bg-white px-3 py-1.5 text-[12px] font-medium text-ink-soft">
          {open ? "Ocultar" : "Ver metas"}
          <span className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}>
            <Icon name="chevron" size={14} />
          </span>
        </span>
      </button>
      {open && (
        <ul id={id} className="divide-y divide-silver-200 border-t border-silver-200 px-4">
          {goals.map(({ key, goal, value }) => (
            <li key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 md:grid-cols-[minmax(0,1.1fr)_110px_minmax(0,1.3fr)_150px]">
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-ink">{KPI[key].label}</p>
                <p className="mt-0.5 text-[12px] text-ink-muted">{objective(key, goal)}</p>
              </div>
              <p className="text-right text-[18px] font-bold tabular-nums text-ink md:text-left">{value}</p>
              <div className="col-span-2 md:col-span-1">
                <GoalMeter goal={goal} value={goal.ratio === null ? null : goal.ratio * goal.targetValue} />
                {goal.kind === "sum" && goal.ratio !== null && (
                  <p className="mt-1 text-[11px] text-ink-faint">{Math.round(goal.ratio * 100)}% de {key === "inv" ? "lo presupuestado" : "la meta"}</p>
                )}
              </div>
              <div className="col-span-2 md:col-span-1 md:text-right">
                <GoalPill goal={goal} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HeroTile({
  k,
  snap,
  fmt,
  compareOn,
  periodOpen,
  trend,
  labels,
  granularity,
  rules,
}: {
  k: KpiKey;
  snap: KpiSnapshot;
  fmt: Format;
  compareOn: boolean;
  periodOpen: boolean;
  trend: (number | null)[];
  labels: string[];
  granularity: Granularity;
  rules: QualityRules | undefined;
}) {
  const def = KPI[k];
  const goal = goalFor(k, snap, fmt, periodOpen);
  const delta = compareOn ? deltaPct(snap.value, snap.prev) : null;
  return (
    <article className="flex min-w-0 flex-col rounded-xl border border-silver-200 bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-1.5">
        <p className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink">
          {def.label}
          <KpiInfo k={k} rules={rules} />
        </p>
        {goal && goal.tone !== "neutral" && <GoalPill goal={goal} />}
      </div>
      <p className="mt-1 hidden text-[11.5px] leading-snug text-ink-faint sm:block">{helpFor(k, rules)}</p>
      <p className="mt-2 text-[24px] font-bold sm:mt-3 sm:text-[30px] leading-none tracking-[-0.03em] tabular-nums text-ink">{fmt.kpi(k, snap.value)}</p>
      <div className="mt-2 min-h-[18px] text-[12px] text-ink-muted">
        {snap.missing ? (
          <span className="inline-flex items-center gap-1 text-warn-text">
            <Icon name="warn" size={12} />
            {snap.missing}
          </span>
        ) : compareOn ? (
          <span className="inline-flex flex-wrap items-center gap-x-1.5">
            <Delta delta={delta} tone={deltaTone(k, delta)} />
            <span className="text-ink-faint">vs. {fmt.kpi(k, snap.prev)} antes</span>
          </span>
        ) : null}
      </div>
      {goal && (
        <div className="mt-3">
          <GoalMeter goal={goal} value={snap.value} />
          <p className="mt-1.5 text-[11px] text-ink-muted">{goal.kind === "sum" ? `${goal.detail} · ${k === "inv" ? goal.scope.replace("meta", "presupuesto") : goal.scope}` : goal.detail}</p>
        </div>
      )}
      {!snap.missing && <Sparkline values={trend} labels={labels} format={(v) => fmt.kpi(k, v)} caption={GRANULARITY_WORD[granularity]} />}
    </article>
  );
}

export function Overview({
  snaps,
  av,
  fmt,
  compareOn,
  filtered,
  periodOpen,
  trends,
  labels,
  granularity,
  rules,
  goalsOpen,
  onToggleGoals,
}: {
  snaps: Record<KpiKey, KpiSnapshot>;
  av: Availability;
  fmt: Format;
  compareOn: boolean;
  filtered: boolean;
  periodOpen: boolean;
  trends: Partial<Record<KpiKey, (number | null)[]>>;
  labels: string[];
  granularity: Granularity;
  rules: QualityRules | undefined;
  goalsOpen: boolean;
  onToggleGoals: () => void;
}) {
  const goals = GOAL_KEYS.flatMap((key) => {
    const goal = goalFor(key, snaps[key], fmt, periodOpen);
    return goal ? [{ key, goal, value: fmt.kpi(key, snaps[key].value) }] : [];
  });
  return (
    <section className="mt-3 rounded-2xl border border-silver-200 bg-white p-4 sm:p-5 md:p-6">
      <p className={`${EYEBROW} text-ink-faint`}>Resumen del período</p>
      <div className="mt-2">
        <Headline snaps={snaps} av={av} fmt={fmt} />
        {compareOn && <CompareLine snaps={snaps} av={av} fmt={fmt} />}
      </div>
      <GoalsPanel goals={goals} open={goalsOpen} onToggle={onToggleGoals} />
      {filtered && <p className="mt-2 text-[12px] text-ink-faint">Con filtros activos se ocultan las metas de volumen (inversión, leads y calificados): son de la cuenta completa.</p>}
      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        {HERO.map((k) => (
          <HeroTile key={k} k={k} snap={snaps[k]} fmt={fmt} compareOn={compareOn} periodOpen={periodOpen} trend={trends[k] ?? []} labels={labels} granularity={granularity} rules={rules} />
        ))}
      </div>
    </section>
  );
}
