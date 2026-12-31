// Cliente de Auth y validación de la sesión, sin dependencias de Next.js para poder probarlos con node:test.
// Ver openspec/changes/archive/2026-12-21-add-authenticated-session/design.md, «Validación de la identidad».
import { createServerClient, type CookieOptions } from "@supabase/ssr";

import type { AppConfig } from "./config-rules.ts";
import { logSecurityEvent } from "./security-log.ts";
import type { ValidatedSession } from "./session-types.ts";

export type CookieStore = {
  getAll(): { name: string; value: string }[];
  setAll(cookies: { name: string; value: string; options: CookieOptions }[], headers: Record<string, string>): void;
};

export const authTimeoutMs = 3000;

// @supabase/ssr emite httpOnly: false y 400 días de caducidad por defecto (SR-D-03). Se fuerzan HttpOnly,
// SameSite=Lax y Secure según el origen, y se quitan Max-Age y Expires para emitir cookies de sesión del
// navegador; las borradas (Max-Age 0) se conservan como borrado.
export function sessionCookieOptions(config: AppConfig, options: CookieOptions = {}): CookieOptions {
  const base: CookieOptions = { path: "/", sameSite: "lax", httpOnly: true, secure: config.secureCookies };
  if (options.maxAge === 0) return { ...base, maxAge: 0 };
  return base;
}

export function createAuthClient(config: AppConfig, store: CookieStore) {
  return createServerClient(config.supabaseUrl, config.supabaseAnonKey, {
    cookieOptions: sessionCookieOptions(config),
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list, headers) =>
        store.setAll(
          list.map((cookie) => ({ ...cookie, options: sessionCookieOptions(config, cookie.options) })),
          headers,
        ),
    },
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: true },
    global: {
      // Tiempo máximo de cualquier llamada a Auth: una espera indefinida no debe dejar la petición abierta.
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(authTimeoutMs)]) : AbortSignal.timeout(authTimeoutMs),
        }),
    },
  });
}

// Sesión validada y correo de su titular, de la misma respuesta de Auth. El correo solo se muestra a su titular: no forma
// parte de la sesión, para que no llegue a la base, a los registros ni a una decisión de autorización.
export type ValidatedIdentity = { session: ValidatedSession; email: string | null };

// Valida la sesión contra Auth (/user) y falla cerrado ante cualquier error (SR-D-11). Nunca confía en la sesión leída solo de la cookie.
export async function validateIdentity(config: AppConfig, store: CookieStore, correlationId?: string): Promise<ValidatedIdentity | null> {
  try {
    const { data, error } = await createAuthClient(config, store).auth.getUser();
    if (error || !data.user) {
      if (error && error.status !== 401 && error.status !== 403 && error.name !== "AuthSessionMissingError") {
        logSecurityEvent("auth.error", { code: error.code ?? String(error.status ?? "unknown"), correlationId });
      }
      return null;
    }
    return { session: { userId: data.user.id } as ValidatedSession, email: data.user.email?.trim() || null };
  } catch {
    logSecurityEvent("auth.error", { code: "exception", correlationId });
    return null;
  }
}

export async function validateSession(config: AppConfig, store: CookieStore, correlationId?: string): Promise<ValidatedSession | null> {
  return (await validateIdentity(config, store, correlationId))?.session ?? null;
}
