-- Administración de accesos: lectura administrativa, operaciones con autorización propia y auditoría de negocio.
-- Ver openspec/changes/archive/2026-12-31-add-access-administration/design.md.

-- Con search_path vacío PostgreSQL sigue buscando tipos y tablas primero en pg_temp: un dominio temporal llamado uuid
-- ejecutaba código como el propietario dentro de una función SECURITY DEFINER (SEC-I-01). Dos barreras: los roles de la
-- aplicación no crean objetos temporales, y todas las funciones de private buscan pg_temp en último lugar.
revoke temporary on database postgres from public;

do $$
declare
  f regprocedure;
begin
  for f in select p.oid from pg_catalog.pg_proc p where p.pronamespace = 'private'::regnamespace loop
    execute format('alter function %s set search_path = pg_catalog, pg_temp', f);
  end loop;
end
$$;

-- Lectura administrativa. Se suma con OR a las políticas de lectura propia. has_permission es SECURITY DEFINER,
-- así que no evalúa de nuevo estas políticas, y dentro de una subconsulta se evalúa una vez por sentencia.
create policy branches_select_admin on public.branches
  for select to authenticated
  using (company_id = (select private.active_company_id()) and (select private.has_permission('access.manage')));

create policy memberships_select_admin on public.memberships
  for select to authenticated
  using (company_id = (select private.active_company_id()) and (select private.has_permission('access.manage')));

create policy membership_branches_select_admin on public.membership_branches
  for select to authenticated
  using (company_id = (select private.active_company_id()) and (select private.has_permission('access.manage')));

create policy roles_select_admin on public.roles
  for select to authenticated
  using (company_id = (select private.active_company_id()) and (select private.has_permission('access.manage')));

create policy role_permissions_select_admin on public.role_permissions
  for select to authenticated
  using (company_id = (select private.active_company_id()) and (select private.has_permission('access.manage')));

create policy membership_roles_select_admin on public.membership_roles
  for select to authenticated
  using (company_id = (select private.active_company_id()) and (select private.has_permission('access.manage')));

-- Correo de los miembros de la sociedad activa, solo para quien la administra. El correo vive en Auth.
create function private.list_member_emails()
returns table (membership_id uuid, email text)
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select m.id, u.email::text
  from public.memberships m
  join auth.users u on u.id = m.user_id
  where m.company_id = private.active_company_id()
    and (select private.has_permission('access.manage'))
$$;

-- Destino de la clave compuesta de los eventos.
alter table public.membership_roles add constraint membership_roles_company_id_id_key unique (company_id, id);

-- Auditoría de negocio (ADR 0011). Sin correos ni nombres: el actor es su membresía en la sociedad.
create table public.access_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  occurred_at timestamptz not null default clock_timestamp(),
  actor_membership_id uuid not null,
  action text not null check (action in (
    'membership.created', 'membership.revoked', 'membership.reactivated',
    'branch.authorized', 'branch.removed', 'role.assigned', 'role.revoked'
  )),
  membership_id uuid not null,
  branch_id uuid,
  role_id uuid,
  assignment_id uuid,
  -- Asignaciones que revocó en cascada la operación.
  revoked_assignments integer check (revoked_assignments >= 0),
  correlation_id uuid,
  foreign key (company_id, actor_membership_id) references public.memberships (company_id, id),
  foreign key (company_id, membership_id) references public.memberships (company_id, id),
  foreign key (company_id, branch_id) references public.branches (company_id, id),
  foreign key (company_id, role_id) references public.roles (company_id, id),
  foreign key (company_id, assignment_id) references public.membership_roles (company_id, id),
  constraint access_events_shape check (
    case
      when action in ('membership.created', 'membership.revoked', 'membership.reactivated')
        then branch_id is null and role_id is null and assignment_id is null
      when action in ('branch.authorized', 'branch.removed')
        then branch_id is not null and role_id is null and assignment_id is null
      else role_id is not null and assignment_id is not null
    end
  ),
  constraint access_events_revoked_count check (
    (action in ('membership.revoked', 'branch.removed')) = (revoked_assignments is not null)
  )
);

create index access_events_company_idx on public.access_events (company_id, occurred_at desc);

