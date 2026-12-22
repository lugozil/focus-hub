"use client";

// Resumen del período en lenguaje simple: una frase con lo esencial, el estado
// de las metas y los cuatro números que más importan con su tendencia.

import { KPI, deltaPct, deltaTone, type Availability, type KpiKey } from "@/lib/metrics.ts";
import type { Granularity } from "@/lib/types.ts";
import type { Format } from "./format";
import { goalFor, GoalMeter, GoalPill, type Goal } from "./Goal";
import { Sparkline } from "./MiniCharts";
import type { KpiSnapshot } from "./snapshot";
import { Delta, EYEBROW, Icon } from "./ui";

export const GRANULARITY_WORD: Record<Granularity, string> = { day: "Por día", week: "Por semana", month: "Por mes" };

const HERO: KpiKey[] = ["inv", "leads", "cpl", "mql"];
const GOAL_KEYS: KpiKey[] = ["leads", "cpl", "cvr", "mql", "cpql"];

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

function GoalsStrip({ goals }: { goals: { key: KpiKey; goal: Goal; value: string }[] }) {
  if (!goals.length) return null;
  const met = goals.filter((g) => g.goal.tone === "good").length;
  const pending = goals.filter((g) => g.goal.tone === "pending").length;
  const judged = goals.filter((g) => g.goal.tone === "good" || g.goal.tone === "bad").length;
  return (
    <div className="mt-5 rounded-xl bg-silver-50 px-4 py-3.5">
      <p className="text-[13px] font-semibold text-ink">
        Metas del trimestre: {met} de {judged} {judged === 1 ? "cumplida" : "cumplidas"}
        {pending > 0 && <span className="font-normal text-ink-muted"> · {pending} en curso</span>}
      </p>
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {goals.map(({ key, goal, value }) => (
          <li key={key} className="inline-flex items-center gap-2 rounded-full border border-silver-200 bg-white py-1 pl-1 pr-3 text-[12px] text-ink-muted">
            <GoalPill goal={goal} />
            <span>
              <span className="font-semibold text-ink">{KPI[key].label}</span> {goal.kind === "sum" ? goal.detail : `${value} · ${goal.detail.toLowerCase()}`}
            </span>
          </li>
        ))}
      </ul>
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
}: {
  k: KpiKey;
  snap: KpiSnapshot;
  fmt: Format;
  compareOn: boolean;
  periodOpen: boolean;
  trend: (number | null)[];
  labels: string[];
  granularity: Granularity;
}) {
  const def = KPI[k];
  const goal = goalFor(k, snap, fmt, periodOpen);
  const delta = compareOn ? deltaPct(snap.value, snap.prev) : null;
  return (
    <article className="flex min-w-0 flex-col rounded-xl border border-silver-200 bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-1.5">
        <p className="text-[13px] font-semibold text-ink">{def.label}</p>
        {goal && goal.tone !== "neutral" && <GoalPill goal={goal} />}
      </div>
      <p className="mt-1 hidden text-[11.5px] leading-snug text-ink-faint sm:block">{def.help}</p>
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
      <GoalsStrip goals={goals} />
      {filtered && <p className="mt-2 text-[12px] text-ink-faint">Con filtros activos se ocultan las metas de volumen (inversión, leads y calificados): son de la cuenta completa.</p>}
      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        {HERO.map((k) => (
          <HeroTile key={k} k={k} snap={snaps[k]} fmt={fmt} compareOn={compareOn} periodOpen={periodOpen} trend={trends[k] ?? []} labels={labels} granularity={granularity} />
        ))}
      </div>
    </section>
  );
}
