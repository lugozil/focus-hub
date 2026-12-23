import type { StageResolution } from "../lib/stages.ts";
import type { QualityRules } from "../lib/types.ts";

// Cómo se leen los contactos de GoHighLevel. Todo se puede sobrescribir con
// variables de entorno (listas separadas por comas) sin tocar código.

const list = (value: string | undefined, fallback: string[]) =>
  value === undefined
    ? fallback
    : value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

/** Clave de un campo: la variable de entorno manda y vacía apaga el campo. */
const fieldKey = (value: string | undefined, fallback: string | null) =>
  value === undefined ? fallback : value.trim() || null;

export type GhlMapping = {
  /**
   * fieldKey de los campos personalizados del contacto donde el workflow guarda
   * cada UTM (null = no hay campo para ese dato).
   */
  utmFields: {
    source: string | null;
    medium: string | null;
    campaign: string | null;
    content: string | null;
    term: string | null;
    id: string | null;
    fbclid: string | null;
  };
  /** utm_source (o medio) que cuentan como Meta. fbclid también cuenta. */
  metaSources: RegExp;
  /**
   * Pipeline de ventas donde viven las etapas (nombre o ID). Las etapas también
   * se dan por nombre o ID: el nombre se busca en GHL al sincronizar.
   */
  pipeline: string | null;
  /** MQL: tiene alguna de estas etiquetas (sin distinguir mayúsculas) o su oportunidad está en estas etapas. */
  mqlTags: string[];
  mqlStages: string[];
  /** En cada regla por etapa, también cuenta el lead que ya pasó a una etapa posterior del mismo pipeline. */
  includeLaterStages: boolean;
  /** Etapas posteriores que no cuentan (p. ej. «No calificado»). */
  excludeStages: string[];
  /** Llamada agendada: tiene cita no cancelada, o alguna de estas etiquetas/etapas. */
  bookedTags: string[];
  bookedStages: string[];
  /** Campo opcional con «sí» cuando agendó (el webhook de las landings manda citaAgendada). */
  bookedFieldKey: string | null;
  /** Asistencia: cita con estado «showed», o alguna de estas etiquetas/etapas. */
  attendedTags: string[];
  attendedStages: string[];
};

export function getGhlMapping(env: Record<string, string | undefined> = process.env): GhlMapping {
  return {
    // Campos que ya existen en la carpeta «Advertising Source Info» de la
    // subcuenta (los nombres cambiaron, las claves no). «Ad ID» es el único nuevo.
    utmFields: {
      source: fieldKey(env.GHL_FIELD_UTM_SOURCE, "contact.fuente"), // Media Source
      medium: fieldKey(env.GHL_FIELD_UTM_MEDIUM, null), // sin campo: no hace falta
      campaign: fieldKey(env.GHL_FIELD_UTM_CAMPAIGN, "contact.nombre_de_campaa"), // Campaign Name
      content: fieldKey(env.GHL_FIELD_UTM_CONTENT, "contact.ad_id"), // Ad ID (ID del anuncio)
      term: fieldKey(env.GHL_FIELD_UTM_TERM, "contact.nombre_del_ad_set"), // Ad Set Name
      id: fieldKey(env.GHL_FIELD_UTM_ID, "contact.id_de_campaa"), // Campaign ID
      fbclid: fieldKey(env.GHL_FIELD_FBCLID, "contact.facebook_click_id"), // Facebook Click ID
    },
    metaSources: /facebook|^fb$|^fb[_-]|instagram|^ig$|^ig[_-]|^meta|paid[_ ]social/i,
    // El equipo mueve la oportunidad a «Application Meeting» cuando el lead asistió
    // a la reunión, y ese es también el momento en que queda calificado
    // (respuestas del 22 y 23 dic 2026). Sin etiquetas.
    pipeline: fieldKey(env.GHL_PIPELINE ?? env.GHL_PIPELINE_ID, "[1]-Conversion Pipeline"),
    mqlTags: list(env.GHL_MQL_TAGS, []),
    mqlStages: list(env.GHL_MQL_STAGES ?? env.GHL_MQL_STAGE_IDS, ["Application Meeting"]),
    includeLaterStages: !/^(0|false|no)$/i.test((env.GHL_INCLUDE_LATER_STAGES ?? env.GHL_MQL_INCLUDE_LATER_STAGES)?.trim() ?? ""),
    excludeStages: list(env.GHL_EXCLUDE_STAGES ?? env.GHL_MQL_EXCLUDE_STAGES, []),
    bookedTags: list(env.GHL_BOOKED_TAGS, ["cita agendada", "llamada agendada"]),
    bookedStages: list(env.GHL_BOOKED_STAGES ?? env.GHL_BOOKED_STAGE_IDS, []),
    bookedFieldKey: fieldKey(env.GHL_FIELD_CITA_AGENDADA, "contact.cita_agendada"),
    attendedTags: list(env.GHL_ATTENDED_TAGS, []),
    attendedStages: list(env.GHL_ATTENDED_STAGES ?? env.GHL_ATTENDED_STAGE_IDS, ["Application Meeting"]),
  };
}

