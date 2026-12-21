// Secretos de desarrollo de la base y de Auth locales. Se generan de nuevo en cada db:reset y se guardan
// separados por consumidor (ver openspec/changes/archive/2026-12-21-add-authenticated-session/design.md, SR-D-02):
// auth.env solo para Auth y este script; app.env solo para la aplicación.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { chmod, mkdir, open } from "node:fs/promises";
import { join } from "node:path";

// Contraseña común de los usuarios ficticios @atlas.test. Valor de desarrollo documentado, no un secreto.
export const fictitiousPassword = "atlas-local-password";
export const fictitiousEmails = ["ana@atlas.test", "bruno@atlas.test", "carla@atlas.test", "diego@atlas.test"];

const secretPattern = /^[A-Za-z0-9_-]{43}$/;

export function randomSecret() {
  return randomBytes(32).toString("base64url");
}

export function checkSecret(name, value) {
  if (typeof value !== "string" || !secretPattern.test(value)) throw new Error(`${name} no tiene el formato esperado.`);
  return value;
}

// Verificador SCRAM-SHA-256 en el formato de PostgreSQL. Se envía en lugar de la contraseña porque
// la imagen registra las sentencias DDL (log_statement=ddl) en la salida del contenedor (SR-D-06).
export function scramVerifier(password, { salt = randomBytes(16), iterations = 4096 } = {}) {
  const salted = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const clientKey = createHmac("sha256", salted).update("Client Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest();
  const serverKey = createHmac("sha256", salted).update("Server Key").digest();
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${storedKey.toString("base64")}:${serverKey.toString("base64")}`;
}

// JWT HS256 firmado en memoria. Solo lo usan el script (token de administración efímero) y la
// generación de la clave anon, que se guarda como valor: la aplicación nunca recibe el secreto.
export function signJwt(payload, secret) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "HS256", typ: "JWT" })}.${encode(payload)}`;
  return `${unsigned}.${createHmac("sha256", secret).update(unsigned).digest("base64url")}`;
}

export function serviceRoleToken(secret, now = Math.floor(Date.now() / 1000)) {
  return signJwt({ role: "service_role", iss: "atlas-local", iat: now, exp: now + 60 }, secret);
}

export function anonKey(secret, now = Math.floor(Date.now() / 1000)) {
  return signJwt({ role: "anon", iss: "atlas-local", iat: now, exp: now + 10 * 365 * 24 * 3600 }, secret);
}

export function generateSecrets() {
  return {
    jwtSecret: randomSecret(),
    authDbPassword: randomSecret(),
    appDbPassword: randomSecret(),
    hmacKey: randomSecret(),
  };
}

// Escribe KEY=valor con permisos 0600 en un directorio 0700. Los valores no pueden contener saltos de línea.
export async function writeEnvFile(directory, name, entries) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);
  const path = join(directory, name);
  const lines = Object.entries(entries).map(([key, value]) => {
    if (!/^[A-Z][A-Z0-9_]*$/.test(key) || /[\r\n]/.test(String(value))) throw new Error(`Entrada no válida en ${name}.`);
    return `${key}=${value}`;
  });
  const file = await open(path, "w", 0o600);
  try {
    await file.chmod(0o600);
    await file.writeFile(`# Generado por db:reset. No versionar ni compartir.\n${lines.join("\n")}\n`);
  } finally {
    await file.close();
  }
  return path;
}
