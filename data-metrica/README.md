# Performance de Marketing · Q1 2027

Dashboard interno de FOCUS Hub que cruza **Meta Ads** (inversión, alcance, clics, visitas) con **GoHighLevel** (leads, MQL, llamadas y asistencias) por UTM, para los mercados **Miami** y **Puerto Rico**. Sin cargas manuales: los datos se piden a las APIs y se guardan en caché 30 minutos.

Fuera de alcance, a propósito: clientes cerrados, CAC, revenue, closed-won y ROAS. No hay tarjetas, gráficos, columnas ni endpoints de ventas.

Es una app Next.js independiente (no forma parte de focushub.one) y se despliega como **su propio proyecto de Vercel**.

## Arranque local

```bash
cd data-metrica
npm install
cp .env.example .env.local      # rellena lo que tengas; vacío = modo demo
npm run dev -- -p 3410          # http://localhost:3410
```

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` / `npm start` | Build y servidor de producción |
| `npm test` | Pruebas de fórmulas, fechas, atribución, filtros y CSV |
| `npm run typecheck` | TypeScript sin emitir |
| `npm run check` | Prueba las credenciales de Meta y GHL sin abrir el dashboard (no imprime tokens) |

**Modos** (insignia junto al título):

- **Demo**: sin variables de Meta ni de GHL. Datos de ejemplo coherentes con la meta de $4,500.
- **Live API**: Meta y GHL responden.
- **Parcial**: solo una fuente responde o está configurada. Lo que falta se muestra como «Requiere …», nunca como 0.
- **Error**: hay credenciales pero ninguna API responde. Se muestra el motivo y «Reintentar»; nunca datos inventados.

## 1. Meta Ads: token del System User

1. En [Business Settings](https://business.facebook.com/settings) → **Usuarios → Usuarios del sistema** → *Agregar* (rol Empleado basta).
2. **Asignar activos** → Cuentas publicitarias → la cuenta de FOCUS Hub con permiso *Ver rendimiento*.
3. Necesitas una app de Meta (tipo *Business*) conectada al mismo Business Manager. En el System User → **Generar token** → elige la app → permiso **`ads_read`** → caducidad **Nunca**.
4. Copia el token en `META_ACCESS_TOKEN` y el ID de la cuenta (Ads Manager, con o sin `act_`) en `META_AD_ACCOUNT_ID`.
5. `npm run check` debe mostrar el nombre de la cuenta y la inversión de los últimos 7 días.

La versión de la API va en `META_API_VERSION` (por defecto `v26.0`). La v25.0 deja de funcionar alrededor del 23 de febrero de 2027: no la uses.

### Parámetros de URL de cada anuncio

En cada anuncio → *Seguimiento* → **Parámetros de URL**:

```
utm_source=facebook&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_id={{campaign.id}}&utm_content={{ad.id}}&utm_term={{adset.name}}
```

`utm_content={{ad.id}}` permite atribuir cada lead a su anuncio exacto. Sin él, el lead se atribuye a la campaña (`utm_id`) o queda como «Sin atribuir».

### Convención de nombres de campaña

El mercado sale del nombre de la campaña: **`[MIA] …`** para Miami y **`[PR] …`** para Puerto Rico (también se reconocen «Miami» y «Puerto Rico»). Para campañas con otro nombre, añade su ID en `CAMPAIGN_MARKET_OVERRIDES` de `config/markets.ts`. Las campañas sin mercado aparecen con un aviso.

## 2. GoHighLevel: Private Integration

1. En la subcuenta → **Settings → Private Integrations → Create new integration**.
2. Permisos (solo lectura): `contacts.readonly`, `opportunities.readonly`, `calendars/events.readonly`, `locations/customFields.readonly`.
3. Copia el token en `GHL_API_KEY` y el Location ID (Settings → Business Profile) en `GHL_LOCATION_ID`.

### Campos UTM del contacto

Se usan los campos que ya existen en la carpeta **Advertising Source Info** (contacto). Solo falta crear **Ad ID** (texto de una línea; su clave debe quedar `contact.ad_id`).

| Dato del webhook | Campo en GHL | Clave |
|---|---|---|
| `utm_source` | Media Source | `contact.fuente` |
| `utm_campaign` | Campaign Name | `contact.nombre_de_campaa` |
| `utm_id` | Campaign ID | `contact.id_de_campaa` |
| `utm_term` | Ad Set Name | `contact.nombre_del_ad_set` |
| `utm_content` | **Ad ID** (nuevo) | `contact.ad_id` |
| `fbclid` | Facebook Click ID | `contact.facebook_click_id` |
| `utm_medium` | — (no hace falta) | — |

Las landings `/contacto-b` y `/studio` ya envían esos datos en el webhook entrante (se guardan 30 días en el navegador; si la persona vuelve desde otro anuncio, cuenta el más reciente). En el workflow de GHL que recibe ese webhook:

1. En el disparador *Inbound Webhook*, carga una petición de muestra que ya traiga los `utm_*` (la muestra vieja no los tiene y no aparecerían para mapear).
2. En la acción que crea el contacto, **mapea cada dato a su campo** según la tabla.

`npm run check` dice qué campos faltan. Si cambias alguna clave, defínela con `GHL_FIELD_*` (ver `.env.example`). Como respaldo también se lee la atribución nativa de GHL (`attributionSource`).

### Qué cuenta como MQL, llamada y asistencia

| Métrica | Regla (configurable en `.env`) |
|---|---|
| **Lead** | Contacto creado en el rango cuya fuente es Meta (`utm_source` facebook/fb/instagram/ig/meta, o tiene `fbclid`) |
| **MQL (calificado)** | Su oportunidad está en la etapa **Application Meeting** del pipeline **[1]-Conversion Pipeline**, o en una etapa posterior (`GHL_PIPELINE`, `GHL_MQL_STAGES`). Opcional: etiquetas en `GHL_MQL_TAGS` |
| **Llamada agendada** | Tiene una cita no cancelada, o etiqueta/etapa de `GHL_BOOKED_*`, o el campo `cita_agendada` = «sí» |
| **Asistencia** | Su oportunidad está en **Application Meeting** (el equipo la mueve ahí cuando el lead asistió a la reunión) o en una posterior (`GHL_ATTENDED_STAGES`), o tiene una cita con estado *showed* |

Calificado y asistencia usan hoy la misma etapa: en FOCUS Hub el lead queda calificado al asistir a la reunión. Las etapas posteriores cuentan en ambas reglas (`GHL_INCLUDE_LATER_STAGES`; para descartar alguna, `GHL_EXCLUDE_STAGES`). El embudo no tiene etapas posteriores negativas (confirmado el 23 dic 2026).

Pipeline y etapas se escriben por nombre, como aparecen en GHL; al sincronizar se buscan en `/opportunities/pipelines` (sin distinguir mayúsculas, tildes ni letras dobles: «Aplication» = «Application»). Las etapas posteriores se cuentan para que un lead no deje de ser calificado cuando avanza en el embudo. `npm run check` imprime el pipeline con las etapas que cuentan marcadas con ✓. Si un nombre no existe, el dashboard lo avisa con la lista de nombres que sí hay. Si hay 5 o más leads y ningún calificado, también avisa.

## 3. Cómo se calculan las métricas

- **Fuente de verdad**: leads, MQL, llamadas y asistencias salen de **GHL**. Los leads del píxel de Meta se muestran solo como referencia. Sin GHL, los leads salen del píxel y no hay métricas de calidad.
- **Cohorte**: se cuentan los contactos captados en el rango y la etapa en que están hoy. Por eso MQL nunca supera a Leads y los números de semanas pasadas pueden subir mientras el equipo califica.
- **Atribución**: `utm_content` = ID del anuncio → `utm_id` = ID de la campaña → nombre de la campaña → «Sin atribuir» (con mercado por el prefijo de `utm_campaign` si lo tiene).
- **Alcance**: es de personas únicas y no se puede sumar. Con un filtro de mercado o de varias campañas se muestra la suma de campañas, marcada con «≈».
- **Metas Q1**: las de volumen (INV $4,500, 30 leads, 12 MQL) se prorratean a los días del rango y se ocultan cuando hay filtros (son de la cuenta completa). Las de umbral (CPL < $150, CVR ≥ 1.5 %, CPQL < $375) se comparan directo. Se editan en `config/targets.ts`.
- **Comparación**: período anterior de igual duración o uno personalizado. Los costos (CPL, CPQL, CPCA, CPA\*) en verde cuando bajan; la inversión, en gris.

## 4. Caché y sincronización

Cada combinación de rangos se guarda 30 minutos en la caché del servidor. **Sincronizar ahora** la invalida y vuelve a pedir todo. Si una fuente falla, el resultado se vuelve a pedir a los pocos segundos.

## 5. Despliegue en Vercel (proyecto propio)

> Hazlo **desde `data-metrica/`**. Nunca enlaces esta carpeta al proyecto `focus-hub` del sitio.

```bash
cd data-metrica
vercel link                      # crea un proyecto nuevo, p. ej. focushub-metrica
vercel env add DASHBOARD_PASSWORD production
vercel env add META_ACCESS_TOKEN production
vercel env add META_AD_ACCOUNT_ID production
vercel env add GHL_API_KEY production
vercel env add GHL_LOCATION_ID production
# …y las opcionales que uses (ver .env.example)
vercel deploy --prod
```

Si conectas el repositorio de Git en lugar de la CLI, configura **Root Directory = `data-metrica`** en el proyecto nuevo.

## API interna

Ambas rutas exigen la sesión (sin cookie responden 401) y no se guardan en caché del navegador.

- `GET /api/marketing?since=AAAA-MM-DD&until=AAAA-MM-DD&cmp=prev|custom|off[&cmpSince=…&cmpUntil=…]`: el payload completo del dashboard.
- `GET /api/meta/insights?level=account|campaign|ad&since=…&until=…&time_increment=1|7|monthly|all_days`: insights de Meta normalizados (spend, reach, impressions, clicks, ctr, visitas, leads).

## Estructura

```
config/   markets.ts (Miami/PR) · targets.ts (metas Q1) · ghl-mapping.ts (campos y reglas de GHL)
lib/      meta-api.ts · ghl-api.ts · attribution.ts · metrics.ts · data.ts (caché y modos) · mock.ts (demo)
app/      page.tsx · login/ · api/marketing · api/meta/insights · actions.ts (sincronizar, salir)
components/  Dashboard · ControlsBar · Overview (resumen) · Collapsible · Blocks (bloques 1 y 2) · Goal · MiniCharts · EvolutionChart · MarketSplit · TopCreatives · BreakdownTable · DetailTables
proxy.ts  protege todas las rutas con la contraseña
```