/** «a», «b» o «c» */
function quoted(list: string[]) {
  const q = list.map((t) => `«${t}»`);
  return q.length <= 1 ? (q[0] ?? "") : `${q.slice(0, -1).join(", ")} o ${q.at(-1)}`;
}

function anyOf(parts: (string | false | null)[]) {
  const p = parts.filter((x): x is string => !!x);
  return p.length <= 1 ? (p[0] ?? "") : `${p.slice(0, -1).join(", ")} o ${p.at(-1)}`;
}

/**
 * Las reglas de calidad en palabras, para que el dashboard explique qué cuenta
 * como calificado, llamada agendada y asistencia. Con `res` (las etapas ya
 * buscadas en GHL) usa los nombres reales y nombra las etapas posteriores.
 */
export function describeQualityRules(m: GhlMapping, res?: StageResolution): QualityRules {
  const pipelineName = res ? (res.pipeline?.name ?? null) : m.pipeline;
  const inPipeline = pipelineName ? ` del pipeline «${pipelineName}»` : " del pipeline";
  const stageWord = (names: string[]) => (names.length === 1 ? "la etapa" : "una de las etapas");

  /** «su oportunidad está en la etapa «X» del pipeline «P» o ya pasó a una etapa posterior («Y», «Z»)». */
  const stage = (configured: string[], found: StageResolution["mql"] | undefined) => {
    const names = found?.names.length ? found.names : configured;
    if (!names.length) return false;
    // null = sin la frase «o ya pasó…»; [] = la frase sin lista (etapas aún no leídas de GHL).
    const later = !m.includeLaterStages ? null : !found?.ids.length ? [] : found.laterNames.length ? found.laterNames : null;
    return (
      `su oportunidad está en ${stageWord(names)} ${quoted(names)}${inPipeline}` +
      (later ? ` o ya pasó a una etapa posterior${later.length ? ` (${later.map((n) => `«${n}»`).join(", ")})` : ""}` : "")
    );
  };
  const tags = (list: string[]) => list.length > 0 && `tiene la etiqueta ${quoted(list)}`;
  /** La primera regla abre la frase; las demás van en «También cuenta si…». */
  const sentence = (parts: (string | false | null)[]) => {
    const [first, ...rest] = parts.filter((x): x is string => !!x);
    if (!first) return null;
    const open = first.startsWith("tiene ") ? `el lead ${first}` : first;
    return `Cuando ${open}.${rest.length ? ` También cuenta si ${anyOf(rest)}.` : ""}`;
  };

  const mqlNames = res?.mql.names.length ? res.mql.names : m.mqlStages;
  const mqlHelp = anyOf([
    m.mqlTags.length > 0 && `tienen la etiqueta ${quoted(m.mqlTags)}`,
    mqlNames.length > 0 && `el equipo llevó a ${stageWord(mqlNames)} ${quoted(mqlNames)} del pipeline${m.includeLaterStages ? " o más allá" : ""}`,
  ]);
  return {
    mql: sentence([stage(m.mqlStages, res?.mql), tags(m.mqlTags)]),
    mqlHelp: mqlHelp ? `Leads que ${mqlHelp}.` : null,
    booked:
      sentence([
        "el lead tiene una cita no cancelada en el calendario de GoHighLevel",
        tags(m.bookedTags),
        stage(m.bookedStages, res?.booked),
        m.bookedFieldKey && `tiene «sí» en el campo ${m.bookedFieldKey.replace(/^contact\./, "")}`,
      ]) ?? "",
    attended: sentence([stage(m.attendedStages, res?.attended), "su cita quedó marcada como «Showed» en el calendario", tags(m.attendedTags)]) ?? "",
  };
}
