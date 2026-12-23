// Verifica las credenciales de Meta y GoHighLevel sin levantar el dashboard.
// Uso: npm run check   (lee .env.local si existe)
// Nunca imprime tokens: solo si están presentes y qué responde cada API.

import { DEFAULT_TIMEZONE, presetRange, todayIn } from "../lib/dates.ts";
import { describeMetaError, getAccountInfo, getInsights, getMetaConfig } from "../lib/meta-api.ts";
import { describeGhlError, getCustomFieldIds, getGhlConfig, getPipelines, searchContacts } from "../lib/ghl-api.ts";
import { resolveStages } from "../lib/stages.ts";
import { getGhlMapping } from "../config/ghl-mapping.ts";

const ok = (msg: string) => console.log(`  ✓ ${msg}`);
const bad = (msg: string) => console.log(`  ✗ ${msg}`);
const info = (msg: string) => console.log(`  · ${msg}`);
let failures = 0;

const last7 = presetRange("last7", todayIn(process.env.DASHBOARD_TIMEZONE?.trim() || DEFAULT_TIMEZONE));

console.log("\nAcceso");
if (process.env.DASHBOARD_PASSWORD?.trim()) ok("DASHBOARD_PASSWORD definida");
else {
  bad("Falta DASHBOARD_PASSWORD: en producción nadie podrá entrar.");
  failures++;
}

console.log("\nMeta Ads");
const meta = getMetaConfig();
if (!meta) {
  info("Sin configurar (faltan META_ACCESS_TOKEN y/o META_AD_ACCOUNT_ID): el dashboard usará otra fuente o el modo demo.");
} else {
  info(`Cuenta ${meta.accountId} · API ${meta.version}${meta.appSecret ? " · con appsecret_proof" : ""}`);
  try {
    const account = await getAccountInfo(meta);
    ok(`Token válido. Cuenta «${account.name}» · ${account.currency} · ${account.timezone ?? "zona desconocida"}`);
    if (account.status !== 1) info(`account_status = ${account.status} (1 = activa). Revisa la cuenta en Business Manager.`);
    const rows = await getInsights(meta, { level: "account", range: last7, timeIncrement: "all_days", fields: ["spend", "impressions"] });
    const spend = rows.reduce((a, r) => a + Number(r.spend ?? 0), 0);
    ok(`Permiso ads_read OK. Inversión ${last7.since} → ${last7.until}: ${spend.toFixed(2)} ${account.currency}`);
  } catch (error) {
    bad(describeMetaError(error));
    failures++;
  }
}

console.log("\nGoHighLevel");
const ghl = getGhlConfig();
if (!ghl) {
  info("Sin configurar (faltan GHL_API_KEY y/o GHL_LOCATION_ID): los leads saldrán del píxel de Meta y no habrá MQL.");
} else {
  try {
    const fields = await getCustomFieldIds(ghl);
    ok(`API key válida para la subcuenta ${ghl.locationId}.`);
    const mapping = getGhlMapping();
    for (const [name, key] of Object.entries(mapping.utmFields)) {
      if (!key) continue;
      if (fields[key]) ok(`Campo ${key} encontrado (${name})`);
      else info(`Campo ${key} no existe en GHL: crea el campo personalizado y mapéalo en el webhook (ver README).`);
    }
    if (mapping.bookedFieldKey && !fields[mapping.bookedFieldKey]) info(`Campo ${mapping.bookedFieldKey} no existe (opcional: llamadas agendadas también se leen de las citas).`);
    const contacts = await searchContacts(ghl, last7);
    ok(`Búsqueda de contactos OK: ${contacts.length} contactos creados entre ${last7.since} y ${last7.until} (±1 día).`);
    if (mapping.mqlTags.length) info(`Calificado por etiqueta: ${mapping.mqlTags.join(", ")}`);
    if (mapping.mqlStages.length + mapping.bookedStages.length + mapping.attendedStages.length) {
      const pipelines = await getPipelines(ghl);
      const res = resolveStages(pipelines, mapping);
      for (const w of res.warnings) bad(w);
      if (res.warnings.length) failures++;
      const shown = res.pipeline ? pipelines.filter((p) => p.id === res.pipeline!.id) : pipelines;
      for (const p of shown) {
        info(`Pipeline «${p.name}» (qué cuenta en cada etapa):`);
        p.stages.forEach((st, i) => {
          const uses = [
            res.mql.ids.includes(st.id) && "calificado",
            res.booked.ids.includes(st.id) && "llamada agendada",
            res.attended.ids.includes(st.id) && "asistencia",
          ].filter(Boolean);
          console.log(`      ${i + 1}. ${st.name}${uses.length ? `  ✓ ${uses.join(" · ")}` : ""}`);
        });
      }
      if (res.mql.ids.length) ok(`Calificado = etapa ${res.mql.names.map((n) => `«${n}»`).join(", ")}${res.mql.laterNames.length ? " o posterior" : ""}.`);
      if (res.attended.ids.length) ok(`Asistencia = etapa ${res.attended.names.map((n) => `«${n}»`).join(", ")}${res.attended.laterNames.length ? " o posterior" : ""}.`);
    }
  } catch (error) {
    bad(describeGhlError(error));
    failures++;
  }
}

console.log(failures ? `\n${failures} problema(s) por resolver.\n` : "\nTodo listo.\n");
process.exit(failures ? 1 : 0);
