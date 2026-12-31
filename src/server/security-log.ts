// Registro estructurado de eventos de seguridad de la sesión. Nunca contiene contraseñas, tokens, cookies ni el
// correo en claro: la cuenta se identifica con un HMAC con clave propia (SR-D-13, SR-R-07).
// No sustituye a la auditoría de negocio del ADR 0011.
import { createHmac, randomUUID } from "node:crypto";

export type SecurityEvent =
  | "login.success"
  | "login.failure"
  | "login.limited"
  | "logout"
  | "logout.error"
  | "origin.rejected"
  | "company.selected"
  | "company.rejected"
  | "auth.error"
  | "session.refresh_rejected"
  | "limiter.store_full"
  | "access.denied"
  | "access.rejected"
  | "access.error";

// user, company, target, role y branch son identificadores internos (UUID), no datos personales en claro.
// expected_company es la sociedad que declara el formulario: un valor del cliente, solo si es un UUID.
export type SecurityFields = {
  account?: string;
  user?: string;
  company?: string;
  expected_company?: string;
  result?: string;
  code?: string;
  reason?: string;
  action?: string;
  target?: string;
  role?: string;
  branch?: string;
  correlationId?: string;
};

// Cabecera interna con el identificador de correlación que fija proxy.ts en cada petición, sustituyendo cualquier
// valor del cliente. Si falta o no es un UUID (por ejemplo, en una ruta fuera del matcher), se genera uno nuevo.
export const correlationHeader = "x-atlas-correlation-id";

export function correlationIdFor(request?: { headers: { get(name: string): string | null } }): string {
  const header = request?.headers.get(correlationHeader) ?? "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(header) ? header : randomUUID();
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function accountKey(email: string, hmacKey: string): string {
  return createHmac("sha256", hmacKey).update(normalizeEmail(email)).digest("base64url");
}

const allowedFields = [
  "account",
  "user",
  "company",
  "expected_company",
  "result",
  "code",
  "reason",
  "action",
  "target",
  "role",
  "branch",
  "correlationId",
] as const;

// Solo campos de la lista, recortados y sin saltos de línea.
export function formatSecurityEvent(event: SecurityEvent, fields: SecurityFields, time = new Date()): string {
  const record: Record<string, string> = { type: "security", event, time: time.toISOString() };
  for (const name of allowedFields) {
    const value = fields[name];
    if (typeof value === "string" && value !== "") record[name] = value.replace(/[\r\n]/g, " ").slice(0, 120);
  }
  return JSON.stringify(record);
}

export function logSecurityEvent(event: SecurityEvent, fields: SecurityFields = {}, write: (line: string) => void = console.info): void {
  // Un fallo al escribir el registro no debe cambiar la respuesta: una denegación sigue siendo una denegación.
  try {
    write(formatSecurityEvent(event, fields));
  } catch {}
}
