-- Roles configurables por sociedad, asignación por membresía con delegación opcional y evaluación de permisos.
-- Ver openspec/changes/archive/2026-12-21-add-contextual-authorization/design.md.

-- Catálogo global definido por las migraciones. Las sociedades no crean permisos.
create table public.permissions (
  code text primary key check (code ~ '^[a-z][a-z_]*(\.[a-z][a-z_]*)+$' and length(code) <= 100),
  scope text not null check (scope in ('company', 'branch')),
  description text not null check (length(btrim(description)) between 1 and 500)
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{1,19}$'),
  name text not null check (length(btrim(name)) between 1 and 200),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, id)
);

create table public.role_permissions (
  company_id uuid not null,
  role_id uuid not null,
  permission_code text not null references public.permissions (code),
  primary key (role_id, permission_code),
  foreign key (company_id, role_id) references public.roles (company_id, id)
);

create index role_permissions_permission_idx on public.role_permissions (permission_code);

create table public.membership_roles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  membership_id uuid not null,
  role_id uuid not null,
  -- Nulo: toda la sociedad y todas las delegaciones autorizadas a la membresía.
  branch_id uuid,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  foreign key (company_id, membership_id) references public.memberships (company_id, id),
  foreign key (company_id, role_id) references public.roles (company_id, id),
  -- Sin referencia a membership_branches: retirar una delegación autorizada debe seguir siendo posible.
  -- La evaluación exige que siga autorizada.
  foreign key (company_id, branch_id) references public.branches (company_id, id),
  check (revoked_at is null or revoked_at >= created_at)
);

-- Una sola asignación vigente por membresía, rol y delegación (o sin delegación).
create unique index membership_roles_active_key
  on public.membership_roles (membership_id, role_id, branch_id) nulls not distinct
  where revoked_at is null;

create index membership_roles_role_idx on public.membership_roles (company_id, role_id);
create index membership_roles_branch_idx on public.membership_roles (company_id, branch_id) where branch_id is not null;

insert into public.permissions (code, scope, description) values
  ('access.manage', 'company', 'Gestionar membresías, delegaciones autorizadas y roles de la sociedad');

-- Asignaciones efectivas de la membresía activa: vigentes, de un rol activo y, si tienen delegación, en una
-- delegación aún autorizada. Es la misma definición que aplica has_permission. SECURITY DEFINER evita evaluar
-- de forma recursiva las políticas de membership_roles y roles. Solo devuelve datos del propio usuario.
create function private.own_assignment_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select mr.id
  from public.membership_roles mr
  join public.roles r on r.company_id = mr.company_id and r.id = mr.role_id
  where mr.membership_id = private.active_membership_id()
    and mr.company_id = private.active_company_id()
    and mr.revoked_at is null
    and r.is_active
    and (
      mr.branch_id is null
      or exists (
        select 1
        from public.membership_branches mb
        where mb.membership_id = mr.membership_id
          and mb.company_id = mr.company_id
          and mb.branch_id = mr.branch_id
      )
    )
$$;

create function private.own_role_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct mr.role_id
  from public.membership_roles mr
  where mr.id in (select private.own_assignment_ids())
$$;

