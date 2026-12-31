import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { LogoutForm } from "@/app/logout-form";
import { requireSession } from "@/server/auth";
import { withContext } from "@/server/database";
import { companyCookie, parseUuid } from "@/server/http";
import { correlationIdFor, logSecurityEvent } from "@/server/security-log";

export const dynamic = "force-dynamic";

export const metadata = { title: "Área de trabajo · Atlas ERP" };

type Workspace = {
  company: { code: string; name: string };
  branches: { code: string; name: string }[];
  permissions: { code: string; branch_code: string | null }[];
};

export default async function WorkspacePage() {
  const { session } = await requireSession();
  const companyId = parseUuid((await cookies()).get(companyCookie)?.value);
  if (!companyId) redirect("/company");

  // La sociedad propuesta solo se usa si la membresía sigue activa en esta misma transacción.
  const workspace = await withContext(session, companyId, async (db): Promise<Workspace | null> => {
    const [membership] = await db.query<{ id: string | null }>("select private.active_membership_id() as id", []);
    if (!membership?.id) return null;
    const [company] = await db.query<Workspace["company"]>("select code, name from public.companies", []);
    // Solo las propias: quien administra la sociedad lee todas sus delegaciones, pero no trabaja en todas.
    const branches = await db.query<Workspace["branches"][number]>(
      `select b.code, b.name
       from public.branches b
       join public.membership_branches mb on mb.branch_id = b.id and mb.membership_id = $1
       order by b.code`,
      [membership.id],
    );
    const permissions = await db.query<Workspace["permissions"][number]>(
      `select p.code, b.code as branch_code
       from public.permissions p
       left join public.branches b on p.scope = 'branch'
       where case when p.scope = 'company' then private.has_permission(p.code)
                  else private.has_permission(p.code, b.id) end
       order by p.code, b.code`,
      [],
    );
    return company ? { company, branches, permissions } : null;
  });
  if (!workspace) {
    // La sociedad de la cookie ya no es válida: ajena, revocada o manipulada.
    logSecurityEvent("company.rejected", {
      reason: "cookie",
      user: session.userId,
      company: companyId,
      correlationId: correlationIdFor({ headers: await headers() }),
    });
    redirect("/company/reset");
  }

  return (
    <main className="mx-auto flex min-h-svh w-[86%] max-w-2xl flex-col gap-8 py-12">
      <header className="flex items-center justify-between border-b border-slate-300 pb-4">
        <h1 className="text-3xl font-bold tracking-tight" data-active-company={workspace.company.code}>
          {workspace.company.name}
        </h1>
        <LogoutForm />
      </header>
      <section>
        <h2 className="text-lg font-semibold">Delegaciones autorizadas</h2>
        <ul data-section="branches">
          {workspace.branches.map((branch) => (
            <li key={branch.code} data-branch-code={branch.code}>
              {branch.name} ({branch.code})
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="text-lg font-semibold">Permisos efectivos</h2>
        {workspace.permissions.length === 0 ? (
          <p>Sin permisos asignados en esta sociedad.</p>
        ) : (
          <ul data-section="permissions">
            {workspace.permissions.map((permission) => (
              <li key={`${permission.code}-${permission.branch_code ?? ""}`} data-permission={permission.code}>
                {permission.code}
                {permission.branch_code ? ` en ${permission.branch_code}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>
      {workspace.permissions.some((permission) => permission.code === "access.manage") ? (
        <a href="/access" className="text-sm underline">
          Administrar accesos
        </a>
      ) : null}
      <a href="/company" className="text-sm underline">
        Cambiar de sociedad
      </a>
    </main>
  );
}
