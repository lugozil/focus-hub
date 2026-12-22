import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMatchIndex, isMetaContact, leadsToRows, matchContact, mergeRows, normalizeContact, qualify } from "./attribution.ts";
import { getGhlMapping } from "../config/ghl-mapping.ts";
import { classifyMarket } from "../config/markets.ts";
import type { AdInfo, CampaignInfo, FactRow } from "./types.ts";

const mapping = getGhlMapping({});
const campaigns: CampaignInfo[] = [
  { id: "c1", name: "[MIA] Performance · Mapa de Fugas", market: "miami" },
  { id: "c2", name: "[PR] Studio", market: "pr" },
];
const ads: AdInfo[] = [
  { id: "111", name: "VSL 60s", campaignId: "c1", campaignName: campaigns[0].name, market: "miami", thumbnailUrl: null },
  { id: "222", name: "Reel SUV", campaignId: "c2", campaignName: "[PR] Studio", market: "pr", thumbnailUrl: null },
];
const index = buildMatchIndex(ads, campaigns);
const fieldIds = { "contact.fuente": "f1", "contact.nombre_de_campaa": "f2", "contact.ad_id": "f3", "contact.id_de_campaa": "f4", "contact.cita_agendada": "f5" };

const raw = (fields: Record<string, string>, extra: Record<string, unknown> = {}) => ({
  id: "ct1",
  dateAdded: "2027-01-05T02:30:00.000Z", // 4 ene a las 10:30 p. m. en Puerto Rico
  tags: [],
  customFields: Object.entries(fields).map(([id, value]) => ({ id, value })),
  ...extra,
});

test("normaliza campos UTM y fecha local", () => {
  const c = normalizeContact(raw({ f1: "facebook", f3: "111" }), fieldIds, mapping, "America/Puerto_Rico")!;
  assert.equal(c.date, "2027-01-04");
  assert.equal(c.utm.source, "facebook");
  assert.equal(c.utm.content, "111");
  assert.equal(isMetaContact(c, mapping), true);
});

test("usa la atribución nativa de GHL si no hay campos", () => {
  const c = normalizeContact(raw({}, { attributionSource: { utmSource: "ig", utmContent: "222" } }), fieldIds, mapping, "UTC")!;
  assert.equal(isMetaContact(c, mapping), true);
  assert.equal(matchContact(c, index).adId, "222");
});

test("contactos que no vienen de Meta se excluyen", () => {
  const c = normalizeContact(raw({ f1: "google" }), fieldIds, mapping, "UTC")!;
  assert.equal(isMetaContact(c, mapping), false);
  const fb = normalizeContact(raw({}, { attributionSource: { fbclid: "abc" } }), fieldIds, mapping, "UTC")!;
  assert.equal(isMetaContact(fb, mapping), true);
});

test("cascada de coincidencia: ad_id → campaign_id → nombre → sin atribuir", () => {
  const n = (fields: Record<string, string>) => normalizeContact(raw(fields), fieldIds, mapping, "UTC")!;
  assert.deepEqual(matchContact(n({ f3: "111" }), index), { adId: "111", campaignId: "c1", market: "miami", how: "ad_id" });
  assert.equal(matchContact(n({ f3: "vsl 60s" }), index).how, "ad_name");
  assert.deepEqual(matchContact(n({ f4: "c2" }), index), { adId: null, campaignId: "c2", market: "pr", how: "campaign_id" });
  assert.equal(matchContact(n({ f2: "[mia] performance · mapa de fugas" }), index).how, "campaign_name");
  assert.deepEqual(matchContact(n({ f2: "[PR] Campaña vieja" }), index), { adId: null, campaignId: null, market: "pr", how: "none" });
  assert.equal(matchContact(n({}), index).market, "none");
});

test("calificación: etiquetas, citas y campo de cita", () => {
  const base = normalizeContact(raw({}), fieldIds, mapping, "UTC")!;
  assert.deepEqual(qualify({ ...base, tags: ["MQL"] }, [], [], mapping), { mql: true, booked: false, attended: false });
  assert.deepEqual(qualify(base, [], [{ status: "confirmed", startTime: null }], mapping), { mql: false, booked: true, attended: false });
  assert.deepEqual(qualify(base, [], [{ status: "cancelled", startTime: null }], mapping), { mql: false, booked: false, attended: false });
  assert.deepEqual(qualify(base, [], [{ status: "showed", startTime: null }], mapping), { mql: false, booked: true, attended: true });
  const conCampo = normalizeContact(raw({ f5: "sí" }), fieldIds, mapping, "UTC")!;
  assert.equal(qualify(conCampo, [], [], mapping).booked, true);
  const porEtapa = getGhlMapping({ GHL_MQL_STAGE_IDS: "st-mql" });
  assert.equal(qualify(base, ["st-mql"], [], porEtapa).mql, true);
});

test("leadsToRows respeta el rango y mergeRows suma sobre la fila de Meta", () => {
  const c = normalizeContact(raw({ f1: "facebook", f3: "111" }), fieldIds, mapping, "UTC")!;
  const lead = { contact: c, match: matchContact(c, index), quality: { mql: true, booked: true, attended: false } };
  const rows = leadsToRows([lead, { ...lead, contact: { ...c, date: "2027-02-01" } }], { since: "2027-01-01", until: "2027-01-31" });
  assert.equal(rows.length, 1);
  const meta: FactRow = { date: c.date, adId: "111", campaignId: "c1", market: "miami", spend: 20, impressions: 1000, clicks: 10, lpv: 5, metaLeads: 1, leads: 0, mql: 0, booked: 0, attended: 0 };
  const merged = mergeRows([meta], rows);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].leads, 1);
  assert.equal(merged[0].spend, 20);
});

test("clasificación de mercado por nombre", () => {
  assert.equal(classifyMarket("[MIA] Performance"), "miami");
  assert.equal(classifyMarket("[ PR ] Studio"), "pr");
  assert.equal(classifyMarket("Campaña Puerto Rico"), "pr");
  assert.equal(classifyMarket("Promo navidad"), "none");
  assert.equal(classifyMarket(null), "none");
});

test("claves de campos: por defecto las de la subcuenta, sobrescribibles y apagables", () => {
  assert.equal(mapping.utmFields.source, "contact.fuente");
  assert.equal(mapping.utmFields.medium, null);
  const custom = getGhlMapping({ GHL_FIELD_UTM_CONTENT: "contact.id_del_anuncio", GHL_FIELD_UTM_SOURCE: "" });
  assert.equal(custom.utmFields.content, "contact.id_del_anuncio");
  assert.equal(custom.utmFields.source, null);
  const c = normalizeContact(raw({ f1: "facebook" }, { attributionSource: { utmSource: "ig" } }), fieldIds, custom, "UTC")!;
  assert.equal(c.utm.source, "ig"); // sin campo de fuente, cae a la atribución nativa
});

test("las reglas de calidad se explican en palabras", async () => {
  const { describeQualityRules } = await import("../config/ghl-mapping.ts");
  const r = describeQualityRules(getGhlMapping({}));
  assert.equal(r.mql, "tiene la etiqueta «mql» o «lead calificado»");
  assert.match(r.booked, /^tiene una cita no cancelada/);
  const staged = describeQualityRules(getGhlMapping({ GHL_MQL_TAGS: "", GHL_MQL_STAGE_IDS: "s1" }), { s1: "Calificado" });
  assert.equal(staged.mql, "está en la etapa «Calificado» del pipeline");
  assert.equal(describeQualityRules(getGhlMapping({ GHL_MQL_TAGS: "" })).mql, null);
});
