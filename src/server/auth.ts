import "server-only";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { createAuthClient, validateIdentity, validateSession, type CookieStore, type ValidatedIdentity } from "./auth-core.ts";
import { getConfig } from "./config.ts";
import type { AppConfig } from "./config-rules.ts";
import { correlationIdFor } from "./security-log.ts";

export { createAuthClient, validateSession };

// Para componentes de servidor: no pueden escribir cookies, así que la renovación la hace proxy.ts antes.
export async function requireSession(): Promise<{ config: AppConfig } & ValidatedIdentity> {
  const config = getConfig();
  if (!config) redirect("/login");
  const store = await cookies();
  const identity = await validateIdentity(
    config,
    { getAll: () => store.getAll(), setAll: () => {} },
    correlationIdFor({ headers: await headers() }),
  );
  if (!identity) redirect("/login");
  return { config, ...identity };
}

// Para manejadores de ruta, que sí pueden escribir cookies.
export async function writableCookieStore(): Promise<CookieStore> {
  const store = await cookies();
  return {
    getAll: () => store.getAll(),
    setAll: (list) => list.forEach(({ name, value, options }) => store.set(name, value, options)),
  };
}
