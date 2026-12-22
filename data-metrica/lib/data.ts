// Orquestador: junta Meta + GHL para el rango y el período de comparación.
// Sin credenciales → datos de ejemplo. Con credenciales → APIs reales con
// caché compartida (revalida cada 30 min; «Sincronizar ahora» la invalida).

import { cacheLife, cacheTag } from "next/cache";
import type { AdInfo, CampaignInfo, DateRange, FactRow, InsightRow, InsightsLevel, MarketingPayload, PeriodData, QualityRules, ReachTotals, SourceStatus, TimeIncrement } from "./types.ts";
import { buildDemoPayload, demoInsights } from "./mock.ts";
import { DEFAULT_TIMEZONE } from "./dates.ts";
import { classifyMarket, marketMeta } from "../config/markets.ts";
import { describeQualityRules, getGhlMapping } from "../config/ghl-mapping.ts";
import { resolveStages, unresolvedStages, type StageResolution } from "./stages.ts";
import { describeMetaError, fetchMetaPeriod, getAccountInfo, getAdThumbnails, getInsights, getMetaConfig, toInsightRow, type MetaPeriod } from "./meta-api.ts";
import { describeGhlError, getAppointments, getCustomFieldIds, getGhlConfig, getOpportunityStages, getPipelines, searchContacts } from "./ghl-api.ts";
import {
  buildMatchIndex,
  isMetaContact,
  leadsToRows,
  matchContact,
  mergeRows,
  normalizeContact,
  qualify,
  type AttributedLead,
  type Contact,
} from "./attribution.ts";

export const CACHE_TAG = "marketing";

export function connectionStatus() {
  return { meta: getMetaConfig() !== null, ghl: getGhlConfig() !== null };
}

export async function getMarketingData(current: DateRange, compare: DateRange | null): Promise<MarketingPayload> {
  const { meta, ghl } = connectionStatus();
  const payload = !meta && !ghl ? buildDemoPayload(current, compare) : await getLiveData(current, compare);
  return { ...payload, qualityRules: payload.qualityRules ?? describeQualityRules(getGhlMapping()) };
}

async function getLiveData(current: DateRange, compare: DateRange | null): Promise<MarketingPayload> {
  "use cache: remote";
  cacheTag(CACHE_TAG);
  const payload = await loadLive(current, compare);
  // Si alguna fuente falló, el resultado no se guarda 30 minutos: se vuelve a consultar
  // en segundos (y «Sincronizar ahora» / «Reintentar» lo fuerzan al instante).
  if (payload.sources.meta === "error" || payload.sources.ghl === "error") cacheLife("seconds");
  else cacheLife({ stale: 300, revalidate: 1800, expire: 86_400 });
  return payload;
}

const EMPTY_REACH: ReachTotals = { account: null, byCampaign: {}, byAd: {} };

