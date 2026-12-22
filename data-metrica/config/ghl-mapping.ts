// Cómo se leen los contactos de GoHighLevel. Todo se puede sobrescribir con
// variables de entorno (listas separadas por comas) sin tocar código.

const list = (value: string | undefined, fallback: string[]) =>
  value === undefined
    ? fallback
    : value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

export type GhlMapping = {
  /** fieldKey de los campos personalizados del contacto donde el workflow guarda cada UTM. */
  utmFields: {
    source: string;
    medium: string;
    campaign: string;
    content: string;
    term: string;
    id: string;
    fbclid: string;
  };
  /** utm_source (o medio) que cuentan como Meta. fbclid también cuenta. */
  metaSources: RegExp;
  /** Etiquetas (sin distinguir mayúsculas) o etapas del pipeline que marcan un MQL. */
  mqlTags: string[];
  mqlStageIds: string[];
  /** Llamada agendada: tiene cita no cancelada, o alguna de estas etiquetas/etapas. */
  bookedTags: string[];
  bookedStageIds: string[];
  /** Campo opcional con «sí» cuando agendó (el webhook de las landings manda citaAgendada). */
  bookedFieldKey: string | null;
  /** Asistencia: cita con estado «showed», o alguna de estas etiquetas/etapas. */
  attendedTags: string[];
  attendedStageIds: string[];
  pipelineId: string | null;
};

export function getGhlMapping(env: Record<string, string | undefined> = process.env): GhlMapping {
  return {
    utmFields: {
      source: env.GHL_FIELD_UTM_SOURCE ?? "contact.utm_source",
      medium: env.GHL_FIELD_UTM_MEDIUM ?? "contact.utm_medium",
      campaign: env.GHL_FIELD_UTM_CAMPAIGN ?? "contact.utm_campaign",
      content: env.GHL_FIELD_UTM_CONTENT ?? "contact.utm_content",
      term: env.GHL_FIELD_UTM_TERM ?? "contact.utm_term",
      id: env.GHL_FIELD_UTM_ID ?? "contact.utm_id",
      fbclid: env.GHL_FIELD_FBCLID ?? "contact.fbclid",
    },
    metaSources: /facebook|^fb$|^fb[_-]|instagram|^ig$|^ig[_-]|^meta|paid[_ ]social/i,
    mqlTags: list(env.GHL_MQL_TAGS, ["mql", "lead calificado"]),
    mqlStageIds: list(env.GHL_MQL_STAGE_IDS, []),
    bookedTags: list(env.GHL_BOOKED_TAGS, ["cita agendada", "llamada agendada"]),
    bookedStageIds: list(env.GHL_BOOKED_STAGE_IDS, []),
    bookedFieldKey: env.GHL_FIELD_CITA_AGENDADA ?? "contact.cita_agendada",
    attendedTags: list(env.GHL_ATTENDED_TAGS, ["asistio", "asistió", "show"]),
    attendedStageIds: list(env.GHL_ATTENDED_STAGE_IDS, []),
    pipelineId: env.GHL_PIPELINE_ID?.trim() || null,
  };
}