-- La base garantiza instante, sociedad y actor, y que la asignación registrada es la afectada. Sin privilegios de
-- propietario: solo insertan las funciones de administración, que ya se ejecutan como propietario.
create function private.access_events_before_insert()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  -- No now(), que es el inicio de la transacción: con el bloqueo tomado, el instante sigue el orden real de los cambios.
  new.occurred_at := pg_catalog.clock_timestamp();
  if new.company_id is distinct from private.active_company_id()
     or new.actor_membership_id is distinct from private.active_membership_id() then
    raise exception 'access_events: la sociedad y el actor deben ser los del contexto' using errcode = '23514';
  end if;
  if new.assignment_id is not null and not exists (
    select 1
    from public.membership_roles mr
    where mr.id = new.assignment_id
      and mr.company_id = new.company_id
      and mr.membership_id = new.membership_id
      and mr.role_id = new.role_id
      and mr.branch_id is not distinct from new.branch_id
      and (mr.revoked_at is null) = (new.action = 'role.assigned')
  ) then
    raise exception 'access_events: la asignación no corresponde al evento' using errcode = '23514';
  end if;
  return new;
end
$$;

create trigger access_events_before_insert
  before insert on public.access_events
  for each row execute function private.access_events_before_insert();

-- Solo inserción, también para el propietario. Por sentencia: se rechaza aunque no afecte a ninguna fila.
create function private.access_events_guard()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  raise exception 'access_events solo admite inserciones' using errcode = '23514';
end
$$;

create trigger access_events_guard
  before update or delete on public.access_events
  for each statement execute function private.access_events_guard();
create trigger access_events_no_truncate
  before truncate on public.access_events
  for each statement execute function private.reject_truncate();

alter table public.access_events enable row level security;
revoke all on public.access_events from anon, authenticated, service_role;
grant select on public.access_events to authenticated;

create policy access_events_select_admin on public.access_events
  for select to authenticated
  using (company_id = (select private.active_company_id()) and (select private.has_permission('access.manage')));

-- Rechazo con un código del vocabulario cerrado. El servidor solo reconoce la pareja exacta de SQLSTATE y mensaje:
-- 42501 cuando falta autorización y 23514 cuando el estado no es válido.
create function private.admin_reject(p_code text)
returns void
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  raise exception using
    errcode = case
      when p_code in ('no_account', 'membership_revoked', 'inactive_target', 'branch_not_authorized', 'last_admin') then '23514'
      else '42501'
    end,
    message = 'atlas.access:' || p_code;
end
$$;

-- Preámbulo común de las operaciones: contexto, filtro previo, bloqueo de la sociedad y permiso autoritativo.
create function private.admin_begin(out company uuid, out actor uuid)
language plpgsql
volatile
set search_path = pg_catalog, pg_temp
as $$
begin
  company := private.active_company_id();
  actor := private.active_membership_id();
  -- Con una instantánea fija, la comprobación posterior al bloqueo no vería la revocación recién confirmada.
  if private.current_user_id() is null or company is null or actor is null
     or pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    perform private.admin_reject('no_context');
  end if;
  -- Filtro previo: quien no administra no llega a retener ni a esperar el bloqueo de la sociedad.
  if not private.has_permission('access.manage') then
    perform private.admin_reject('not_admin');
  end if;
  -- Una operación de administración a la vez por sociedad. NO KEY no bloquea las claves foráneas de otras tablas.
  perform 1 from public.companies c where c.id = company for no key update;
  -- Comprobación autoritativa: en READ COMMITTED cada sentencia toma una instantánea nueva, así que ve lo que
  -- confirmó la operación anterior.
  if not private.has_permission('access.manage') then
    perform private.admin_reject('not_admin');
  end if;
end
$$;

-- Cierre común: evento en la misma transacción y comprobación defensiva de que queda un administrador.
create function private.admin_complete(
  p_company uuid,
  p_actor uuid,
  p_action text,
  p_membership uuid,
  p_branch uuid default null,
  p_role uuid default null,
  p_assignment uuid default null,
  p_revoked_assignments integer default null
)
returns text
language plpgsql
volatile
set search_path = pg_catalog, pg_temp
as $$
declare
  v_correlation text := pg_catalog.current_setting('app.correlation_id', true);
