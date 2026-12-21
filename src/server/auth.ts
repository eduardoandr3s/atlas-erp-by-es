import "server-only";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { createAuthClient, validateSession, type CookieStore } from "./auth-core.ts";
import { getConfig } from "./config.ts";
import type { AppConfig } from "./config-rules.ts";
import { correlationIdFor } from "./security-log.ts";
import type { ValidatedSession } from "./session-types.ts";

export { createAuthClient, validateSession };

// Para componentes de servidor: no pueden escribir cookies, así que la renovación la hace proxy.ts antes.
export async function requireSession(): Promise<{ config: AppConfig; session: ValidatedSession }> {
  const config = getConfig();
  if (!config) redirect("/login");
  const store = await cookies();
  const session = await validateSession(
    config,
    { getAll: () => store.getAll(), setAll: () => {} },
    correlationIdFor({ headers: await headers() }),
  );
  if (!session) redirect("/login");
  return { config, session };
}

// Para manejadores de ruta, que sí pueden escribir cookies.
export async function writableCookieStore(): Promise<CookieStore> {
  const store = await cookies();
  return {
    getAll: () => store.getAll(),
    setAll: (list) => list.forEach(({ name, value, options }) => store.set(name, value, options)),
  };
}
