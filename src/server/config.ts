import "server-only";

import { readConfig, type AppConfig } from "./config-rules.ts";

// Configuración leída en cada uso: sin ella, las rutas protegidas fallan cerradas.
export function getConfig(): AppConfig | null {
  return readConfig(process.env);
}