-- Evaluación única de permisos para el usuario y la sociedad activa de la transacción. Devuelve false ante
-- cualquier duda, nunca NULL. No recibe usuario ni sociedad. No comprueba si la delegación está activa.
create function private.has_permission(p_permission text, p_branch_id uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case p.scope
      when 'company' then
        p_branch_id is null
        and exists (
          select 1
          from public.membership_roles mr
          join public.roles r on r.company_id = mr.company_id and r.id = mr.role_id
          join public.role_permissions rp on rp.role_id = r.id
          where mr.membership_id = ctx.membership_id
            and mr.company_id = ctx.company_id
            and mr.revoked_at is null
            and mr.branch_id is null
            and r.is_active
            and rp.permission_code = p.code
        )
      when 'branch' then
        p_branch_id is not null
        and exists (
          select 1
          from public.membership_branches mb
          where mb.membership_id = ctx.membership_id
            and mb.company_id = ctx.company_id
            and mb.branch_id = p_branch_id
        )
        and exists (
          select 1
          from public.membership_roles mr
          join public.roles r on r.company_id = mr.company_id and r.id = mr.role_id
          join public.role_permissions rp on rp.role_id = r.id
          where mr.membership_id = ctx.membership_id
            and mr.company_id = ctx.company_id
            and mr.revoked_at is null
            and (mr.branch_id is null or mr.branch_id = p_branch_id)
            and r.is_active
            and rp.permission_code = p.code
        )
    end
    from public.permissions p
    cross join (select private.active_membership_id() as membership_id, private.active_company_id() as company_id) as ctx
    where p.code = p_permission
      and ctx.membership_id is not null
  ), false)
$$;

revoke all on function private.own_assignment_ids() from public;
revoke all on function private.own_role_ids() from public;
revoke all on function private.has_permission(text, uuid) from public;
grant execute on function private.own_assignment_ids() to authenticated;
grant execute on function private.own_role_ids() to authenticated;
grant execute on function private.has_permission(text, uuid) to authenticated;

alter table public.permissions enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.membership_roles enable row level security;

revoke all on public.permissions, public.roles, public.role_permissions, public.membership_roles from anon, authenticated;
grant select on public.permissions, public.roles, public.role_permissions, public.membership_roles to authenticated;

create policy permissions_select_member on public.permissions
  for select to authenticated
  using ((select private.active_membership_id()) is not null);

create policy membership_roles_select_own on public.membership_roles
  for select to authenticated
  using (id in (select private.own_assignment_ids()));

create policy roles_select_own on public.roles
  for select to authenticated
  using (company_id = (select private.active_company_id()) and id in (select private.own_role_ids()));

create policy role_permissions_select_own on public.role_permissions
  for select to authenticated
  using (company_id = (select private.active_company_id()) and role_id in (select private.own_role_ids()));

-- Una asignación es evidencia: no se borra y solo admite pasar de vigente a revocada, sin cambiar nada más.
create function private.membership_roles_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'membership_roles no admite borrados: revoca la asignación' using errcode = '23514';
  end if;
  if (new.id, new.company_id, new.membership_id, new.role_id, new.branch_id, new.created_at)
       is distinct from (old.id, old.company_id, old.membership_id, old.role_id, old.branch_id, old.created_at)
     or old.revoked_at is not null
     or new.revoked_at is null then
    raise exception 'membership_roles solo admite revocar una asignación vigente' using errcode = '23514';
  end if;
  -- La fecha de revocación la fija la base: no se puede retrodatar ni adelantar.
  new.revoked_at := greatest(pg_catalog.now(), old.created_at);
  return new;
end
$$;

create trigger membership_roles_guard
  before update or delete on public.membership_roles
  for each row execute function private.membership_roles_guard();

-- Revocación duradera: retirar una delegación autorizada o revocar una membresía revoca en la misma transacción
-- las asignaciones afectadas, de modo que volver a autorizar o reactivar no restaura roles anteriores.
-- SECURITY DEFINER para que la revocación se aplique aunque quien retira no pueda modificar membership_roles.
create function private.revoke_assignments_on_branch_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.membership_roles
  set revoked_at = greatest(pg_catalog.now(), created_at)
  where membership_id = old.membership_id
    and company_id = old.company_id
    and branch_id = old.branch_id
    and revoked_at is null;
  return old;
end
$$;

create trigger membership_branches_revoke_assignments
  after delete on public.membership_branches
  for each row execute function private.revoke_assignments_on_branch_removal();

create function private.revoke_assignments_on_membership_revocation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.membership_roles
  set revoked_at = greatest(pg_catalog.now(), created_at)
  where membership_id = new.id
    and company_id = new.company_id
    and revoked_at is null;
  return new;
end
$$;

