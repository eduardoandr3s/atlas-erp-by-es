// Reglas de configuración del servidor, sin dependencias de Next.js para poder probarlas con node:test.
// Ver openspec/changes/archive/2026-12-21-add-authenticated-session/design.md, «Secretos y usuarios de desarrollo».

export type AppConfig = {
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
  readonly databaseUrl: string;
  readonly appOrigin: string;
  readonly secureCookies: boolean;
  readonly hmacKey: string;
};

type Env = Readonly<Record<string, string | undefined>>;

// Variables que la aplicación nunca debe recibir: con ellas un fallo del servidor daría control de la identidad
// o de la base (SR-D-02).
export const forbiddenVariables = [
  "ATLAS_AUTH_JWT_SECRET",
  "ATLAS_AUTH_DB_PASSWORD",
  "GOTRUE_JWT_SECRET",
  "SUPABASE_JWT_SECRET",
  "SUPABASE_SERVICE_ROLE_KEY",
  "POSTGRES_PASSWORD",
  "PGPASSWORD",
] as const;

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);

// Origen canónico (esquema, host y puerto) o null si no es válido. Solo se admite http en el bucle local.
export function parseOrigin(value: string | undefined): URL | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.origin !== value || url.username || url.password) return null;
  if (url.protocol === "https:") return url;
  if (url.protocol === "http:" && loopbackHosts.has(url.hostname)) return url;
  return null;
}

export function isLoopbackOrigin(url: URL): boolean {
  return loopbackHosts.has(url.hostname);
}

// Comprobación de arranque. Lanza si la aplicación recibe secretos ajenos o si se ejecuta fuera del bucle local
// sin las condiciones previas al despliegue (SR-R-08): este incremento no implementa un almacén compartido.
export function checkStartup(env: Env): void {
  const present = forbiddenVariables.filter((name) => env[name] !== undefined);
  if (present.length > 0) {
    throw new Error(`La aplicación no debe recibir ${present.join(", ")}.`);
  }
  const origin = parseOrigin(env.ATLAS_APP_ORIGIN);
  if (env.ATLAS_APP_ORIGIN !== undefined && origin === null) {
    throw new Error("ATLAS_APP_ORIGIN no es un origen válido.");
  }
  if (origin && !isLoopbackOrigin(origin)) {
    throw new Error("Fuera del bucle local se requieren un almacén compartido del límite de intentos y un proxy de confianza.");
  }
}

const secretPattern = /^[A-Za-z0-9_-]{43}$/;
const jwtPattern = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

// Configuración completa o null. Sin configuración, las rutas protegidas fallan cerradas y la portada sigue
// respondiendo, como exige la verificación del contenedor.
export function readConfig(env: Env): AppConfig | null {
  const origin = parseOrigin(env.ATLAS_APP_ORIGIN);
  const supabaseUrl = parseOrigin(env.ATLAS_SUPABASE_URL);
  const anonKey = env.ATLAS_SUPABASE_ANON_KEY;
  const databaseUrl = env.ATLAS_DATABASE_URL;
  const hmacKey = env.ATLAS_HMAC_KEY;
  if (!origin || !supabaseUrl || !anonKey || !jwtPattern.test(anonKey) || !hmacKey || !secretPattern.test(hmacKey)) return null;
  if (!databaseUrl || !/^postgres(ql)?:\/\/atlas_app:/.test(databaseUrl)) return null;
  return {
    supabaseUrl: supabaseUrl.origin,
    supabaseAnonKey: anonKey,
    databaseUrl,
    appOrigin: origin.origin,
    secureCookies: origin.protocol === "https:",
    hmacKey,
  };
}
