import { cookies } from "next/headers";

import { LogoutForm } from "@/app/logout-form";
import { requireSession } from "@/server/auth";
import { withContext } from "@/server/database";
import { companyCookie, parseUuid } from "@/server/http";

export const dynamic = "force-dynamic";

export const metadata = { title: "Elegir sociedad · Atlas ERP" };

export default async function CompanyPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string | string[] }> }) {
  const { session } = await requireSession();
  const { error, notice } = await searchParams;
  const activeId = parseUuid((await cookies()).get(companyCookie)?.value);
  const companies = await withContext(session, null, (db) =>
    db.query<{ id: string; code: string; name: string }>("select id, code, name from private.list_own_companies()", []),
  );
  // El nombre sale de las sociedades propias: una cookie ajena o manipulada no revela nada.
  const active = companies.find((company) => company.id === activeId);
  return (
    <main className="mx-auto flex min-h-svh w-[86%] max-w-md flex-col justify-center gap-6">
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
        <ul className="flex flex-col gap-3">
          {companies.map((company) => (
            <li key={company.id}>
              <form method="post" action="/company/select" className="flex items-center justify-between gap-4 rounded border border-slate-300 p-3">
                <input type="hidden" name="company_id" value={company.id} />
                <span>
                  <strong data-company-code={company.code}>{company.name}</strong> <span className="text-slate-600">{company.code}</span>
                </span>
                <button type="submit" className="rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white">
                  Elegir
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
      <LogoutForm />
    </main>
  );
}
