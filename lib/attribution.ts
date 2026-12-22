// Atribución de anuncios (UTM y fbclid) para cruzar los leads de GHL con Meta Ads.
// Se usa en el navegador (landings) y en el servidor (/api/lead).

export const ATTRIBUTION_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "utm_id",
  "fbclid",
] as const;

export type AttributionKey = (typeof ATTRIBUTION_KEYS)[number];
export type Attribution = Partial<Record<AttributionKey, string>>;

const STORAGE_KEY = "fh_attr";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_LENGTH = 200;

/** Deja solo textos no vacíos, recortados y de largo razonable. */
export function cleanAttribution(input: unknown): Attribution {
  if (!input || typeof input !== "object") return {};
  const source = input as Record<string, unknown>;
  const out: Attribution = {};
  for (const key of ATTRIBUTION_KEYS) {
    const value = source[key];
    if (typeof value !== "string") continue;
    const trimmed = value.trim().slice(0, MAX_LENGTH);
    if (trimmed) out[key] = trimmed;
  }
  return out;
}

/**
 * Guarda la atribución de la URL actual (si trae UTM o fbclid). Si la URL no
 * trae nada, se conserva la última guardada mientras no venza (30 días), para
 * no perder el anuncio de origen cuando la persona vuelve sin parámetros.
 */
export function captureAttribution() {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = cleanAttribution(Object.fromEntries(ATTRIBUTION_KEYS.map((k) => [k, params.get(k) ?? ""])));
    if (Object.keys(fromUrl).length === 0) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...fromUrl, at: Date.now() }));
  } catch {
    // Sin localStorage (modo privado estricto): no se guarda nada.
  }
}

/** Atribución guardada para enviarla junto con el lead ({} si no hay o venció). */
export function getAttribution(): Attribution {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const saved = JSON.parse(raw) as Record<string, unknown>;
    if (typeof saved.at !== "number" || Date.now() - saved.at > TTL_MS) {
      localStorage.removeItem(STORAGE_KEY);
      return {};
    }
    return cleanAttribution(saved);
  } catch {
    return {};
  }
}
