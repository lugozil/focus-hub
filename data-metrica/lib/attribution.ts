// Cruce de contactos de GoHighLevel con anuncios de Meta vía UTM, y su
// calificación (MQL, llamada agendada, asistencia). Funciones puras.

import type { AdInfo, CampaignInfo, DateRange, FactRow, MarketKey } from "./types.ts";
import type { GhlMapping } from "../config/ghl-mapping.ts";
import type { Appointment, RawContact } from "./ghl-api.ts";
import { classifyMarket } from "../config/markets.ts";
import { localDate } from "./dates.ts";

export type Utm = {
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  term?: string;
  id?: string;
  fbclid?: string;
  /** IDs que GHL guarda por su cuenta en attributionSource (si existen). */
  adId?: string;
  campaignId?: string;
};

export type Contact = {
  id: string;
  date: string;
  utm: Utm;
  tags: string[];
  bookedField: string | null;
};

const text = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

function customFieldMap(raw: RawContact): Map<string, string> {
  const map = new Map<string, string>();
  const list = (raw.customFields ?? raw.customField) as unknown;
  if (Array.isArray(list)) {
    for (const f of list as Record<string, unknown>[]) {
      const id = text(f.id);
      const value = Array.isArray(f.value) ? f.value.map(text).join(", ") : text(f.value ?? f.fieldValue);
      if (id && value) map.set(id, value);
    }
  }
  return map;
}

function attributionObjects(raw: RawContact): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const key of ["attributionSource", "lastAttributionSource"]) {
    const v = raw[key];
    if (v && typeof v === "object") out.push(v as Record<string, unknown>);
  }
  if (Array.isArray(raw.attributions)) {
    const list = raw.attributions as Record<string, unknown>[];
    out.push(...list.filter((a) => a.isFirst), ...list.filter((a) => !a.isFirst));
  }
  return out;
}

/**
 * Normaliza un contacto crudo de GHL. Prioridad de la atribución: campos
 * personalizados que llena el webhook de las landings, después la atribución
 * nativa de GHL (primer toque y luego último toque).
 */
export function normalizeContact(raw: RawContact, fieldIds: Record<string, string>, mapping: GhlMapping, timeZone: string): Contact | null {
  const id = text(raw.id);
  const date = localDate(text(raw.dateAdded) || text(raw.createdAt), timeZone);
  if (!id || !date) return null;
  const fields = customFieldMap(raw);
  const field = (key: string | null) => (key && fieldIds[key] ? fields.get(fieldIds[key]) : undefined);
  const native = attributionObjects(raw);
  const fromNative = (...keys: string[]) => {
    for (const obj of native) for (const k of keys) if (text(obj[k])) return text(obj[k]);
    return undefined;
  };
  const pick = (a: string | undefined, b: string | undefined) => (a && a.trim() ? a.trim() : b);

  const utm: Utm = {
    source: pick(field(mapping.utmFields.source), fromNative("utmSource", "utm_source", "sessionSource", "source")),
    medium: pick(field(mapping.utmFields.medium), fromNative("utmMedium", "utm_medium", "medium")),
    campaign: pick(field(mapping.utmFields.campaign), fromNative("utmCampaign", "utm_campaign", "campaign")),
    content: pick(field(mapping.utmFields.content), fromNative("utmContent", "utm_content")),
    term: pick(field(mapping.utmFields.term), fromNative("utmTerm", "utm_term")),
    id: pick(field(mapping.utmFields.id), fromNative("utmId", "utm_id")),
    fbclid: pick(field(mapping.utmFields.fbclid), fromNative("fbclid")),
    adId: fromNative("adId", "ad_id"),
    campaignId: fromNative("campaignId", "campaign_id"),
  };
  const tags = Array.isArray(raw.tags) ? (raw.tags as unknown[]).map(text).filter(Boolean) : [];
  return { id, date, utm, tags, bookedField: field(mapping.bookedFieldKey) ?? null };
}

export function isMetaContact(c: Contact, mapping: GhlMapping) {
  if (c.utm.fbclid) return true;
  return [c.utm.source, c.utm.medium].some((v) => !!v && mapping.metaSources.test(v));
}

export const normalizeName = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export type MatchIndex = {
  adsById: Map<string, AdInfo>;
  adsByName: Map<string, AdInfo>;
  campaignsById: Map<string, CampaignInfo>;
  campaignsByName: Map<string, CampaignInfo>;
};

export function buildMatchIndex(ads: readonly AdInfo[], campaigns: readonly CampaignInfo[]): MatchIndex {
  const adsByName = new Map<string, AdInfo>();
  // Un nombre repetido en dos anuncios no sirve para identificar: se descarta.
  const dupes = new Set<string>();
  for (const a of ads) {
    const k = normalizeName(a.name);
    if (adsByName.has(k)) dupes.add(k);
    adsByName.set(k, a);
  }
  dupes.forEach((k) => adsByName.delete(k));
  return {
    adsById: new Map(ads.map((a) => [a.id, a])),
    adsByName,
    campaignsById: new Map(campaigns.map((c) => [c.id, c])),
    campaignsByName: new Map(campaigns.map((c) => [normalizeName(c.name), c])),
  };
}

