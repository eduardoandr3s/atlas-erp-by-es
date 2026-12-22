-- Rol de conexión del servidor y sociedades propias del usuario de la sesión.
-- Ver openspec/changes/archive/2026-12-21-add-authenticated-session/design.md.

-- El servidor se conecta como atlas_app y en cada transacción cambia a authenticated con SET LOCAL ROLE.
-- Sin ese cambio no tiene privilegios: un contexto olvidado falla cerrado. La contraseña la fija db:reset
-- con un verificador SCRAM, nunca esta migración.
create role atlas_app login noinherit nobypassrls nosuperuser nocreatedb nocreaterole noreplication;

-- Desde PostgreSQL 16, NOINHERIT solo es el valor por defecto de cada GRANT: se fija explícitamente.
grant authenticated to atlas_app with inherit false, set true;

-- Límites de la conexión: una transacción olvidada o bloqueada no retiene recursos.
alter role atlas_app set idle_in_transaction_session_timeout = '10s';
alter role atlas_app set lock_timeout = '5s';
alter role atlas_app set statement_timeout = '15s';

-- Sociedades con membresía activa del usuario de la transacción, para elegir la sociedad activa antes de
-- fijarla. No depende de app.company_id. Sin usuario válido no devuelve nada.
create function private.list_own_companies()
returns table (id uuid, code text, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.code, c.name
  from public.memberships m
  join public.companies c on c.id = m.company_id
  where m.user_id = private.current_user_id()
    and m.status = 'active'
  order by c.code
$$;

revoke all on function private.list_own_companies() from public;
grant execute on function private.list_own_companies() to authenticated;
