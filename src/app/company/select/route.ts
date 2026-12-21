import { cookies } from "next/headers";

import { validateSession, writableCookieStore } from "@/server/auth";
import { getConfig } from "@/server/config";
import { withContext } from "@/server/database";
import { companyCookie, companyCookieOptions, parseUuid, rejectForeignOrigin, seeOther } from "@/server/http";
import { correlationIdFor, logSecurityEvent } from "@/server/security-log";

// La sociedad que envía el navegador es una propuesta: solo se acepta si figura entre las propias.
export async function POST(request: Request) {
  const correlationId = correlationIdFor(request);
  const config = getConfig();
  const rejected = rejectForeignOrigin(request, config, correlationId);
  if (rejected || !config) return rejected ?? new Response(null, { status: 403 });

  const session = await validateSession(config, await writableCookieStore(), correlationId);
  if (!session) return seeOther(config, "/login");

  const form = await request.formData().catch(() => null);
  const companyId = parseUuid(form?.get("company_id"));
  const store = await cookies();
  const own = companyId
    ? await withContext(session, null, (db) => db.query("select id from private.list_own_companies() where id = $1", [companyId]))
    : [];

  if (own.length !== 1 || !companyId) {
    store.delete(companyCookie);
    logSecurityEvent("company.rejected", { reason: companyId ? "not_member" : "invalid", user: session.userId, correlationId });
    return seeOther(config, "/company?error=1");
  }
  store.set(companyCookie, companyId, companyCookieOptions(config));
  logSecurityEvent("company.selected", { user: session.userId, company: companyId, correlationId });
  return seeOther(config, "/workspace");
}

export function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
