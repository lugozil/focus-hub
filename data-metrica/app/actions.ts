"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { SESSION_COOKIE, verifySessionValue } from "@/lib/auth.ts";
import { CACHE_TAG } from "@/lib/data.ts";

/** «Sincronizar ahora»: invalida la caché de Meta y GHL; la siguiente consulta trae datos frescos. */
export async function syncNow() {
  const store = await cookies();
  if (!(await verifySessionValue(store.get(SESSION_COOKIE)?.value))) return { ok: false as const };
  updateTag(CACHE_TAG);
  return { ok: true as const };
}

export async function logout() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect("/login");
}
