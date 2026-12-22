// Acceso con contraseña simple (DASHBOARD_PASSWORD) y cookie firmada con
// HMAC-SHA256. Funciona en proxy.ts, route handlers y server actions.

export const SESSION_COOKIE = "fh_metrica_session";
export const SESSION_DAYS = 30;

const encoder = new TextEncoder();

function secret() {
  const explicit = process.env.DASHBOARD_SESSION_SECRET?.trim();
  const password = process.env.DASHBOARD_PASSWORD?.trim();
  if (explicit) return explicit;
  // Sin secreto propio, la firma se deriva de la contraseña: cambiarla cierra todas las sesiones.
  return password ? `fh-metrica:${password}` : null;
}

export function passwordConfigured() {
  return Boolean(process.env.DASHBOARD_PASSWORD?.trim());
}

/** En desarrollo sin contraseña se deja pasar; en producción sin contraseña, nunca. */
export function authDisabledInDev() {
  return !passwordConfigured() && process.env.NODE_ENV !== "production";
}

async function hmacHex(key: string, message: string) {
  const cryptoKey = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Comparación en tiempo constante de dos textos del mismo largo. */
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function checkPassword(candidate: string) {
  const password = process.env.DASHBOARD_PASSWORD?.trim();
  if (!password) return false;
  // Se comparan los hashes para no filtrar el largo de la contraseña.
  return safeEqual(await sha256Hex(candidate), await sha256Hex(password));
}

export async function createSessionValue(now = Date.now()) {
  const key = secret();
  if (!key) throw new Error("auth-not-configured");
  const expires = now + SESSION_DAYS * 86_400_000;
  return `${expires}.${await hmacHex(key, `v1.${expires}`)}`;
}

export async function verifySessionValue(value: string | undefined | null, now = Date.now()) {
  if (authDisabledInDev()) return true;
  const key = secret();
  if (!key || !value) return false;
  const [expiresText, signature] = value.split(".");
  const expires = Number(expiresText);
  if (!Number.isFinite(expires) || expires < now || !signature) return false;
  return safeEqual(signature, await hmacHex(key, `v1.${expires}`));
}

/** Lee la cookie de sesión de un Request (route handlers). */
export function sessionFromRequest(request: Request) {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/** Solo rutas internas como destino después del login. */
export function safeNext(next: unknown) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}
