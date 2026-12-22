// Cliente de la Meta Marketing API (Graph API). Solo servidor: usa el token
// del System User. No importa nada de Next para poder usarse en scripts.

import { createHmac } from "node:crypto";
import type { DateRange, FactRow, InsightRow, InsightsLevel, ReachTotals, TimeIncrement } from "./types.ts";

export const DEFAULT_META_API_VERSION = "v26.0";
// META_GRAPH_URL_TEST solo sirve para probar en local contra un servidor simulado: en producción se ignora.
const GRAPH = (process.env.NODE_ENV !== "production" && process.env.META_GRAPH_URL_TEST) || "https://graph.facebook.com";
const MAX_PAGES = 60;
const TIMEOUT_MS = 30_000;

/** Tipos de acción que cuentan como lead en Meta, en orden de prioridad (se usa el primero presente). */
const DEFAULT_LEAD_ACTIONS = ["lead", "offsite_conversion.fb_pixel_lead", "onsite_conversion.lead_grouped"];

/** Todos los estados, para que el gasto de anuncios pausados, archivados o borrados cuadre con Ads Manager. */
const ALL_AD_STATUSES = [
  "ACTIVE",
  "PAUSED",
  "DELETED",
  "ARCHIVED",
  "CAMPAIGN_PAUSED",
  "ADSET_PAUSED",
  "IN_PROCESS",
  "WITH_ISSUES",
  "DISAPPROVED",
  "PENDING_REVIEW",
  "PREAPPROVED",
  "PENDING_BILLING_INFO",
];

export type MetaConfig = {
  token: string;
  accountId: string;
  version: string;
  appSecret: string | null;
  leadActions: string[];
};

export function getMetaConfig(env: Record<string, string | undefined> = process.env): MetaConfig | null {
  const token = env.META_ACCESS_TOKEN?.trim();
  const rawAccount = env.META_AD_ACCOUNT_ID?.trim();
  if (!token || !rawAccount) return null;
  return {
    token,
    accountId: rawAccount.startsWith("act_") ? rawAccount : `act_${rawAccount}`,
    version: env.META_API_VERSION?.trim() || DEFAULT_META_API_VERSION,
    appSecret: env.META_APP_SECRET?.trim() || null,
    leadActions: env.META_LEAD_ACTION_TYPES
      ? env.META_LEAD_ACTION_TYPES.split(",").map((s) => s.trim()).filter(Boolean)
      : DEFAULT_LEAD_ACTIONS,
  };
}

export type MetaErrorKind = "auth" | "permission" | "rate_limit" | "invalid" | "network" | "unknown";

export class MetaApiError extends Error {
  kind: MetaErrorKind;
  code: number | null;
  constructor(message: string, kind: MetaErrorKind, code: number | null = null) {
    super(message);
    this.name = "MetaApiError";
    this.kind = kind;
    this.code = code;
  }
}

/** Mensaje en español para mostrar en el dashboard (sin datos sensibles). */
export function describeMetaError(error: unknown): string {
  if (error instanceof MetaApiError) {
    switch (error.kind) {
      case "auth":
        return "Meta rechazó el token (código 190): venció o fue revocado. Genera uno nuevo del System User y actualiza META_ACCESS_TOKEN.";
      case "permission":
        return "El System User no tiene acceso a la cuenta publicitaria o le falta el permiso ads_read.";
      case "rate_limit":
        return "Meta limitó las consultas por exceso de llamadas. Espera unos minutos y vuelve a sincronizar.";
      case "invalid":
        return `Meta no aceptó la consulta: ${error.message}`;
      case "network":
        return "No se pudo conectar con Meta (red o tiempo de espera agotado).";
      default:
        return `Error de Meta: ${error.message}`;
    }
  }
  return "Error inesperado al consultar Meta.";
}

const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80000, 80001, 80002, 80003, 80004, 80005, 80006, 80008, 80009, 80014]);

