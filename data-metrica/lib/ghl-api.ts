// Cliente de la API v2 de HighLevel (LeadConnector). Solo servidor: usa el
// token de una Private Integration. No importa nada de Next.

import type { DateRange } from "./types.ts";
import type { PipelineInfo } from "./stages.ts";
import { addDays } from "./dates.ts";

// GHL_API_URL_TEST solo sirve para probar en local contra un servidor simulado: en producción se ignora.
const BASE_URL = (process.env.NODE_ENV !== "production" && process.env.GHL_API_URL_TEST) || "https://services.leadconnectorhq.com";
const API_VERSION = "2021-07-28";
const TIMEOUT_MS = 30_000;
const PAGE_LIMIT = 100;
const MAX_PAGES = 100;
const CONCURRENCY = 4;

export type GhlConfig = { token: string; locationId: string };

export function getGhlConfig(env: Record<string, string | undefined> = process.env): GhlConfig | null {
  const token = env.GHL_API_KEY?.trim();
  const locationId = env.GHL_LOCATION_ID?.trim();
  if (!token || !locationId) return null;
  return { token, locationId };
}

export type GhlErrorKind = "auth" | "permission" | "rate_limit" | "invalid" | "network" | "unknown";

export class GhlApiError extends Error {
  kind: GhlErrorKind;
  status: number | null;
  constructor(message: string, kind: GhlErrorKind, status: number | null = null) {
    super(message);
    this.name = "GhlApiError";
    this.kind = kind;
    this.status = status;
  }
}

export function describeGhlError(error: unknown): string {
  if (error instanceof GhlApiError) {
    switch (error.kind) {
      case "auth":
        return "GoHighLevel rechazó la API key (401). Revisa GHL_API_KEY (token de Private Integration).";
      case "permission":
        return "La Private Integration de GHL no tiene los permisos necesarios o no pertenece a GHL_LOCATION_ID (403).";
      case "rate_limit":
        return "GoHighLevel limitó las consultas (429). Espera un minuto y vuelve a sincronizar.";
      case "invalid":
        return `GoHighLevel no aceptó la consulta: ${error.message}`;
      case "network":
        return "No se pudo conectar con GoHighLevel (red o tiempo de espera agotado).";
      default:
        return `Error de GoHighLevel: ${error.message}`;
    }
  }
  return "Error inesperado al consultar GoHighLevel.";
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function ghlFetch<T = Record<string, unknown>>(
  cfg: GhlConfig,
  path: string,
  init: { method?: "GET" | "POST"; query?: Record<string, string>; body?: unknown } = {},
  attempt = 0
): Promise<T> {
  const url = new URL(`${BASE_URL}${path}`);
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Version: API_VERSION,
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    if (attempt < 2) {
      await sleep(800 * (attempt + 1));
      return ghlFetch(cfg, path, init, attempt + 1);
    }
    throw new GhlApiError("network", "network");
  }

  if (res.status === 429 || res.status >= 500) {
    if (attempt < 4) {
      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1200 * 2 ** attempt);
      return ghlFetch(cfg, path, init, attempt + 1);
    }
    throw new GhlApiError(`HTTP ${res.status}`, res.status === 429 ? "rate_limit" : "network", res.status);
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message = typeof body.message === "string" ? body.message : Array.isArray(body.message) ? body.message.join("; ") : `HTTP ${res.status}`;
    const kind: GhlErrorKind = res.status === 401 ? "auth" : res.status === 403 ? "permission" : res.status === 400 || res.status === 422 ? "invalid" : "unknown";
    throw new GhlApiError(message, kind, res.status);
  }
  return body as T;
}

/** fieldKey («contact.utm_campaign») → id del campo personalizado. */
export async function getCustomFieldIds(cfg: GhlConfig): Promise<Record<string, string>> {
  const body = await ghlFetch<{ customFields?: { id?: string; fieldKey?: string }[] }>(cfg, `/locations/${cfg.locationId}/customFields`);
  const out: Record<string, string> = {};
  for (const f of body.customFields ?? []) {
    if (f.id && f.fieldKey) out[f.fieldKey] = f.id;
  }
  return out;
}

