import { getSql } from "@/lib/db";
import { FORM_FIELDS, LANDING_KEYS, STEP2_GATE, TIMEZONE, type LandingKey } from "@/lib/landingEvents";
import type { DashboardData, DayRow, FormLeak, LeadRow } from "@/app/dashboard/types";

const TZ = TIMEZONE;
const QUARTILES = [25, 50, 75, 100];

const STEP2_LABELS = [...new Set(FORM_FIELDS.filter((f) => f.step === 2).map((f) => f.label))];
const FIELD_BY_LABEL = new Map(FORM_FIELDS.map((f) => [f.label, f]));
const FIELD_ORDER = new Map([...new Set(FORM_FIELDS.map((f) => f.label))].map((label, i) => [label, i]));

function todayInTz() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

function addDays(iso: string, delta: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function emptyDay(fecha: string, landing: LandingKey): DayRow {
  return {
    fecha, landing, visitas: 0, scroll50: 0, ctaClicks: 0, formInicio: 0, paso2: 0,
    formCompleto: 0, citas: 0, movil: 0,
  };
}

const LEAD_DATE = new Intl.DateTimeFormat("es", {
  timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
});

function shortName(nombre: string) {
  const [first = "", second = ""] = nombre.trim().split(/\s+/);
  return second ? `${first} ${second[0].toUpperCase()}.` : first;
}

/** Todo lo que necesita el dashboard para los últimos `range` días (y el período anterior). */
export async function getDashboardData(range: number): Promise<DashboardData> {
  const sql = getSql();
  if (!sql) throw new Error("db-not-configured");

  const today = todayInTz();
  const dates = Array.from({ length: range }, (_, i) => addDays(today, i - range + 1));
  const prevDates = dates.map((d) => addDays(d, -range));
  const from = prevDates[0];
  const windowFrom = dates[0];

  const [daily, ctas, leaks, videoPlays, videoProgress, servicios, fuentes, leads] = await Promise.all([
    sql`
      select to_char((ts at time zone ${TZ})::date, 'YYYY-MM-DD') as fecha, landing,
        count(distinct session_id) filter (where type = 'pageview')::int as visitas,
        count(distinct session_id) filter (where type = 'scroll' and value >= 50)::int as scroll50,
        count(distinct session_id) filter (where type = 'cta_click')::int as cta_clicks,
        count(distinct session_id) filter (where type = 'form_start')::int as form_inicio,
        count(distinct session_id) filter (
          where type = 'form_step' or (type = 'form_field' and name = any(${STEP2_LABELS}))
        )::int as paso2,
        count(distinct session_id) filter (where type = 'form_submit')::int as form_completo,
        count(distinct session_id) filter (where type = 'cita')::int as citas,
        count(distinct session_id) filter (where type = 'pageview' and device = 'movil')::int as movil
      from events
      where ts >= (${from}::date)::timestamp at time zone ${TZ}
      group by 1, 2
    `,
    sql`
      select landing, name as label, coalesce(detail, '') as ubicacion, count(*)::int as clicks
      from events
      where type = 'cta_click' and name is not null and ts >= (${windowFrom}::date)::timestamp at time zone ${TZ}
      group by 1, 2, 3
    `,
    // Quienes empezaron el formulario y NO lo enviaron (quien ya lo envió dejó sus datos,
    // aunque después no agende: eso se cuenta aparte con enviaron − citas).
    sql`
      with abandonos as (
        select distinct session_id, landing from events
        where type = 'form_start' and ts >= (${windowFrom}::date)::timestamp at time zone ${TZ}
        except
        select session_id, landing from events where type = 'form_submit'
      ),
      ultimo as (
        select distinct on (e.session_id, e.landing) e.session_id, e.landing, e.name
        from events e
        join abandonos a on a.session_id = e.session_id and a.landing = e.landing
        where e.type = 'form_field'
        order by e.session_id, e.landing, e.ts desc
      ),
      paso2 as (
        select distinct e.session_id, e.landing
        from events e
        join abandonos a on a.session_id = e.session_id and a.landing = e.landing
        where e.type = 'form_step'
      )
      select a.landing, u.name as campo, (p.session_id is not null) as paso2, count(*)::int as count
      from abandonos a
      left join ultimo u on u.session_id = a.session_id and u.landing = a.landing
      left join paso2 p on p.session_id = a.session_id and p.landing = a.landing
      group by 1, 2, 3
    `,
    sql`
      select landing, name as titulo, count(distinct session_id)::int as plays
      from events
      where type = 'video_play' and name is not null and ts >= (${windowFrom}::date)::timestamp at time zone ${TZ}
      group by 1, 2
    `,
    sql`
      select landing, name as titulo, value as cuartil, count(distinct session_id)::int as sesiones
      from events
      where type = 'video_progress' and name is not null and ts >= (${windowFrom}::date)::timestamp at time zone ${TZ}
      group by 1, 2, 3
    `,
    sql`
      select trim(s) as servicio, count(*)::int as count
      from leads, unnest(string_to_array(servicios, ',')) as s
      where landing = 'studio' and servicios is not null
        and created_at >= (${windowFrom}::date)::timestamp at time zone ${TZ}
      group by 1
      order by 2 desc
    `,
    sql`
      select landing, coalesce(source, 'Directo') as fuente, count(distinct session_id)::int as visitas
      from events
      where type = 'pageview' and ts >= (${windowFrom}::date)::timestamp at time zone ${TZ}
      group by 1, 2
    `,
    sql`
      select created_at, landing, nombre, dealership, cargo, servicios, agendado, cita
      from leads
      order by created_at desc
      limit 15
    `,
  ]);

  // Días sin eventos también aparecen, en cero.
  const byKey = new Map<string, DayRow>();
  for (const fecha of [...prevDates, ...dates]) {
    for (const landing of LANDING_KEYS) byKey.set(`${fecha}|${landing}`, emptyDay(fecha, landing));
  }
  for (const r of daily) {
    const row = byKey.get(`${r.fecha}|${r.landing}`);
    if (!row) continue;
    Object.assign(row, {
      visitas: r.visitas, scroll50: r.scroll50, ctaClicks: r.cta_clicks, formInicio: r.form_inicio,
      paso2: r.paso2, formCompleto: r.form_completo, citas: r.citas, movil: r.movil,
    });
  }

  // Cada persona que se fue cae en una sola fila: el paso 2 si llegó a verlo
  // (aunque su último campo tocado sea del paso 1), o el campo donde se quedó.
  const leakByKey = new Map<string, FormLeak>();
  for (const r of leaks) {
    const field = r.campo ? FIELD_BY_LABEL.get(r.campo) : undefined;
    let leak: Omit<FormLeak, "count"> | null = null;
    if (r.paso2 && (!field || field.step === 1)) leak = { landing: r.landing, step: 2, campo: STEP2_GATE };
    else if (field) leak = { landing: r.landing, step: field.step, campo: field.label };
    if (!leak) continue;
    const key = `${leak.landing}|${leak.campo}`;
    leakByKey.set(key, { ...leak, count: (leakByKey.get(key)?.count ?? 0) + r.count });
  }

  const progress = new Map<string, number>();
  for (const r of videoProgress) progress.set(`${r.landing}|${r.titulo}|${r.cuartil}`, r.sesiones);

  const leadRows: LeadRow[] = leads.map((l) => ({
    fecha: LEAD_DATE.format(new Date(l.created_at)),
    nombre: shortName(l.nombre),
    dealership: l.dealership ?? "—",
    cargo: l.cargo ?? "—",
    landing: l.landing,
    servicios: l.servicios ?? undefined,
    estado: l.agendado ? "Cita agendada" : "No agendó",
    cita: l.cita ?? undefined,
  }));

  return {
    dates,
    prevDates,
    days: [...byKey.values()],
    ctas: ctas.map((r) => ({ landing: r.landing, label: r.label, ubicacion: r.ubicacion, clicks: r.clicks })),
    dropoff: [...leakByKey.values()].sort(
      (a, b) => (FIELD_ORDER.get(a.campo) ?? -1) - (FIELD_ORDER.get(b.campo) ?? -1)
    ),
    videos: videoPlays.map((r) => ({
      landing: r.landing,
      titulo: r.titulo,
      plays: r.plays,
      retencion: QUARTILES.map((q) => (r.plays ? (progress.get(`${r.landing}|${r.titulo}|${q}`) ?? 0) / r.plays : 0)),
    })),
    servicios: servicios.map((r) => ({ servicio: r.servicio, count: r.count })),
    fuentes: fuentes.map((r) => ({ landing: r.landing, fuente: r.fuente, visitas: r.visitas })),
    leads: leadRows,
  };
}
