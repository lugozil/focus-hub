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
    mqlTags: list(env.GHL_MQL_TAGS, ["mql", "lead calificado"]),
    mqlStageIds: list(env.GHL_MQL_STAGE_IDS, []),
    bookedTags: list(env.GHL_BOOKED_TAGS, ["cita agendada", "llamada agendada"]),
    bookedStageIds: list(env.GHL_BOOKED_STAGE_IDS, []),
    bookedFieldKey: fieldKey(env.GHL_FIELD_CITA_AGENDADA, "contact.cita_agendada"),
    attendedTags: list(env.GHL_ATTENDED_TAGS, ["asistio", "asistió", "show"]),
    attendedStageIds: list(env.GHL_ATTENDED_STAGE_IDS, []),
    pipelineId: env.GHL_PIPELINE_ID?.trim() || null,
  };
}