begin
  insert into public.access_events
    (company_id, actor_membership_id, action, membership_id, branch_id, role_id, assignment_id, revoked_assignments, correlation_id)
  values (
    p_company, p_actor, p_action, p_membership, p_branch, p_role, p_assignment, p_revoked_assignments,
    case
      when v_correlation ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_correlation::uuid
    end
  );
  if not exists (
    select 1
    from public.memberships m
    join public.membership_roles mr on mr.company_id = m.company_id and mr.membership_id = m.id
    join public.roles r on r.company_id = mr.company_id and r.id = mr.role_id
    join public.role_permissions rp on rp.company_id = r.company_id and rp.role_id = r.id
    where m.company_id = p_company
      and m.status = 'active'
      and mr.revoked_at is null
      and mr.branch_id is null
      and r.is_active
      and rp.permission_code = 'access.manage'
  ) then
    perform private.admin_reject('last_admin');
  end if;
  return 'applied';
end
$$;

-- Operaciones. Eluden la RLS por ser del propietario: cada consulta filtra por la sociedad del contexto. Orden fijo
-- de las comprobaciones: destino, self, estado, escalada e idempotencia. Devuelven applied o unchanged.

create function private.admin_add_membership(p_email text)
returns text
language plpgsql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ctx record;
  v_email text := pg_catalog.lower(pg_catalog.btrim(p_email));
  v_users uuid[];
  v_membership uuid;
  v_status text;
begin
  select * into v_ctx from private.admin_begin();
  if v_email is null or pg_catalog.length(v_email) not between 1 and 254 then
    perform private.admin_reject('no_account');
  end if;
  -- El índice de Auth distingue mayúsculas: puede haber varias cuentas con el mismo correo normalizado.
  select pg_catalog.array_agg(u.id) into v_users
  from auth.users u
  where pg_catalog.lower(u.email::text) = v_email
    and u.is_sso_user = false
    and u.deleted_at is null
    and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until <= pg_catalog.now());
  if coalesce(pg_catalog.cardinality(v_users), 0) <> 1 then
    perform private.admin_reject('no_account');
  end if;

  select m.id, m.status into v_membership, v_status
  from public.memberships m
  where m.company_id = v_ctx.company and m.user_id = v_users[1];
  if v_membership = v_ctx.actor then
    perform private.admin_reject('self');
  end if;
  if v_status = 'revoked' then
    perform private.admin_reject('membership_revoked');
  end if;
  if v_status = 'active' then
    return 'unchanged';
  end if;

  insert into public.memberships (company_id, user_id) values (v_ctx.company, v_users[1]) returning id into v_membership;
  return private.admin_complete(v_ctx.company, v_ctx.actor, 'membership.created', v_membership);
end
$$;