function classify(code: number | null, subcode: number | null): MetaErrorKind {
  if (code === 190 || code === 102 || code === 463 || code === 467) return "auth";
  if (code === 10 || code === 200 || code === 270 || code === 272 || code === 294 || (code !== null && code >= 200 && code < 300)) return "permission";
  if ((code !== null && RATE_LIMIT_CODES.has(code)) || subcode === 2446079) return "rate_limit";
  if (code === 100) return "invalid";
  return "unknown";
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function withAuth(cfg: MetaConfig, url: URL) {
  url.searchParams.set("access_token", cfg.token);
  if (cfg.appSecret) {
    url.searchParams.set("appsecret_proof", createHmac("sha256", cfg.appSecret).update(cfg.token).digest("hex"));
  }
  return url;
}

type GraphResponse = { data?: unknown[]; paging?: { next?: string }; error?: { message?: string; code?: number; error_subcode?: number } } & Record<string, unknown>;

async function graphRequest(cfg: MetaConfig, url: URL, attempt = 0): Promise<GraphResponse> {
  let res: Response;
  try {
    res = await fetch(withAuth(cfg, url), { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch {
    if (attempt < 2) {
      await sleep(800 * (attempt + 1));
      return graphRequest(cfg, url, attempt + 1);
    }
    throw new MetaApiError("network", "network");
  }
  const body = (await res.json().catch(() => ({}))) as GraphResponse;
  if (res.ok && !body.error) return body;

  const code = body.error?.code ?? null;
  const subcode = body.error?.error_subcode ?? null;
  const kind = res.status >= 500 && code === null ? "network" : classify(code, subcode);
  if ((kind === "rate_limit" || kind === "network") && attempt < 3) {
    await sleep(1500 * 2 ** attempt);
    return graphRequest(cfg, url, attempt + 1);
  }
  throw new MetaApiError(body.error?.message ?? `HTTP ${res.status}`, kind, code);
}

function graphUrl(cfg: MetaConfig, path: string, params: Record<string, string>) {
  const url = new URL(`${GRAPH}/${cfg.version}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url;
}

/** GET con paginación (sigue paging.next). */
async function graphGetAll(cfg: MetaConfig, path: string, params: Record<string, string>) {
  const out: Record<string, unknown>[] = [];
  let url: URL | null = graphUrl(cfg, path, params);
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const body = await graphRequest(cfg, url);
    for (const item of body.data ?? []) out.push(item as Record<string, unknown>);
    const next: string | undefined = body.paging?.next;
    if (!next) break;
    // paging.next ya trae el token: se quita para volver a firmarlo igual que el resto.
    url = new URL(next);
    url.searchParams.delete("access_token");
    url.searchParams.delete("appsecret_proof");
  }
  return out;
}

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

type Action = { action_type?: string; value?: string | number };

function actionValue(actions: unknown, types: string[]) {
  if (!Array.isArray(actions)) return 0;
  const list = actions as Action[];
  for (const type of types) {
    const hit = list.find((a) => a.action_type === type);
    if (hit) return num(hit.value);
  }
  return 0;
}

export async function getAccountInfo(cfg: MetaConfig) {
  const body = await graphRequest(cfg, graphUrl(cfg, cfg.accountId, { fields: "name,currency,timezone_name,account_status" }));
  return {
    name: str(body.name),
    currency: str(body.currency) || "USD",
    timezone: str(body.timezone_name) || null,
    status: num(body.account_status),
  };
}

const LEVEL_FIELDS: Record<InsightsLevel, string[]> = {
  account: [],
  campaign: ["campaign_id", "campaign_name"],
  ad: ["campaign_id", "campaign_name", "adset_name", "ad_id", "ad_name"],
};

/**
 * /{ad_account_id}/insights a nivel de cuenta, campaña o anuncio, con rango y
 * time_increment (1 = diario, 7 = semanal, monthly, all_days = total).
 */
export async function getInsights(
  cfg: MetaConfig,
  opts: { level: InsightsLevel; range: DateRange; timeIncrement: TimeIncrement; fields?: string[] }
): Promise<Record<string, unknown>[]> {
  const fields = opts.fields ?? ["spend", "reach", "impressions", "clicks", "ctr", "actions"];
  const params: Record<string, string> = {
    level: opts.level,
    time_range: JSON.stringify({ since: opts.range.since, until: opts.range.until }),
    time_increment: opts.timeIncrement,
    fields: [...LEVEL_FIELDS[opts.level], ...fields].join(","),
    limit: "500",
  };
  if (opts.level !== "account") {
    const statusField = opts.level === "campaign" ? "campaign.effective_status" : "ad.effective_status";
    const filtered = { ...params, filtering: JSON.stringify([{ field: statusField, operator: "IN", value: ALL_AD_STATUSES }]) };
    try {
      return await graphGetAll(cfg, `${cfg.accountId}/insights`, filtered);
    } catch (error) {
      // Si la versión de la API no acepta algún estado del filtro, se consulta sin él.
      if (!(error instanceof MetaApiError) || error.kind !== "invalid") throw error;
    }
  }
  return graphGetAll(cfg, `${cfg.accountId}/insights`, params);
}

/** Normaliza una fila cruda de insights (para /api/meta/insights). */
export function toInsightRow(raw: Record<string, unknown>, cfg: Pick<MetaConfig, "leadActions">): InsightRow {
  const impressions = num(raw.impressions);
  const clicks = num(raw.clicks);
  return {
    dateStart: str(raw.date_start),
    dateStop: str(raw.date_stop),
    campaignId: str(raw.campaign_id) || undefined,
    campaignName: str(raw.campaign_name) || undefined,
    adId: str(raw.ad_id) || undefined,
    adName: str(raw.ad_name) || undefined,
    spend: num(raw.spend),
    reach: raw.reach === undefined ? null : num(raw.reach),
    impressions,
    clicks,
    ctr: raw.ctr === undefined ? (impressions > 0 ? (clicks / impressions) * 100 : null) : num(raw.ctr),
    lpv: actionValue(raw.actions, ["landing_page_view", "omni_landing_page_view"]),
    leads: actionValue(raw.actions, cfg.leadActions),
  };
}

/** Miniatura de cada anuncio (adcreatives), en lotes de 50. */
export async function getAdThumbnails(cfg: MetaConfig, adIds: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  const chunks: string[][] = [];
  for (let i = 0; i < adIds.length; i += 50) chunks.push(adIds.slice(i, i + 50));

  const fetchChunk = async (ids: string[], fields: string) => {
    const body = await graphRequest(cfg, graphUrl(cfg, "", { ids: ids.join(","), fields }));
    for (const id of ids) {
      const node = body[id] as { creative?: { thumbnail_url?: string; image_url?: string } } | undefined;
      out[id] = node?.creative?.image_url || node?.creative?.thumbnail_url || null;
    }
  };

  for (const ids of chunks) {
    try {
      await fetchChunk(ids, "creative.thumbnail_width(480).thumbnail_height(480){thumbnail_url,image_url}");
    } catch (error) {
      if (!(error instanceof MetaApiError) || error.kind !== "invalid") throw error;
      await fetchChunk(ids, "creative{thumbnail_url,image_url}");
    }
  }
  return out;
}

export type MetaAd = { id: string; name: string; campaignId: string; campaignName: string; adsetName: string };

export type MetaPeriod = {
  /** Filas diarias por anuncio; leads/mql/booked/attended en 0 (los pone GHL). */
  rows: Omit<FactRow, "market">[];
  reach: ReachTotals;
  ads: MetaAd[];
};

/** Todo lo que el dashboard necesita de Meta para un rango. */
export async function fetchMetaPeriod(cfg: MetaConfig, range: DateRange): Promise<MetaPeriod> {
  const [daily, accountReach, campaignReach, adReach] = await Promise.all([
    getInsights(cfg, { level: "ad", range, timeIncrement: "1", fields: ["spend", "impressions", "clicks", "actions"] }),
    getInsights(cfg, { level: "account", range, timeIncrement: "all_days", fields: ["reach"] }),
    getInsights(cfg, { level: "campaign", range, timeIncrement: "all_days", fields: ["reach"] }),
    getInsights(cfg, { level: "ad", range, timeIncrement: "all_days", fields: ["reach"] }),
  ]);

  const ads = new Map<string, MetaAd>();
  const rows = daily.map((raw) => {
    const adId = str(raw.ad_id);
    const campaignId = str(raw.campaign_id);
    if (adId && !ads.has(adId)) {
      ads.set(adId, {
        id: adId,
        name: str(raw.ad_name) || adId,
        campaignId,
        campaignName: str(raw.campaign_name) || campaignId,
        adsetName: str(raw.adset_name),
      });
    }
    return {
      date: str(raw.date_start),
      adId: adId || null,
      campaignId: campaignId || null,
      spend: num(raw.spend),
      impressions: num(raw.impressions),
      clicks: num(raw.clicks),
      lpv: actionValue(raw.actions, ["landing_page_view", "omni_landing_page_view"]),
      metaLeads: actionValue(raw.actions, cfg.leadActions),
      leads: 0,
      mql: 0,
      booked: 0,
      attended: 0,
    };
  });

  const byCampaign: Record<string, number> = {};
  for (const r of campaignReach) if (str(r.campaign_id)) byCampaign[str(r.campaign_id)] = num(r.reach);
  const byAd: Record<string, number> = {};
  for (const r of adReach) if (str(r.ad_id)) byAd[str(r.ad_id)] = num(r.reach);

  return {
    rows,
    reach: { account: accountReach.length ? num(accountReach[0].reach) : 0, byCampaign, byAd },
    ads: [...ads.values()],
  };
}