async function loadLive(current: DateRange, compare: DateRange | null): Promise<MarketingPayload> {
  const metaCfg = getMetaConfig();
  const ghlCfg = getGhlConfig();
  const mapping = getGhlMapping();
  const warnings: string[] = [];
  const sources: { meta: SourceStatus; ghl: SourceStatus } = { meta: metaCfg ? "live" : "missing", ghl: ghlCfg ? "live" : "missing" };
  let error: string | undefined;
  let qualityRules: QualityRules | undefined;
  let currency = "USD";
  let timezone = process.env.DASHBOARD_TIMEZONE?.trim() || DEFAULT_TIMEZONE;

  // ---------- Meta ----------
  let metaCurrent: MetaPeriod | null = null;
  let metaCompare: MetaPeriod | null = null;
  const ads = new Map<string, AdInfo>();
  const campaigns = new Map<string, CampaignInfo>();

  if (metaCfg) {
    try {
      const account = await getAccountInfo(metaCfg);
      currency = account.currency;
      if (!process.env.DASHBOARD_TIMEZONE && account.timezone) timezone = account.timezone;
      [metaCurrent, metaCompare] = await Promise.all([
        fetchMetaPeriod(metaCfg, current),
        compare ? fetchMetaPeriod(metaCfg, compare) : Promise.resolve(null),
      ]);
      for (const a of [...metaCurrent.ads, ...(metaCompare?.ads ?? [])]) {
        if (!campaigns.has(a.campaignId)) {
          campaigns.set(a.campaignId, { id: a.campaignId, name: a.campaignName, market: classifyMarket(a.campaignName, a.campaignId) });
        }
        if (!ads.has(a.id)) {
          ads.set(a.id, {
            id: a.id,
            name: a.name,
            campaignId: a.campaignId,
            campaignName: a.campaignName,
            adsetName: a.adsetName,
            market: campaigns.get(a.campaignId)!.market,
            thumbnailUrl: null,
          });
        }
      }
      try {
        const thumbs = await getAdThumbnails(metaCfg, [...ads.keys()]);
        for (const [id, url] of Object.entries(thumbs)) {
          const ad = ads.get(id);
          if (ad) ad.thumbnailUrl = url;
        }
      } catch (e) {
        warnings.push(`No se pudieron traer las miniaturas de los anuncios: ${describeMetaError(e)}`);
      }
      const unclassified = [...campaigns.values()].filter((c) => c.market === "none");
      if (unclassified.length) {
        warnings.push(
          `${unclassified.length} ${unclassified.length === 1 ? "campaña no tiene" : "campañas no tienen"} mercado: ${unclassified
            .map((c) => `«${c.name}»`)
            .join(", ")}. Agrega [MIA] o [PR] al nombre o configúralas en config/markets.ts.`
        );
      }
    } catch (e) {
      sources.meta = "error";
      error = describeMetaError(e);
      metaCurrent = null;
      metaCompare = null;
    }
  }

  const withMarket = (rows: MetaPeriod["rows"]): FactRow[] =>
    rows.map((r) => ({ ...r, market: r.campaignId ? (campaigns.get(r.campaignId)?.market ?? "none") : "none" }));

  // ---------- GoHighLevel ----------
  let leads: AttributedLead[] | null = null;
  if (ghlCfg) {
    try {
      const fullRange: DateRange = compare
        ? { since: compare.since < current.since ? compare.since : current.since, until: compare.until > current.until ? compare.until : current.until }
        : current;
      const fieldIds = await getCustomFieldIds(ghlCfg);
      const missingFields = [mapping.utmFields.content, mapping.utmFields.campaign].filter((k): k is string => !!k && !fieldIds[k]);
      if (missingFields.length) {
        warnings.push(
          `GHL no tiene los campos ${missingFields.join(" y ")}: los leads solo se atribuyen con la atribución nativa de GHL. Créalos y mapéalos en el workflow del webhook (ver README).`
        );
      }
      const raw = await searchContacts(ghlCfg, fullRange);
      const inRange = (c: Contact) => c.date >= fullRange.since && c.date <= fullRange.until;
      const contacts = raw
        .map((r) => normalizeContact(r, fieldIds, mapping, timezone))
        .filter((c): c is Contact => c !== null && inRange(c) && isMetaContact(c, mapping));

      // Etapas: los nombres configurados («Application Meeting») se buscan en los
      // pipelines de GHL; luego se leen las oportunidades de ese pipeline.
      const needsStages = mapping.mqlStages.length + mapping.bookedStages.length + mapping.attendedStages.length > 0;
      let resolution: StageResolution | undefined;
      const loadStages = async () => {
        if (!needsStages) return {} as Record<string, string[]>;
        try {
          resolution = resolveStages(await getPipelines(ghlCfg), mapping);
        } catch (e) {
          resolution = unresolvedStages(mapping, `No se pudieron leer los pipelines de GoHighLevel (${describeGhlError(e)}): las etapas configuradas se usan como IDs.`);
        }
        return getOpportunityStages(ghlCfg, resolution.pipeline?.id ?? null);
      };
      const [stages, appointments] = await Promise.all([
        loadStages(),
        getAppointments(
          ghlCfg,
          contacts.map((c) => c.id)
        ),
      ]);
      if (resolution) warnings.push(...resolution.warnings);
      qualityRules = describeQualityRules(mapping, resolution);
      const stageIds = { mql: resolution?.mql.ids ?? [], booked: resolution?.booked.ids ?? [], attended: resolution?.attended.ids ?? [] };
      const index = buildMatchIndex([...ads.values()], [...campaigns.values()]);
      leads = contacts.map((contact) => ({
        contact,
        match: matchContact(contact, index),
        quality: qualify(contact, stages[contact.id] ?? [], appointments[contact.id] ?? [], mapping, stageIds),
      }));

      const currentLeads = leads.filter((l) => l.contact.date >= current.since && l.contact.date <= current.until);
      const unattributed = currentLeads.filter((l) => l.match.how === "none").length;
      if (currentLeads.length >= 5 && unattributed / currentLeads.length > 0.3) {
        warnings.push(
          `${unattributed} de ${currentLeads.length} leads de Meta no traen un anuncio o campaña reconocible. Revisa los parámetros de URL de los anuncios (utm_content={{ad.id}}).`
        );
      }
      if (currentLeads.length >= 5 && currentLeads.every((l) => !l.quality.mql)) {
        warnings.push(
          "Ningún lead del rango aparece como calificado. Revisa la etapa o etiqueta configurada (GHL_MQL_STAGES / GHL_MQL_TAGS)."
        );
      }
    } catch (e) {
      sources.ghl = "error";
      const message = describeGhlError(e);
      error = error ? `${error} · ${message}` : message;
      leads = null;
    }
  }

  // ---------- Modo ----------
  const metaOk = metaCurrent !== null;
  const ghlOk = leads !== null;
  if (!metaOk && !ghlOk) {
    return {
      mode: "error",
      sources,
      leadSource: "ghl",
      hasQuality: false,
      hasAds: false,
      syncedAt: new Date().toISOString(),
      timezone,
      currency,
      warnings,
      error: error ?? "No se pudo consultar ninguna fuente.",
      campaigns: [],
      ads: [],
      current: { range: current, rows: [], reach: EMPTY_REACH },
      compare: compare ? { range: compare, rows: [], reach: EMPTY_REACH } : null,
    };
  }
  if (error) warnings.unshift(error);
  if (!metaCfg) warnings.push("Meta Ads no está conectado (faltan META_ACCESS_TOKEN y META_AD_ACCOUNT_ID): inversión, alcance y costos no están disponibles.");
  if (!ghlCfg) warnings.push("GoHighLevel no está conectado (faltan GHL_API_KEY y GHL_LOCATION_ID): los leads salen del píxel de Meta y no hay MQL, llamadas ni asistencias.");

  const buildPeriod = (range: DateRange, meta: MetaPeriod | null): PeriodData => {
    const metaRows = meta ? withMarket(meta.rows) : [];
    if (ghlOk) {
      return { range, rows: mergeRows(metaRows, leadsToRows(leads!, range)), reach: meta?.reach ?? EMPTY_REACH };
    }
    // Sin GHL: los leads son los que reporta el píxel de Meta.
    return { range, rows: metaRows.map((r) => ({ ...r, leads: r.metaLeads })), reach: meta?.reach ?? EMPTY_REACH };
  };

  // Leads cuyo mercado no se pudo deducir (ni por campaña ni por utm_campaign).
  const noMarket = (leads ?? []).filter((l) => l.match.market === "none" && l.contact.date >= current.since && l.contact.date <= current.until).length;
  if (noMarket > 0) {
    warnings.push(
      metaOk
        ? `${noMarket} ${noMarket === 1 ? "lead aparece" : "leads aparecen"} como «${marketMeta("none").label}»: su campaña o su utm_campaign no indican Miami ni Puerto Rico.`
        : `${noMarket} ${noMarket === 1 ? "lead aparece" : "leads aparecen"} como «${marketMeta("none").label}»: sin Meta no se puede saber a qué campaña pertenece cada anuncio.`
    );
  }

  return {
    mode: metaOk && ghlOk ? "live" : "partial",
    sources,
    leadSource: ghlOk ? "ghl" : "meta",
    hasQuality: ghlOk,
    hasAds: metaOk,
    syncedAt: new Date().toISOString(),
    timezone,
    currency,
    warnings,
    campaigns: [...campaigns.values()].sort((a, b) => a.name.localeCompare(b.name, "es")),
    ads: [...ads.values()],
    current: buildPeriod(current, metaCurrent),
    compare: compare ? buildPeriod(compare, metaCompare) : null,
    qualityRules,
  };
}

export type InsightsResult = { ok: true; mode: "live" | "demo"; rows: InsightRow[] } | { ok: false; error: string };

/** Insights de Meta tal cual los pide /api/meta/insights (nivel, rango y time_increment). */
export async function getMetaInsights(level: InsightsLevel, range: DateRange, increment: TimeIncrement): Promise<InsightsResult> {
  if (!getMetaConfig()) return { ok: true, mode: "demo", rows: demoInsights(level, range, increment) };
  return getMetaInsightsLive(level, range, increment);
}

async function getMetaInsightsLive(level: InsightsLevel, range: DateRange, increment: TimeIncrement): Promise<InsightsResult> {
  "use cache: remote";
  cacheTag(CACHE_TAG);
  const cfg = getMetaConfig()!;
  try {
    const raw = await getInsights(cfg, { level, range, timeIncrement: increment });
    cacheLife({ stale: 300, revalidate: 1800, expire: 86_400 });
    return { ok: true, mode: "live", rows: raw.map((r) => toInsightRow(r, cfg)) };
  } catch (e) {
    cacheLife("seconds");
    return { ok: false, error: describeMetaError(e) };
  }
}