create function private.admin_revoke_membership(p_membership_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ctx record;
  v_status text;
  v_count integer;
begin
  select * into v_ctx from private.admin_begin();
  select m.status into v_status
  from public.memberships m
  where m.id = p_membership_id and m.company_id = v_ctx.company;
  if not found then
    perform private.admin_reject('not_found');
  end if;
  if p_membership_id = v_ctx.actor then
    perform private.admin_reject('self');
  end if;
  if v_status = 'revoked' then
    return 'unchanged';
  end if;

  -- El trigger de revocación duradera revoca las asignaciones al cambiar el estado: se cuentan antes.
  select pg_catalog.count(*) into v_count
  from public.membership_roles mr
  where mr.membership_id = p_membership_id and mr.company_id = v_ctx.company and mr.revoked_at is null;
  update public.memberships
  set status = 'revoked', revoked_at = pg_catalog.now()
  where id = p_membership_id and company_id = v_ctx.company;
  return private.admin_complete(v_ctx.company, v_ctx.actor, 'membership.revoked', p_membership_id, p_revoked_assignments => v_count);
end
$$;

create function private.admin_reactivate_membership(p_membership_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ctx record;
  v_status text;
begin
  select * into v_ctx from private.admin_begin();
  select m.status into v_status
  from public.memberships m
  where m.id = p_membership_id and m.company_id = v_ctx.company;
  if not found then
    perform private.admin_reject('not_found');
  end if;
  if p_membership_id = v_ctx.actor then
    perform private.admin_reject('self');
  end if;
  if v_status = 'active' then
    return 'unchanged';
  end if;

  update public.memberships
  set status = 'active', revoked_at = null
  where id = p_membership_id and company_id = v_ctx.company;
  return private.admin_complete(v_ctx.company, v_ctx.actor, 'membership.reactivated', p_membership_id);
end
$$;

create function private.admin_authorize_branch(p_membership_id uuid, p_branch_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ctx record;
  v_status text;
  v_branch_active boolean;
begin
  select * into v_ctx from private.admin_begin();
  select m.status, b.is_active into v_status, v_branch_active
  from public.memberships m
  join public.branches b on b.company_id = m.company_id
  where m.id = p_membership_id and m.company_id = v_ctx.company and b.id = p_branch_id;
  if not found then
    perform private.admin_reject('not_found');
  end if;
  if p_membership_id = v_ctx.actor then
    perform private.admin_reject('self');
  end if;
  if v_status <> 'active' or not v_branch_active then
    perform private.admin_reject('inactive_target');
  end if;
  -- La delegación amplía las asignaciones sin delegación. Se cuentan también las de roles inactivos, que podrían
  -- reactivarse: el actor necesita en la delegación cada permiso que la membresía ganaría.
  if exists (
    select 1
    from public.membership_roles mr
    join public.role_permissions rp on rp.company_id = mr.company_id and rp.role_id = mr.role_id
    join public.permissions p on p.code = rp.permission_code
    where mr.membership_id = p_membership_id
      and mr.company_id = v_ctx.company
      and mr.revoked_at is null
      and mr.branch_id is null
      and p.scope = 'branch'
      and not private.has_permission(p.code, p_branch_id)
  ) then
    perform private.admin_reject('escalation');
  end if;
  if exists (
    select 1
    from public.membership_branches mb
    where mb.membership_id = p_membership_id and mb.branch_id = p_branch_id and mb.company_id = v_ctx.company
  ) then
    return 'unchanged';
  end if;

  insert into public.membership_branches (company_id, membership_id, branch_id)
  values (v_ctx.company, p_membership_id, p_branch_id);
  return private.admin_complete(v_ctx.company, v_ctx.actor, 'branch.authorized', p_membership_id, p_branch => p_branch_id);
end
$$;

-- Retirar siempre es posible, también con la membresía revocada o la delegación inactiva.
create function private.admin_remove_branch(p_membership_id uuid, p_branch_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ctx record;
  v_count integer;
begin
  select * into v_ctx from private.admin_begin();
  perform 1
  from public.memberships m
  join public.branches b on b.company_id = m.company_id
  where m.id = p_membership_id and m.company_id = v_ctx.company and b.id = p_branch_id;
  if not found then
    perform private.admin_reject('not_found');
  end if;
  if p_membership_id = v_ctx.actor then
    perform private.admin_reject('self');
  end if;

  -- El trigger de revocación duradera revoca las asignaciones de la delegación al retirarla: se cuentan antes.
  select pg_catalog.count(*) into v_count
  from public.membership_roles mr
  where mr.membership_id = p_membership_id
    and mr.company_id = v_ctx.company
    and mr.branch_id = p_branch_id
    and mr.revoked_at is null;
  delete from public.membership_branches
  where membership_id = p_membership_id and branch_id = p_branch_id and company_id = v_ctx.company;
  if not found then
    return 'unchanged';
  end if;
  return private.admin_complete(v_ctx.company, v_ctx.actor, 'branch.removed', p_membership_id,
    p_branch => p_branch_id, p_revoked_assignments => v_count);
end
$$;

-- p_branch_id nulo: toda la sociedad y todas las delegaciones autorizadas a la membresía.
create function private.admin_assign_role(p_membership_id uuid, p_role_id uuid, p_branch_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ctx record;
  v_status text;
  v_role_active boolean;
  v_assignment uuid;
begin
  select * into v_ctx from private.admin_begin();
  select m.status, r.is_active into v_status, v_role_active
  from public.memberships m
  join public.roles r on r.company_id = m.company_id
  where m.id = p_membership_id and m.company_id = v_ctx.company and r.id = p_role_id;
  if not found or (p_branch_id is not null and not exists (
    select 1 from public.branches b where b.id = p_branch_id and b.company_id = v_ctx.company
  )) then
    perform private.admin_reject('not_found');
  end if;
  if p_membership_id = v_ctx.actor then
    perform private.admin_reject('self');
  end if;
  if v_status <> 'active' or not v_role_active then
    perform private.admin_reject('inactive_target');
  end if;
  if p_branch_id is not null and not exists (
    select 1
    from public.membership_branches mb
    where mb.membership_id = p_membership_id and mb.branch_id = p_branch_id and mb.company_id = v_ctx.company
  ) then
    perform private.admin_reject('branch_not_authorized');
  end if;
  -- El actor necesita cada permiso del rol en todo el ámbito que cubre la asignación. Sin delegación, son todas
  -- las autorizadas a la membresía, activas o no.
  if exists (
    select 1
    from public.role_permissions rp
    join public.permissions p on p.code = rp.permission_code
    where rp.role_id = p_role_id
      and rp.company_id = v_ctx.company
      and case
        when p.scope = 'company' then not private.has_permission(p.code)
        when p_branch_id is not null then not private.has_permission(p.code, p_branch_id)
        else exists (
          select 1
          from public.membership_branches mb
          where mb.membership_id = p_membership_id
            and mb.company_id = v_ctx.company
            and not private.has_permission(p.code, mb.branch_id)
        )
      end
  ) then
    perform private.admin_reject('escalation');
  end if;
  if exists (
    select 1
    from public.membership_roles mr
    where mr.membership_id = p_membership_id
      and mr.company_id = v_ctx.company
      and mr.role_id = p_role_id
      and mr.branch_id is not distinct from p_branch_id
      and mr.revoked_at is null
  ) then
    return 'unchanged';
  end if;

  insert into public.membership_roles (company_id, membership_id, role_id, branch_id)
  values (v_ctx.company, p_membership_id, p_role_id, p_branch_id)
  returning id into v_assignment;
  return private.admin_complete(v_ctx.company, v_ctx.actor, 'role.assigned', p_membership_id,
    p_branch => p_branch_id, p_role => p_role_id, p_assignment => v_assignment);
end
$$;

create function private.admin_revoke_assignment(p_assignment_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ctx record;
  v_assignment public.membership_roles%rowtype;
begin
  select * into v_ctx from private.admin_begin();
  select mr.* into v_assignment
  from public.membership_roles mr
  where mr.id = p_assignment_id and mr.company_id = v_ctx.company;
  if not found then
    perform private.admin_reject('not_found');
  end if;
  if v_assignment.membership_id = v_ctx.actor then
    perform private.admin_reject('self');
  end if;
  if v_assignment.revoked_at is not null then
    return 'unchanged';
  end if;

  update public.membership_roles
  set revoked_at = pg_catalog.now()
  where id = p_assignment_id and company_id = v_ctx.company;
  return private.admin_complete(v_ctx.company, v_ctx.actor, 'role.revoked', v_assignment.membership_id,
    p_branch => v_assignment.branch_id, p_role => v_assignment.role_id, p_assignment => p_assignment_id);
end
$$;

-- Funciones internas: solo las ejecuta el propietario, desde las operaciones y los triggers.
revoke all on function private.access_events_before_insert() from public;
revoke all on function private.access_events_guard() from public;
revoke all on function private.admin_reject(text) from public;
revoke all on function private.admin_begin() from public;
revoke all on function private.admin_complete(uuid, uuid, text, uuid, uuid, uuid, uuid, integer) from public;

revoke all on function private.list_member_emails() from public;
revoke all on function private.admin_add_membership(text) from public;
revoke all on function private.admin_revoke_membership(uuid) from public;
revoke all on function private.admin_reactivate_membership(uuid) from public;
revoke all on function private.admin_authorize_branch(uuid, uuid) from public;
revoke all on function private.admin_remove_branch(uuid, uuid) from public;
revoke all on function private.admin_assign_role(uuid, uuid, uuid) from public;
revoke all on function private.admin_revoke_assignment(uuid) from public;
grant execute on function private.list_member_emails() to authenticated;
grant execute on function private.admin_add_membership(text) to authenticated;
grant execute on function private.admin_revoke_membership(uuid) to authenticated;
grant execute on function private.admin_reactivate_membership(uuid) to authenticated;
grant execute on function private.admin_authorize_branch(uuid, uuid) to authenticated;
grant execute on function private.admin_remove_branch(uuid, uuid) to authenticated;
grant execute on function private.admin_assign_role(uuid, uuid, uuid) to authenticated;
grant execute on function private.admin_revoke_assignment(uuid) to authenticated;
