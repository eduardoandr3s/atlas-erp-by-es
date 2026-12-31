import "server-only";

import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { requireSession } from "./auth.ts";
import { openScreen, type LoadScreen } from "./company-context.ts";
import { withContext } from "./database.ts";
import { companyCookie, parseUuid } from "./http.ts";
import { menuFor, type Screen } from "./screens.ts";
import { correlationIdFor, logSecurityEvent } from "./security-log.ts";

// Único acceso de las pantallas a la sociedad activa. Valida sesión, membresía y permiso en cada petición y ejecuta la
// consulta de la página en la misma transacción que el marco. Las redirecciones y notFound() se lanzan fuera de ella:
// son excepciones y la revertirían como si fuera un error.
export async function companyPage<T>(screen: Screen, load: LoadScreen<T>) {
  const { session, email } = await requireSession();
  const companyId = parseUuid((await cookies()).get(companyCookie)?.value);
  if (!companyId) redirect("/company");

  const outcome = await withContext(session, companyId, (db) => openScreen(db, screen, load));
  if (outcome.status !== "open") {
    const fields = { user: session.userId, company: companyId, correlationId: correlationIdFor({ headers: await headers() }) };
    if (outcome.status === "no_permission") {
      logSecurityEvent("access.denied", { reason: "page", ...fields });
      notFound();
    }
    // La sociedad de la cookie ya no es válida: ajena, revocada o manipulada.
    logSecurityEvent("company.rejected", { reason: "cookie", ...fields });
    redirect("/company/reset");
  }

  const { context, data } = outcome;
  return { context, data, frame: { email, company: context.company, menu: menuFor(context.permissions, screen) } };
}
