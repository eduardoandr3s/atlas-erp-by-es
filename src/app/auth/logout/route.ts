import { cookies } from "next/headers";

import { createAuthClient, writableCookieStore } from "@/server/auth";
import { getConfig } from "@/server/config";
import { companyCookie, rejectForeignOrigin, seeOther } from "@/server/http";
import { correlationIdFor, logSecurityEvent } from "@/server/security-log";

// Cierra solo la sesión de este navegador (scope local) y borra siempre las cookies, aunque Auth falle (SR-D-09).
export async function POST(request: Request) {
  const correlationId = correlationIdFor(request);
  const config = getConfig();
  const rejected = rejectForeignOrigin(request, config, correlationId);
  if (rejected || !config) return rejected ?? new Response(null, { status: 403 });

  try {
    const { error } = await createAuthClient(config, await writableCookieStore()).auth.signOut({ scope: "local" });
    if (error) logSecurityEvent("logout.error", { code: error.code ?? String(error.status ?? "unknown"), correlationId });
    else logSecurityEvent("logout", { correlationId });
  } catch {
    logSecurityEvent("logout.error", { code: "exception", correlationId });
  }

  const store = await cookies();
  for (const { name } of store.getAll()) {
    if (name.startsWith("sb-")) store.delete(name);
  }
  store.delete(companyCookie);
  return seeOther(config, "/login");
}

export function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
