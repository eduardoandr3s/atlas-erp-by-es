import { AppFrame } from "@/app/app-frame";
import { companyPage } from "@/server/company-page";
import { screens } from "@/server/screens";

export const dynamic = "force-dynamic";

export const metadata = { title: "Área de trabajo · Atlas ERP" };

export default async function WorkspacePage() {
  const { context, data: branches, frame } = await companyPage(screens.workspace, (db, { membershipId }) =>
    // Solo las propias: quien administra la sociedad lee todas sus delegaciones, pero no trabaja en todas.
    db.query<{ code: string; name: string }>(
      `select b.code, b.name
       from public.branches b
       join public.membership_branches mb on mb.branch_id = b.id and mb.membership_id = $1
       order by b.code`,
      [membershipId],
    ),
  );

  return (
    <AppFrame {...frame}>
      <h1 className="text-3xl font-bold tracking-tight">Área de trabajo</h1>
      <section>
        <h2 className="text-lg font-semibold">Delegaciones autorizadas</h2>
        <ul data-section="branches">
          {branches.map((branch) => (
            <li key={branch.code} data-branch-code={branch.code}>
              {branch.name} ({branch.code})
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="text-lg font-semibold">Permisos efectivos</h2>
        {context.permissions.length === 0 ? (
          <p>Sin permisos asignados en esta sociedad.</p>
        ) : (
          <ul data-section="permissions">
            {context.permissions.map((permission) => (
              <li key={`${permission.code}-${permission.branch_code ?? ""}`} data-permission={permission.code}>
                {permission.code}
                {permission.branch_code ? ` en ${permission.branch_code}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppFrame>
  );
}
