import type { ReactNode } from "react";

import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { LogoutForm } from "@/app/logout-form";
import { accessResultMessage, expectedCompanyField, wholeCompanyScope, type AccessAction } from "@/server/access";
import { requireSession } from "@/server/auth";
import { withContext } from "@/server/database";
import { companyCookie, parseUuid } from "@/server/http";
import { correlationIdFor, logSecurityEvent } from "@/server/security-log";

// Sin título propio: quien no tiene permiso debe recibir lo mismo que ante una ruta inexistente.
export const dynamic = "force-dynamic";

type Member = { id: string; active: boolean; email: string | null; is_self: boolean };
type Branch = { id: string; name: string; is_active: boolean };
type Role = { id: string; name: string; is_active: boolean };
type MemberBranch = { membership_id: string; branch_id: string };
type Assignment = { id: string; membership_id: string; role_id: string; branch_id: string | null };
type AccessEvent = {
  id: string;
  occurred_at: Date;
  action: string;
  actor_membership_id: string;
  membership_id: string;
  branch_id: string | null;
  role_id: string | null;
  revoked_assignments: number | null;
};

const eventLabels: Record<string, string> = {
  "membership.created": "Alta de membresía",
  "membership.revoked": "Membresía revocada",
  "membership.reactivated": "Membresía reactivada",
  "branch.authorized": "Delegación autorizada",
  "branch.removed": "Delegación retirada",
  "role.assigned": "Rol asignado",
  "role.revoked": "Rol revocado",
};

const fieldClass = "rounded border border-slate-400 px-2 py-1 text-sm";