export type MatchHow = "ad_id" | "ad_name" | "campaign_id" | "campaign_name" | "none";
export type Match = { adId: string | null; campaignId: string | null; market: MarketKey; how: MatchHow };

/** utm_content = ad.id → utm_id = campaign.id → nombres → sin atribuir. */
export function matchContact(c: Contact, index: MatchIndex): Match {
  const u = c.utm;
  for (const candidate of [u.content, u.adId]) {
    const ad = candidate ? index.adsById.get(candidate) : undefined;
    if (ad) return { adId: ad.id, campaignId: ad.campaignId, market: ad.market, how: "ad_id" };
  }
  const byName = u.content ? index.adsByName.get(normalizeName(u.content)) : undefined;
  if (byName) return { adId: byName.id, campaignId: byName.campaignId, market: byName.market, how: "ad_name" };

  for (const candidate of [u.id, u.campaignId, u.campaign]) {
    const camp = candidate ? index.campaignsById.get(candidate) : undefined;
    if (camp) return { adId: null, campaignId: camp.id, market: camp.market, how: "campaign_id" };
  }
  const campByName = u.campaign ? index.campaignsByName.get(normalizeName(u.campaign)) : undefined;
  if (campByName) return { adId: null, campaignId: campByName.id, market: campByName.market, how: "campaign_name" };

  return { adId: null, campaignId: null, market: classifyMarket(u.campaign ?? null), how: "none" };
}

const lower = (list: string[]) => new Set(list.map((s) => normalizeName(s)));
const TRUTHY = /^(s[ií]|yes|true|1|agendad[ao])$/i;
const NOT_BOOKED = new Set(["cancelled", "canceled", "invalid"]);

export type Quality = { mql: boolean; booked: boolean; attended: boolean };

/** IDs de etapa que cuentan para cada métrica (ya resueltos desde los nombres, ver stages.ts). */
export type QualityStageIds = { mql: string[]; booked: string[]; attended: string[] };
const NO_STAGES: QualityStageIds = { mql: [], booked: [], attended: [] };

/** `stages` = etapas en las que están hoy las oportunidades del contacto. */
export function qualify(c: Contact, stages: string[], appointments: Appointment[], mapping: GhlMapping, stageIds: QualityStageIds = NO_STAGES): Quality {
  const tags = lower(c.tags);
  const hasTag = (list: string[]) => [...lower(list)].some((t) => tags.has(t));
  const hasStage = (list: string[]) => list.some((s) => stages.includes(s));

  const attended = appointments.some((a) => a.status === "showed") || hasTag(mapping.attendedTags) || hasStage(stageIds.attended);
  const booked =
    attended ||
    appointments.some((a) => !NOT_BOOKED.has(a.status)) ||
    hasTag(mapping.bookedTags) ||
    hasStage(stageIds.booked) ||
    (!!c.bookedField && TRUTHY.test(c.bookedField.trim()));
  const mql = hasTag(mapping.mqlTags) || hasStage(stageIds.mql);
  return { mql, booked, attended };
}

export type AttributedLead = { contact: Contact; match: Match; quality: Quality };

/** Suma los leads atribuidos por día, anuncio, campaña y mercado (solo los del rango). */
export function leadsToRows(leads: readonly AttributedLead[], range: DateRange): FactRow[] {
  const map = new Map<string, FactRow>();
  for (const { contact, match, quality } of leads) {
    if (contact.date < range.since || contact.date > range.until) continue;
    const key = `${contact.date}|${match.adId ?? "-"}|${match.campaignId ?? "-"}|${match.market}`;
    let row = map.get(key);
    if (!row) {
      row = {
        date: contact.date,
        adId: match.adId,
        campaignId: match.campaignId,
        market: match.market,
        spend: 0,
        impressions: 0,
        clicks: 0,
        lpv: 0,
        metaLeads: 0,
        leads: 0,
        mql: 0,
        booked: 0,
        attended: 0,
      };
      map.set(key, row);
    }
    row.leads += 1;
    row.mql += quality.mql ? 1 : 0;
    row.booked += quality.booked ? 1 : 0;
    row.attended += quality.attended ? 1 : 0;
  }
  return [...map.values()];
}

/** Une las filas de Meta (inversión) con las de GHL (leads) por día y anuncio. */
export function mergeRows(metaRows: readonly FactRow[], ghlRows: readonly FactRow[]): FactRow[] {
  const map = new Map<string, FactRow>();
  const key = (r: FactRow) => `${r.date}|${r.adId ?? "-"}|${r.campaignId ?? "-"}|${r.market}`;
  for (const r of metaRows) map.set(key(r), { ...r });
  for (const r of ghlRows) {
    const existing = map.get(key(r));
    if (existing) {
      existing.leads += r.leads;
      existing.mql += r.mql;
      existing.booked += r.booked;
      existing.attended += r.attended;
    } else {
      map.set(key(r), { ...r });
    }
  }
  return [...map.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
