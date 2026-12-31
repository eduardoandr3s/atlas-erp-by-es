import { cookies } from "next/headers";

import { checkExpectedCompany, describeAccessError, executeAccessCommand, parseAccessForm, type AccessResult } from "@/server/access";
import { validateSession, writableCookieStore } from "@/server/auth";
import { getConfig } from "@/server/config";
import { withContext } from "@/server/database";
import { readUrlEncodedForm } from "@/server/form-body";
import { companyCookie, parseUuid, rejectForeignOrigin, seeOther } from "@/server/http";
import { correlationIdFor, logSecurityEvent } from "@/server/security-log";

const maxFormBytes = 4096;

// Valida la petición y delega la autorización en la base, que toma el actor y la sociedad del contexto. Los rechazos
// se registran después de terminar la transacción, así que una reversión no borra la evidencia.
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
  // Única lectura de la cookie: el valor que se compara es el que recibe la base, aunque otra pestaña lo cambie.
  const company = parseUuid((await cookies()).get(companyCookie)?.value);
  if (!company) {
    logSecurityEvent("access.denied", { reason: "company", user, correlationId });
    return seeOther(config, "/company");
  }

  const done = (result: AccessResult) => seeOther(config, `/access?result=${result}`);
  const changed = () => seeOther(config, "/company?notice=changed");
  const form = await readUrlEncodedForm(request, maxFormBytes);
  const { command, log } = parseAccessForm(form);
  const { matches, expected } = form ? checkExpectedCompany(form, company) : { matches: true };
  // Con otra sociedad prevalece su aviso, que explica mejor la causa que unos datos no válidos.
  if (matches && !command) {
    logSecurityEvent("access.denied", { ...log, reason: "invalid", user, company, correlationId });
    return done("invalid");
  }

  try {
    const outcome = await withContext(
      session,
      company,
      async (db) => {
        const [membership] = await db.query<{ id: string | null }>("select private.active_membership_id() as id", []);
        if (!membership?.id) return "company";
        return matches && command ? executeAccessCommand(db, command) : "changed";
      },
      correlationId,
    );
    if (outcome === "changed") {
      logSecurityEvent("access.denied", { ...log, reason: "company_mismatch", user, company, expected_company: expected, correlationId });
      return changed();
    }
    if (outcome !== "company") return done(outcome);
    // La sociedad de la cookie ya no es válida: ajena, revocada o manipulada.
    logSecurityEvent("access.denied", { ...log, reason: "company", user, company, correlationId });
    return seeOther(config, "/company/reset");
  } catch (error) {
    const { event, result, reason, code } = describeAccessError(error);
    logSecurityEvent(event, { ...log, reason, code, user, company, expected_company: matches ? undefined : expected, correlationId });
    // Con otra sociedad la operación nunca llegó a ejecutarse, así que el aviso es cierto. Volver a /access invitaría a
    // repetirla en la sociedad equivocada (SR-MM-01).
    if (!matches) return changed();
    // Quien ya no administra recibiría un 404 en /access: vuelve a su área de trabajo.
    return reason === "not_admin" ? seeOther(config, "/workspace") : done(result);
  }
}

export function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
