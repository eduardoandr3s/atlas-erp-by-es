// Contexto de una pantalla de sociedad dentro de la transacción: membresía, sociedad, permisos efectivos y, solo si el
// permiso de la pantalla se cumple, sus datos. Sin dependencias de Next.js para poder probarlo con node:test.
// Ver openspec/changes/archive/2026-12-31-add-contextual-navigation/design.md, decisión 2.
import { canOpen, type EffectivePermission, type Screen } from "./screens.ts";
import type { Queryable } from "./transaction.ts";

export type Company = { id: string; code: string; name: string };
export type CompanyContext = { membershipId: string; company: Company; permissions: EffectivePermission[] };
export type LoadScreen<T> = (db: Queryable, context: CompanyContext) => Promise<T>;
export type ScreenOutcome<T> = { status: "no_company" } | { status: "no_permission" } | { status: "open"; context: CompanyContext; data: T };

export async function openScreen<T>(db: Queryable, screen: Screen, load: LoadScreen<T>): Promise<ScreenOutcome<T>> {
  // En una sola sentencia: una revocación entre ambas lecturas dejaría una membresía sin sociedad visible (SR-D-07).
  const [active] = await db.query<Company & { membership_id: string | null }>(
    "select private.active_membership_id() as membership_id, id, code, name from public.companies",
    [],
  );
  if (!active?.membership_id) return { status: "no_company" };

  const permissions = await db.query<EffectivePermission>(
    `select p.code, b.code as branch_code
     from public.permissions p
     left join public.branches b on p.scope = 'branch'
     where case when p.scope = 'company' then private.has_permission(p.code)
                else private.has_permission(p.code, b.id) end
     order by p.code, b.code`,
    [],
  );
  if (!canOpen(screen, permissions)) return { status: "no_permission" };

  const context = { membershipId: active.membership_id, company: { id: active.id, code: active.code, name: active.name }, permissions };
  return { status: "open", context, data: await load(db, context) };
}
