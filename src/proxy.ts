import { randomUUID } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { createAuthClient } from "@/server/auth";
import { getConfig } from "@/server/config";
import { correlationHeader, logSecurityEvent } from "@/server/security-log";

// Solo renueva la sesión y reescribe las cookies, como indica @supabase/ssr. No autoriza: cada página y
// manejador valida por sí mismo. Cubre todas las rutas salvo los recursos estáticos para que ninguna renovación
// ocurra en un componente de servidor, que no puede escribir cookies (SR-D-11).
// También fija el identificador de correlación de la petición, sustituyendo cualquier valor enviado por el
// cliente, para que la página o el manejador registren sus eventos con el mismo identificador.
export async function proxy(request: NextRequest) {
  const correlationId = randomUUID();
  const forward = () => {
    const headers = new Headers(request.headers);
    headers.set(correlationHeader, correlationId);
    return NextResponse.next({ request: { headers } });
  };

  const config = getConfig();
  if (!config || !request.cookies.getAll().some(({ name }) => name.startsWith("sb-"))) return forward();

  let response = forward();
  const supabase = createAuthClient(config, {
    getAll: () => request.cookies.getAll(),
    setAll: (list, headers) => {
      list.forEach(({ name, value }) => request.cookies.set(name, value));
      response = forward();
      list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
    },
  });
  try {
    // Una renovación rechazada (token de refresco reutilizado, sesión caducada o cerrada, Auth saturado o
    // caído) se registra: la reutilización puede indicar el robo de una sesión (SR-I-03, SR-V-01).
    const { error } = await supabase.auth.getUser();
    if (error && error.name !== "AuthSessionMissingError") {
      const code = error.code ?? `${error.name}:${error.status ?? "unknown"}`;
      logSecurityEvent("session.refresh_rejected", { code, correlationId });
    }
  } catch {
    logSecurityEvent("session.refresh_rejected", { code: "exception", correlationId });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)"],
};