export type RawContact = Record<string, unknown> & { id?: string };

/**
 * Contactos creados en el rango. Se pide con un día de margen a cada lado (la
 * API filtra en UTC) y luego se recorta por fecha local en attribution.ts.
 */
export async function searchContacts(cfg: GhlConfig, range: DateRange): Promise<RawContact[]> {
  const gte = `${addDays(range.since, -1)}T00:00:00.000Z`;
  const lte = `${addDays(range.until, 1)}T23:59:59.999Z`;
  const out: RawContact[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const body = await ghlFetch<{ contacts?: RawContact[]; total?: number }>(cfg, "/contacts/search", {
      method: "POST",
      body: {
        locationId: cfg.locationId,
        page,
        pageLimit: PAGE_LIMIT,
        filters: [{ field: "dateAdded", operator: "range", value: { gte, lte } }],
        sort: [{ field: "dateAdded", direction: "asc" }],
      },
    });
    const contacts = body.contacts ?? [];
    out.push(...contacts);
    if (contacts.length < PAGE_LIMIT || (typeof body.total === "number" && out.length >= body.total)) break;
  }
  return out;
}

/** contactId → etapas (pipelineStageId) de sus oportunidades en el pipeline. */
export async function getOpportunityStages(cfg: GhlConfig, pipelineId: string | null): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (let page = 1; page <= MAX_PAGES; page++) {
    const query: Record<string, string> = { location_id: cfg.locationId, limit: String(PAGE_LIMIT), page: String(page) };
    if (pipelineId) query.pipeline_id = pipelineId;
    const body = await ghlFetch<{ opportunities?: Record<string, unknown>[]; meta?: { total?: number } }>(cfg, "/opportunities/search", { query });
    const list = body.opportunities ?? [];
    for (const o of list) {
      const contact = o.contact as { id?: string } | undefined;
      const contactId = (typeof o.contactId === "string" && o.contactId) || contact?.id;
      const stage = typeof o.pipelineStageId === "string" ? o.pipelineStageId : null;
      if (!contactId || !stage) continue;
      (out[contactId] ??= []).push(stage);
    }
    if (list.length < PAGE_LIMIT) break;
  }
  return out;
}

/** Pipelines de la subcuenta con sus etapas en el orden del embudo. */
export async function getPipelines(cfg: GhlConfig): Promise<PipelineInfo[]> {
  type RawStage = { id?: string; name?: string; position?: number };
  const body = await ghlFetch<{ pipelines?: { id?: string; name?: string; stages?: RawStage[] }[] }>(cfg, "/opportunities/pipelines", {
    query: { locationId: cfg.locationId },
  });
  return (body.pipelines ?? []).flatMap((p) => {
    if (!p.id || !p.name) return [];
    const stages = (p.stages ?? [])
      .map((st, i) => ({ id: st.id, name: st.name, order: typeof st.position === "number" ? st.position : i }))
      .filter((st): st is { id: string; name: string; order: number } => !!st.id && !!st.name)
      .sort((x, y) => x.order - y.order)
      .map(({ id, name }) => ({ id, name }));
    return [{ id: p.id, name: p.name, stages }];
  });
}

export type Appointment = { status: string; startTime: string | null };

/** Citas de cada contacto (GET /contacts/{id}/appointments), 4 a la vez. */
export async function getAppointments(cfg: GhlConfig, contactIds: string[]): Promise<Record<string, Appointment[]>> {
  const out: Record<string, Appointment[]> = {};
  let next = 0;
  const worker = async () => {
    while (next < contactIds.length) {
      const id = contactIds[next++];
      const body = await ghlFetch<{ events?: Record<string, unknown>[] }>(cfg, `/contacts/${encodeURIComponent(id)}/appointments`);
      out[id] = (body.events ?? []).map((e) => ({
        status: String(e.appointmentStatus ?? e.status ?? "").toLowerCase(),
        startTime: typeof e.startTime === "string" ? e.startTime : null,
      }));
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, contactIds.length) }, worker));
  return out;
}