function ActionForm({
  companyId,
  operation,
  fields = {},
  label,
  subject,
  describedBy,
  children,
}: {
  // Sociedad mostrada: el servidor rechaza el envío si la activa ya es otra.
  companyId: string;
  operation: AccessAction;
  fields?: Record<string, string>;
  label: string;
  // A quién o a qué afecta, para distinguir con un lector de pantalla los botones que se repiten.
  subject?: string;
  describedBy?: string;
  children?: ReactNode;
}) {
  return (
    <form method="post" action="/access/actions" data-operation={operation} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="operation" value={operation} />
      <input type="hidden" name={expectedCompanyField} value={companyId} />
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <button type="submit" aria-describedby={describedBy} className="rounded border border-slate-900 px-2 py-1 text-sm font-medium">
        {label}
        {subject ? <span className="sr-only"> {subject}</span> : null}
      </button>
    </form>
  );
}

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ result?: string | string[] }> }) {
  const { session } = await requireSession();
  const companyId = parseUuid((await cookies()).get(companyCookie)?.value);
  if (!companyId) redirect("/company");
  const correlationId = correlationIdFor({ headers: await headers() });

  // Permiso y datos en la misma transacción. Las políticas RLS limitan cada consulta a la sociedad activa.
  const access = await withContext(session, companyId, async (db) => {
    const [actor] = await db.query<{ membership_id: string | null; allowed: boolean }>(
      "select private.active_membership_id() as membership_id, private.has_permission('access.manage') as allowed",
      [],
    );
    if (!actor?.membership_id) return "company" as const;
    if (!actor.allowed) return "page" as const;
    const [company] = await db.query<{ code: string; name: string }>("select code, name from public.companies", []);
    const members = await db.query<Member>(
      `select m.id, m.status = 'active' as active, e.email, m.id = $1 as is_self
       from public.memberships m
       left join private.list_member_emails() e on e.membership_id = m.id
       order by e.email, m.id`,
      [actor.membership_id],
    );
    const branches = await db.query<Branch>("select id, name, is_active from public.branches order by name", []);
    const roles = await db.query<Role>("select id, name, is_active from public.roles order by name", []);
    const memberBranches = await db.query<MemberBranch>("select membership_id, branch_id from public.membership_branches", []);
    const assignments = await db.query<Assignment>(
      "select id, membership_id, role_id, branch_id from public.membership_roles where revoked_at is null order by created_at, id",
      [],
    );
    const events = await db.query<AccessEvent>(
      `select id, occurred_at, action, actor_membership_id, membership_id, branch_id, role_id, revoked_assignments
       from public.access_events order by occurred_at desc, id limit 50`,
      [],
    );
    return { company, members, branches, roles, memberBranches, assignments, events };
  });

  if (access === "company") {
    logSecurityEvent("company.rejected", { reason: "cookie", user: session.userId, company: companyId, correlationId });
    redirect("/company/reset");
  }
  if (access === "page") {
    logSecurityEvent("access.denied", { reason: "page", user: session.userId, company: companyId, correlationId });
    notFound();
  }

  const { company, members, branches, roles, memberBranches, assignments, events } = access;
  const message = accessResultMessage((await searchParams).result);
  const branchName = (id: string) => {
    const branch = branches.find((candidate) => candidate.id === id);
    return branch ? `${branch.name}${branch.is_active ? "" : " (inactiva)"}` : "";
  };
  const roleName = (id: string) => {
    const role = roles.find((candidate) => candidate.id === id);
    return role ? `${role.name}${role.is_active ? "" : " (inactivo)"}` : "";
  };
  const memberName = (id: string) => members.find((member) => member.id === id)?.email ?? "Cuenta sin correo";

  return (
    <main className="mx-auto flex min-h-svh w-[86%] max-w-4xl flex-col gap-8 py-12">
      <header className="flex items-center justify-between border-b border-slate-300 pb-4">
        <h1 className="text-3xl font-bold tracking-tight" data-access-company={company.code}>
          Accesos de {company.name}
        </h1>
        <LogoutForm />
      </header>

      {message ? (
        <p role={message.ok ? "status" : "alert"} data-result={message.ok ? "ok" : "rejected"} className={message.ok ? "text-teal-800" : "text-red-700"}>
          {message.text}
        </p>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Añadir miembro</h2>
        <ActionForm companyId={companyId} operation="add_membership" label="Añadir">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Correo de una cuenta existente
            <input name="email" type="email" required maxLength={254} autoComplete="off" className={fieldClass} />
          </label>
        </ActionForm>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Miembros</h2>
        <p id="branch-warning" className="text-sm text-slate-600">
          Autorizar una delegación extiende a ella los roles que la persona tenga asignados para toda la sociedad.
        </p>
        <p id="role-scope-note" className="text-sm text-slate-600">
          Los permisos de sociedad, como administrar accesos, solo tienen efecto si el rol se asigna a toda la sociedad.
        </p>
        {members.map((member) => {
          const own = memberBranches.filter((row) => row.membership_id === member.id).map((row) => row.branch_id);
          const available = branches.filter((branch) => branch.is_active && !own.includes(branch.id));
          const editable = !member.is_self;
          const name = memberName(member.id);
          return (
            <article
              key={member.id}
              data-member={member.id}
              data-status={member.active ? "active" : "revoked"}
              className="flex flex-col gap-4 rounded border border-slate-300 p-4"
            >
              <header className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold">
                  {name}
                  {member.is_self ? " (tú)" : ""}
                  {member.active ? "" : " · Revocada"}
                </h3>
                {!editable ? null : member.active ? (
                  <ActionForm companyId={companyId} operation="revoke_membership" fields={{ membership_id: member.id }} label="Revocar membresía" subject={`de ${name}`} />
                ) : (
                  <ActionForm companyId={companyId} operation="reactivate_membership" fields={{ membership_id: member.id }} label="Reactivar" subject={`a ${name}`} />
                )}
              </header>
              {editable ? null : <p className="text-sm text-slate-600">Otra persona con permiso de administración debe cambiar tus accesos.</p>}

              <div className="flex flex-col gap-2">
                <h4 className="text-sm font-semibold">Delegaciones</h4>
                {!member.active && own.length > 0 ? (
                  <p className="text-sm text-slate-600">Si reactivas la membresía recuperará estas delegaciones. Retira antes las que no correspondan.</p>
                ) : null}
                {own.length === 0 ? <p className="text-sm">Ninguna.</p> : null}
                <ul className="flex flex-col gap-1">
                  {own.map((id) => (
                    <li key={id} data-member-branch={id} className="flex items-center justify-between gap-3 text-sm">
                      {branchName(id)}
                      {editable ? <ActionForm companyId={companyId} operation="remove_branch" fields={{ membership_id: member.id, branch_id: id }} label="Retirar" subject={`${branchName(id)} a ${name}`} /> : null}
                    </li>
                  ))}
                </ul>
                {editable && member.active && available.length > 0 ? (
                  <ActionForm companyId={companyId} operation="authorize_branch" fields={{ membership_id: member.id }} label="Autorizar" subject={`delegación a ${name}`} describedBy="branch-warning">
                    <label className="flex flex-col gap-1 text-sm">
                      Nueva delegación
                      <select name="branch_id" required defaultValue="" className={fieldClass}>
                        <option value="">Elige una delegación</option>
                        {available.map((branch) => (
                          <option key={branch.id} value={branch.id}>
                            {branch.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </ActionForm>
                ) : null}
              </div>

              {member.active ? (
                <div className="flex flex-col gap-2">
                  <h4 className="text-sm font-semibold">Roles</h4>
                  <ul className="flex flex-col gap-1">
                    {assignments
                      .filter((assignment) => assignment.membership_id === member.id)
                      .map((assignment) => (
                        <li key={assignment.id} data-assignment={assignment.id} className="flex items-center justify-between gap-3 text-sm">
                          {roleName(assignment.role_id)} · {assignment.branch_id ? branchName(assignment.branch_id) : "Toda la sociedad"}
                          {editable ? <ActionForm companyId={companyId} operation="revoke_assignment" fields={{ assignment_id: assignment.id }} label="Revocar" subject={`${roleName(assignment.role_id)} en ${assignment.branch_id ? branchName(assignment.branch_id) : "toda la sociedad"} a ${name}`} /> : null}
                        </li>
                      ))}
                  </ul>
                  {editable ? (
                    <ActionForm companyId={companyId} operation="assign_role" fields={{ membership_id: member.id }} label="Asignar" subject={`rol a ${name}`} describedBy="role-scope-note">
                      <label className="flex flex-col gap-1 text-sm">
                        Rol
                        <select name="role_id" required defaultValue="" className={fieldClass}>
                          <option value="">Elige un rol</option>
                          {roles
                            .filter((role) => role.is_active)
                            .map((role) => (
                              <option key={role.id} value={role.id}>
                                {role.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 text-sm">
                        Ámbito
                        <select name="branch_id" required defaultValue="" className={fieldClass}>
                          <option value="">Elige un ámbito</option>
                          {own.map((id) => (
                            <option key={id} value={id}>
                              {branchName(id)}
                            </option>
                          ))}
                          <option value={wholeCompanyScope}>Toda la sociedad</option>
                        </select>
                      </label>
                    </ActionForm>
                  ) : null}
                </div>
              ) : null}
            </article>
          );
        })}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Cambios recientes</h2>
        {events.length === 0 ? (
          <p>Sin cambios registrados.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {events.map((event) => (
              <li key={event.id} data-event={event.action}>
                <time dateTime={event.occurred_at.toISOString()}>{event.occurred_at.toISOString().slice(0, 19).replace("T", " ")} UTC</time>
                {" · "}
                {eventLabels[event.action] ?? event.action}: {memberName(event.membership_id)}
                {event.role_id ? ` · ${roleName(event.role_id)}` : ""}
                {event.branch_id ? ` · ${branchName(event.branch_id)}` : ""}
                {event.revoked_assignments ? ` · Roles revocados: ${event.revoked_assignments}` : ""}
                {` · Por ${memberName(event.actor_membership_id)}`}
              </li>
            ))}
          </ul>
        )}
      </section>

      <a href="/workspace" className="text-sm underline">
        Volver al área de trabajo
      </a>
    </main>
  );
}
