// Administración de accesos: validación de la entrada, llamada a las operaciones de la base y traducción de sus
// rechazos. Sin dependencias de Next.js para poder probarlo con node:test. La autorización la aplica la base:
// ver openspec/changes/archive/2026-12-31-add-access-administration/design.md.
import { normalizeEmail, type SecurityEvent } from "./security-log.ts";
import type { Queryable } from "./transaction.ts";
import { parseUuid } from "./uuid.ts";

export const accessActions = [
  "add_membership",
  "revoke_membership",
  "reactivate_membership",
  "authorize_branch",
  "remove_branch",
  "assign_role",
  "revoke_assignment",
] as const;
export type AccessAction = (typeof accessActions)[number];

export const accessResults = [
  "applied",
  "unchanged",
  "denied",
  "invalid",
  "no_account",
  "membership_revoked",
  "inactive_target",
  "branch_not_authorized",
  "error",
] as const;
export type AccessResult = (typeof accessResults)[number];

// Identificadores para el registro de seguridad: solo UUID válidos, nunca el correo ni texto sin validar.
export type AccessLogFields = { action: AccessAction | "unknown"; target?: string; role?: string; branch?: string };

export type AccessCommand = { text: string; params: (string | null)[] };

const maxEmailLength = 254;
export const wholeCompanyScope = "company";

// Sociedad que mostraba la pantalla al generar el formulario. Solo sirve para rechazarlo: nunca decide la sociedad ni
// los permisos de la operación, que salen del contexto validado.
export const expectedCompanyField = "expected_company_id";

// Un valor ausente o mal formado cuenta como otra sociedad.
export function checkExpectedCompany(form: URLSearchParams, company: string): { matches: boolean; expected?: string } {
  const expected = parseUuid(form.get(expectedCompanyField));
  return { matches: expected === company, expected: expected ?? undefined };
}

// Cada acción lee solo sus campos: cualquier otro, como la sociedad o el actor, se ignora.
export function parseAccessForm(form: URLSearchParams | null): { command: AccessCommand | null; log: AccessLogFields } {
  const operation = form?.get("operation");
  const action = accessActions.find((candidate) => candidate === operation);
  if (!form || !action) return { command: null, log: { action: "unknown" } };

  const membership = parseUuid(form.get("membership_id"));
  const branch = parseUuid(form.get("branch_id"));
  const role = parseUuid(form.get("role_id"));
  const assignment = parseUuid(form.get("assignment_id"));

  switch (action) {
    case "add_membership": {
      const email = normalizeEmail(form.get("email") ?? "");
      // PostgreSQL no admite el carácter nulo: sin este filtro sería un error interno y no una entrada no válida.
      const valid = email.length > 0 && email.length <= maxEmailLength && !/\p{Cc}/u.test(email);
      return { command: valid ? { text: "select private.admin_add_membership($1) as outcome", params: [email] } : null, log: { action } };
    }
    case "revoke_membership":
    case "reactivate_membership":
      return {
        command: membership ? { text: `select private.admin_${action}($1) as outcome`, params: [membership] } : null,
        log: { action, target: membership ?? undefined },
      };
    case "authorize_branch":
    case "remove_branch":
      return {
        command: membership && branch ? { text: `select private.admin_${action}($1, $2) as outcome`, params: [membership, branch] } : null,
        log: { action, target: membership ?? undefined, branch: branch ?? undefined },
      };
    case "assign_role": {
      // Toda la sociedad se pide de forma expresa: un ámbito vacío, ausente o mal formado no equivale a ella.
      const wholeCompany = form.get("branch_id") === wholeCompanyScope;
      return {
        command:
          membership && role && (branch || wholeCompany)
            ? { text: "select private.admin_assign_role($1, $2, $3) as outcome", params: [membership, role, branch] }
            : null,
        log: { action, target: membership ?? undefined, role: role ?? undefined, branch: branch ?? undefined },
      };
    }
    case "revoke_assignment":
      return {
        command: assignment ? { text: "select private.admin_revoke_assignment($1) as outcome", params: [assignment] } : null,
        log: { action, target: assignment ?? undefined },
      };
  }
}

export async function executeAccessCommand(db: Queryable, command: AccessCommand): Promise<"applied" | "unchanged"> {
  const [row] = await db.query<{ outcome: string }>(command.text, command.params);
  if (row?.outcome !== "applied" && row?.outcome !== "unchanged") throw new Error("Resultado de operación inesperado.");
  return row.outcome;
}

type AccessRejection = { result: AccessResult; event: Extract<SecurityEvent, `access.${string}`>; reason: string; code?: string };

const denied = (reason: string): AccessRejection => ({ result: "denied", event: "access.denied", reason });
const rejected = (reason: "no_account" | "membership_revoked" | "inactive_target" | "branch_not_authorized"): AccessRejection => ({
  result: reason,
  event: "access.rejected",
  reason,
});

// Vocabulario cerrado de las funciones de administración. La clave es la pareja exacta de SQLSTATE y mensaje.
const databaseRejections = new Map<string, AccessRejection>([
  ...["no_context", "not_admin", "not_found", "self", "escalation"].map((code) => [`42501 atlas.access:${code}`, denied(code)] as const),
  ...(["no_account", "membership_revoked", "inactive_target", "branch_not_authorized"] as const).map(
    (code) => [`23514 atlas.access:${code}`, rejected(code)] as const,
  ),
  // Indica una regresión o una escritura fuera de las funciones, no un error de quien administra (SR-D-11).
  ["23514 atlas.access:last_admin", { result: "error", event: "access.error", reason: "last_admin" }],
]);

// Traduce un error sin reenviar nunca su mensaje. Del resto de errores solo se conserva el SQLSTATE.
export function describeAccessError(error: unknown): AccessRejection {
  const { code, message } = (typeof error === "object" && error !== null ? error : {}) as { code?: unknown; message?: unknown };
  const known = databaseRejections.get(`${String(code)} ${String(message)}`);
  if (known) return known;
  const sqlstate = typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) ? code : undefined;
  return { result: "error", event: "access.error", reason: "unexpected", code: sqlstate };
}

const resultMessages: Record<AccessResult, { ok: boolean; text: string }> = {
  applied: { ok: true, text: "Cambio aplicado." },
  unchanged: { ok: true, text: "No había nada que cambiar: el acceso ya estaba así." },
  denied: { ok: false, text: "No se puede realizar esa operación." },
  invalid: { ok: false, text: "Los datos enviados no son válidos." },
  no_account: { ok: false, text: "No hay una cuenta disponible con ese correo." },
  membership_revoked: { ok: false, text: "Esa persona tiene la membresía revocada. Reactívala en la lista." },
  inactive_target: { ok: false, text: "La membresía, la delegación o el rol no están activos." },
  branch_not_authorized: { ok: false, text: "Autoriza primero la delegación a esa persona." },
  error: { ok: false, text: "No se pudo completar la operación. Inténtalo de nuevo." },
};

// El resultado llega en la URL: solo se muestra el texto fijo de un código conocido.
export function accessResultMessage(value: unknown): { ok: boolean; text: string } | null {
  const result = accessResults.find((candidate) => candidate === value);
  return result ? resultMessages[result] : null;
}