create trigger memberships_revoke_assignments
  after update of status on public.memberships
  for each row
  when (old.status = 'active' and new.status = 'revoked')
  execute function private.revoke_assignments_on_membership_revocation();

revoke all on function private.membership_roles_guard() from public;
revoke all on function private.revoke_assignments_on_branch_removal() from public;
revoke all on function private.revoke_assignments_on_membership_revocation() from public;

-- Una asignación nace vigente y con la fecha de la base. Sin privilegios de propietario: se ejecuta antes que
-- el WITH CHECK de RLS y no debe consultar filas que quien asigna no pueda ver.
create function private.membership_roles_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.revoked_at is not null then
    raise exception 'membership_roles: una asignación nace vigente' using errcode = '23514';
  end if;
  new.created_at := pg_catalog.now();
  return new;
end
$$;

create trigger membership_roles_before_insert
  before insert on public.membership_roles
  for each row execute function private.membership_roles_before_insert();

-- La membresía debe estar activa y, si hay delegación, autorizada a la membresía. Trigger AFTER: se ejecuta
-- después de las claves foráneas y del WITH CHECK de RLS, de modo que no revela datos de otra sociedad (SR-V-01).
-- FOR SHARE bloquea esas filas hasta el final de la transacción: una revocación o retirada concurrente espera y su
-- trigger revoca también esta asignación, o el alta espera y vuelve a evaluar la fila ya revocada.
-- SECURITY DEFINER para que la comprobación no dependa de lo que RLS muestre a quien asigna.
create function private.membership_roles_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1
  from public.memberships m
  where m.id = new.membership_id
    and m.company_id = new.company_id
    and m.status = 'active'
  for share;
  if not found then
    raise exception 'membership_roles: la membresía no está activa' using errcode = '23514';
  end if;
  if new.branch_id is not null then
    perform 1
    from public.membership_branches mb
    where mb.membership_id = new.membership_id
      and mb.company_id = new.company_id
      and mb.branch_id = new.branch_id
    for share;
    if not found then
      raise exception 'membership_roles: la delegación no está autorizada a la membresía' using errcode = '23514';
    end if;
  end if;
  return null;
end
$$;

create trigger membership_roles_after_insert
  after insert on public.membership_roles
  for each row execute function private.membership_roles_after_insert();

-- Una autorización de delegación no se modifica: cambiarla es retirarla y autorizar otra, para que la retirada
-- revoque sus asignaciones.
create function private.membership_branches_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'membership_branches no admite modificaciones: retira la autorización y crea otra' using errcode = '23514';
end
$$;

create trigger membership_branches_guard
  before update on public.membership_branches
  for each row execute function private.membership_branches_guard();

-- Una membresía conserva su identidad: cambiar de usuario o de sociedad transferiría delegaciones y roles.
create function private.memberships_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.company_id, new.user_id, new.created_at) is distinct from (old.id, old.company_id, old.user_id, old.created_at) then
    raise exception 'memberships solo admite cambiar el estado' using errcode = '23514';
  end if;
  return new;
end
$$;

create trigger memberships_guard
  before update on public.memberships
  for each row execute function private.memberships_guard();

-- TRUNCATE no dispara los triggers de fila: se rechaza en las tablas que sostienen la revocación y la evidencia.
create function private.reject_truncate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% no admite TRUNCATE', tg_table_name using errcode = '23514';
end
$$;

create trigger memberships_no_truncate before truncate on public.memberships
  for each statement execute function private.reject_truncate();
create trigger membership_branches_no_truncate before truncate on public.membership_branches
  for each statement execute function private.reject_truncate();
create trigger membership_roles_no_truncate before truncate on public.membership_roles
  for each statement execute function private.reject_truncate();

revoke all on function private.membership_roles_before_insert() from public;
revoke all on function private.membership_roles_after_insert() from public;
revoke all on function private.membership_branches_guard() from public;
revoke all on function private.memberships_guard() from public;
revoke all on function private.reject_truncate() from public;
