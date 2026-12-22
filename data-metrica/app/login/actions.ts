"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, SESSION_DAYS, checkPassword, createSessionValue, passwordConfigured, safeNext } from "@/lib/auth.ts";

export type LoginState = { error: string | null };

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (!passwordConfigured()) {
    return { error: "Falta configurar DASHBOARD_PASSWORD en las variables de entorno." };
  }
  const password = String(formData.get("password") ?? "");
  if (!(await checkPassword(password))) {
    // Pequeña espera para frenar intentos por fuerza bruta.
    await new Promise((resolve) => setTimeout(resolve, 600));
    return { error: "Contraseña incorrecta." };
  }
  const store = await cookies();
  store.set(SESSION_COOKIE, await createSessionValue(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  redirect(safeNext(formData.get("next")));
}
