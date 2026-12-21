-- Sociedades, delegaciones, membresías y delegaciones autorizadas con lectura aislada por RLS.
-- Ver openspec/changes/archive/2026-12-21-add-tenancy-foundation/design.md.

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9-]{1,19}$'),
  name text not null check (length(btrim(name)) between 1 and 200),
  country_code text not null check (country_code in ('ES', 'CL')),
  currency_code text not null check (currency_code in ('EUR', 'CLP')),
  time_zone text not null check (length(time_zone) between 1 and 64),
  created_at timestamptz not null default now()
);

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{1,19}$'),
  name text not null check (length(btrim(name)) between 1 and 200),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, code),
  -- Destino de las claves compuestas que conservan la sociedad.
  unique (company_id, id)
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  -- Sin cascada: borrar un usuario con membresías falla y conserva la evidencia para la futura auditoría.
  user_id uuid not null references auth.users (id),
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (company_id, user_id),
  unique (company_id, id),
  check ((status = 'revoked') = (revoked_at is not null))
);

create index memberships_user_id_idx on public.memberships (user_id);

create table public.membership_branches (
  company_id uuid not null,
  membership_id uuid not null,
  branch_id uuid not null,
  primary key (membership_id, branch_id),
  foreign key (company_id, membership_id) references public.memberships (company_id, id),
  foreign key (company_id, branch_id) references public.branches (company_id, id)
);

create index membership_branches_branch_idx on public.membership_branches (company_id, branch_id);

-- Funciones de contexto. Esquema no expuesto por la API de datos.
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Sociedad activa fijada por el servidor en la transacción. Un valor ausente o mal formado equivale a ninguna.
create function private.active_company_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select case
    when pg_catalog.current_setting('app.company_id', true) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then pg_catalog.current_setting('app.company_id', true)::uuid
  end
$$;

-- Usuario de la sesión: reclamación sub de request.jwt.claims, que es lo que fijan PostgREST y el servidor.
-- No se usa auth.uid(): la de esta imagen solo lee el ajuste heredado request.jwt.claim.sub, y la de Supabase Auth
-- le da prioridad, de modo que un valor heredado residual suplantaría al usuario. Unas reclamaciones que no son JSON
-- o un sub que no es un UUID equivalen a ningún usuario.
create function private.current_user_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select case
    when sub ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then sub::uuid
  end
  from (
    -- CASE anidado: AND no garantiza el orden de evaluación y la conversión de un texto no válido fallaría.
    select case
      when pg_catalog.pg_input_is_valid(claims, 'jsonb') then
        case when pg_catalog.jsonb_typeof(claims::jsonb) = 'object' then claims::jsonb ->> 'sub' end
    end as sub
    from (select pg_catalog.current_setting('request.jwt.claims', true) as claims) as setting
  ) as parsed
$$;

-- Membresía activa del usuario de la sesión en la sociedad activa. SECURITY DEFINER evita evaluar
-- de forma recursiva la política de memberships y solo devuelve datos del propio usuario.
create function private.active_membership_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id
  from public.memberships m
  where m.company_id = private.active_company_id()
    and m.user_id = private.current_user_id()
    and m.status = 'active'
$$;

revoke all on function private.current_user_id() from public;
revoke all on function private.active_company_id() from public;
revoke all on function private.active_membership_id() from public;
grant execute on function private.current_user_id() to authenticated;
grant execute on function private.active_company_id() to authenticated;
grant execute on function private.active_membership_id() to authenticated;

alter table public.companies enable row level security;
alter table public.branches enable row level security;
alter table public.memberships enable row level security;
alter table public.membership_branches enable row level security;

-- Supabase concede por defecto todos los privilegios de public a anon y authenticated.
revoke all on public.companies, public.branches, public.memberships, public.membership_branches from anon, authenticated;
grant select on public.companies, public.branches, public.memberships, public.membership_branches to authenticated;

-- Las funciones se envuelven en una subconsulta para que PostgreSQL las evalúe una vez por consulta y no por fila.
create policy companies_select_active on public.companies
  for select to authenticated
  using (id = (select private.active_company_id()) and (select private.active_membership_id()) is not null);

create policy memberships_select_own on public.memberships
  for select to authenticated
  using (id = (select private.active_membership_id()));

create policy membership_branches_select_own on public.membership_branches
  for select to authenticated
  using (membership_id = (select private.active_membership_id()));

create policy branches_select_authorized on public.branches
  for select to authenticated
  using (
    company_id = (select private.active_company_id())
    and exists (
      select 1
      from public.membership_branches mb
      where mb.membership_id = (select private.active_membership_id())
        and mb.branch_id = branches.id
    )
  );

-- Los objetos futuros de public no heredan los privilegios amplios por defecto de Supabase: cada módulo
-- concede explícitamente lo que necesite. Las funciones nuevas tampoco son ejecutables por PUBLIC.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;
