import { cookies } from "next/headers";

import { describeAccessError, executeAccessCommand, parseAccessForm, type AccessResult } from "@/server/access";
import { validateSession, writableCookieStore } from "@/server/auth";
import { getConfig } from "@/server/config";
import { withContext } from "@/server/database";
import { readUrlEncodedForm } from "@/server/form-body";
import { companyCookie, parseUuid, rejectForeignOrigin, seeOther } from "@/server/http";
import { correlationIdFor, logSecurityEvent } from "@/server/security-log";

const maxFormBytes = 4096;

// Valida la petición y delega la autorización en la base, que toma el actor y la sociedad del contexto. Los rechazos
// se registran después de revertir la transacción, así que la reversión no borra la evidencia.
export async function POST(request: Request) {
  const correlationId = correlationIdFor(request);
  const config = getConfig();
  const rejected = rejectForeignOrigin(request, config, correlationId);
  if (rejected || !config) return rejected ?? new Response(null, { status: 403 });

  const session = await validateSession(config, await writableCookieStore(), correlationId);
  if (!session) {
    logSecurityEvent("access.denied", { reason: "session", correlationId });
    return seeOther(config, "/login");
  }
  const user = session.userId;
  const company = parseUuid((await cookies()).get(companyCookie)?.value);
  if (!company) {
    logSecurityEvent("access.denied", { reason: "company", user, correlationId });
    return seeOther(config, "/company");
  }

  const done = (result: AccessResult) => seeOther(config, `/access?result=${result}`);
  const { command, log } = parseAccessForm(await readUrlEncodedForm(request, maxFormBytes));
  if (!command) {
    logSecurityEvent("access.denied", { ...log, reason: "invalid", user, company, correlationId });
    return done("invalid");
  }

  try {
    const outcome = await withContext(
      session,
      company,
      async (db) => {
        const [membership] = await db.query<{ id: string | null }>("select private.active_membership_id() as id", []);
        return membership?.id ? executeAccessCommand(db, command) : null;
      },
      correlationId,
    );
    if (outcome) return done(outcome);
    // La sociedad de la cookie ya no es válida: ajena, revocada o manipulada.
    logSecurityEvent("access.denied", { ...log, reason: "company", user, company, correlationId });
    return seeOther(config, "/company/reset");
  } catch (error) {
    const { event, result, reason, code } = describeAccessError(error);
    logSecurityEvent(event, { ...log, reason, code, user, company, correlationId });
    // Quien ya no administra recibiría un 404 en /access: vuelve a su área de trabajo.
    return reason === "not_admin" ? seeOther(config, "/workspace") : done(result);
  }
}

export function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
