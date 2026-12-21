import { cookies } from "next/headers";

import { getConfig } from "@/server/config";
import { companyCookie, seeOther } from "@/server/http";

// Descarta una sociedad activa que ya no es válida. Los componentes de servidor no pueden borrar cookies.
// Solo borra la propia propuesta del navegador, así que no necesita protección CSRF.
export async function GET() {
  const config = getConfig();
  if (!config) return new Response(null, { status: 503 });
  (await cookies()).delete(companyCookie);
  return seeOther(config, "/company");
}
