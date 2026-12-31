import { cookies } from "next/headers";

import { AppFrame } from "@/app/app-frame";
import { requireSession } from "@/server/auth";
import { withContext } from "@/server/database";
import { companyCookie, parseUuid } from "@/server/http";

export const dynamic = "force-dynamic";

export const metadata = { title: "Elegir sociedad · Atlas ERP" };

export default async function CompanyPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string | string[] }> }) {
  const { session, email } = await requireSession();
  const { error, notice } = await searchParams;
  const activeId = parseUuid((await cookies()).get(companyCookie)?.value);
  const companies = await withContext(session, null, (db) =>
    db.query<{ id: string; code: string; name: string }>("select id, code, name from private.list_own_companies()", []),
  );
  // El nombre sale de las sociedades propias: una cookie ajena o manipulada no revela nada.
  const active = companies.find((company) => company.id === activeId);
  return (
    <AppFrame email={email}>
      <h1 className="text-3xl font-bold tracking-tight">Elegir sociedad</h1>
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          No se pudo usar esa sociedad. Elige una de la lista.
        </p>
      ) : null}
      {notice === "changed" ? (
        <p role="alert" data-notice="changed" className="text-sm text-red-700">
          <strong>El formulario no se aplicó</strong> porque no correspondía a la sociedad activa.{" "}
          {active ? (
            <>
              Ahora estás en <strong>{active.name}</strong>.{" "}
            </>
          ) : null}
          Elige con cuál quieres continuar.
        </p>
      ) : null}
      {companies.length === 0 ? (
        <p>No tienes acceso a ninguna sociedad.</p>
      ) : (
        <ul className="flex max-w-md flex-col gap-3">
          {companies.map((company) => {
            const current = company.id === active?.id;
            return (
              <li key={company.id} data-current={current ? company.code : undefined}>
                <form method="post" action="/company/select" className="flex items-center justify-between gap-4 rounded border border-slate-300 p-3">
                  <input type="hidden" name="company_id" value={company.id} />
                  <span className="min-w-0 wrap-anywhere">
                    <strong data-company-code={company.code}>{company.name}</strong> <span className="text-slate-600">{company.code}</span>
                    {current ? <span className="text-sm font-medium text-teal-800"> · Actual</span> : null}
                  </span>
                  <button type="submit" className="rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white">
                    {current ? "Continuar" : "Elegir"}
                    <span className="sr-only"> {company.name}</span>
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      )}
    </AppFrame>
  );
}
