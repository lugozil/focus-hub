// Tipos compartidos entre el servidor (APIs de Meta y GHL) y el dashboard.
// Fuera de alcance a propósito: ventas (clientes cerrados, CAC, revenue,
// closed-won value y ROAS) no existen en ningún tipo ni endpoint.

export type MarketKey = "miami" | "pr" | "none";

/** live: Meta y GHL conectados · partial: solo uno · demo: datos de ejemplo · error: falló una API configurada. */
export type Mode = "live" | "partial" | "demo" | "error";

export type SourceStatus = "live" | "demo" | "missing" | "error";

/** Rango de fechas inclusivo, en formato YYYY-MM-DD (zona horaria de la cuenta). */
export type DateRange = { since: string; until: string };

export type Granularity = "day" | "week" | "month";

export type CampaignInfo = {
  id: string;
  name: string;
  market: MarketKey;
};

export type AdInfo = {
  id: string;
  name: string;
  campaignId: string;
  campaignName: string;
  adsetName?: string;
  market: MarketKey;
  /** Miniatura real del creativo (Meta adcreatives); null si no hay. */
  thumbnailUrl: string | null;
};

/**
 * Hecho diario por anuncio. Las filas con adId null son leads de Meta que
 * llegaron a GHL sin poder asociarse a un anuncio («Sin atribuir»).
 */
export type FactRow = {
  date: string;
  adId: string | null;
  campaignId: string | null;
  market: MarketKey;
  spend: number;
  impressions: number;
  clicks: number;
  /** Landing page views (acción landing_page_view de Meta). */
  lpv: number;
  /** Leads que reporta el píxel de Meta (solo referencia de conciliación). */
  metaLeads: number;
  /** Leads de GHL atribuidos (fuente de verdad). */
  leads: number;
  mql: number;
  booked: number;
  attended: number;
};

/** Alcance total del período: no se puede sumar por días, se pide por nivel. */
export type ReachTotals = {
  account: number | null;
  byCampaign: Record<string, number>;
  byAd: Record<string, number>;
};

export type PeriodData = {
  range: DateRange;
  rows: FactRow[];
  reach: ReachTotals;
};

/**
 * Reglas con que se cuentan calificados, llamadas y asistencias, en palabras
 * (para explicarlas en el dashboard). Cada una completa la frase «el lead…».
 */
/** Reglas de calidad en frases completas («Cuando…»), para el ícono ⓘ. */
export type QualityRules = { mql: string | null; mqlHelp: string | null; booked: string; attended: string };

export type MarketingPayload = {
  mode: Mode;
  sources: { meta: SourceStatus; ghl: SourceStatus };
  /** De dónde salen los leads: GHL (atribuidos) o, si GHL no está, el píxel de Meta. */
  leadSource: "ghl" | "meta";
  /** false si no hay datos de GHL: MQL, llamadas y asistencias se muestran como «—». */
  hasQuality: boolean;
  /** false si no hay datos de Meta: inversión y costos se muestran como «—». */
  hasAds: boolean;
  /** Hora en que se trajeron los datos de las APIs (ISO). */
  syncedAt: string;
  timezone: string;
  currency: string;
  warnings: string[];
  error?: string;
  campaigns: CampaignInfo[];
  ads: AdInfo[];
  current: PeriodData;
  compare: PeriodData | null;
  /** Se completa siempre en getMarketingData (también en demo). */
  qualityRules?: QualityRules;
};

export type InsightsLevel = "account" | "campaign" | "ad";
export type TimeIncrement = "1" | "7" | "monthly" | "all_days";

/** Fila normalizada de /api/meta/insights. */
export type InsightRow = {
  dateStart: string;
  dateStop: string;
  campaignId?: string;
  campaignName?: string;
  adId?: string;
  adName?: string;
  spend: number;
  reach: number | null;
  impressions: number;
  clicks: number;
  ctr: number | null;
  lpv: number;
  leads: number;
};
