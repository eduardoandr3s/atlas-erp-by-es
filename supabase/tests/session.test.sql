-- Rol de conexión del servidor (atlas_app) y sociedades propias (private.list_own_companies).
-- Ver openspec/changes/archive/2026-12-21-add-authenticated-session/design.md, «Adaptador transaccional» y «Sociedad activa».
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(21);

-- Datos ficticios propios de la prueba.
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000005a1', 'ana.session@example.test'),
  ('00000000-0000-4000-8000-0000000005b1', 'bruno.session@example.test'),
  ('00000000-0000-4000-8000-0000000005c1', 'carla.session@example.test'),
  ('00000000-0000-4000-8000-0000000005d1', 'diego.session@example.test');

insert into public.companies (id, code, name, country_code, currency_code, time_zone) values
  ('00000000-0000-4000-8000-0000000005e5', 'SES-ES', 'Sesión ES', 'ES', 'EUR', 'Europe/Madrid'),
  ('00000000-0000-4000-8000-0000000005c7', 'SES-CL', 'Sesión CL', 'CL', 'CLP', 'America/Santiago');

insert into public.memberships (company_id, user_id) values
  ('00000000-0000-4000-8000-0000000005e5', '00000000-0000-4000-8000-0000000005a1'),
  ('00000000-0000-4000-8000-0000000005e5', '00000000-0000-4000-8000-0000000005b1'),
  ('00000000-0000-4000-8000-0000000005c7', '00000000-0000-4000-8000-0000000005b1'),
  ('00000000-0000-4000-8000-0000000005e5', '00000000-0000-4000-8000-0000000005c1');

update public.memberships set status = 'revoked', revoked_at = now()
where user_id = '00000000-0000-4000-8000-0000000005c1';

-- Sociedades propias como authenticated con las reclamaciones indicadas.
create function pg_temp.own_codes(p_claims text, p_company text default '')
returns text[]
language plpgsql
as $$
declare
  result text[];
begin
  perform set_config('request.jwt.claims', p_claims, true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('app.company_id', p_company, true);
  set local role authenticated;
  select coalesce(array_agg(code order by code), '{}') into result from private.list_own_companies();
  reset role;
  return result;
end
$$;

-- Atributos del rol.
select ok((select rolcanlogin from pg_roles where rolname = 'atlas_app'), 'atlas_app puede iniciar sesión');
select ok(not (select rolinherit from pg_roles where rolname = 'atlas_app'), 'atlas_app es NOINHERIT');
select ok(not (select rolbypassrls from pg_roles where rolname = 'atlas_app'), 'atlas_app no elude RLS');
select ok(
  not (select rolsuper or rolcreaterole or rolcreatedb or rolreplication from pg_roles where rolname = 'atlas_app'),
  'atlas_app no es superusuario ni crea roles, bases o réplicas'
);

-- Pertenencias: solo a authenticated, sin heredar ni administrar, y nadie puede asumir atlas_app.
select is(
  (select string_agg(format('%s|%s|%s|%s', r.rolname, m.inherit_option, m.set_option, m.admin_option), ',')
   from pg_auth_members m join pg_roles r on r.oid = m.roleid
   where m.member = 'atlas_app'::regrole),
  'authenticated|f|t|f',
  'atlas_app solo pertenece a authenticated, con SET y sin INHERIT ni ADMIN'
);
select is(
  (select count(*)::int from pg_auth_members where roleid = 'atlas_app'::regrole and (inherit_option or set_option)),
  0,
  'ningún rol hereda atlas_app ni puede asumirlo'
);
select is(
  (select string_agg(member::regrole::text, ',') from pg_auth_members where roleid = 'atlas_app'::regrole),
  'postgres',
  'solo postgres, que lo creó, administra atlas_app'
);

-- Sin privilegios propios sobre esquemas, tablas, secuencias, funciones ni la base.
select is(
  (select count(*)::int from (
    select (aclexplode(relacl)).grantee from pg_class where relacl is not null
    union all select (aclexplode(proacl)).grantee from pg_proc where proacl is not null
    union all select (aclexplode(nspacl)).grantee from pg_namespace where nspacl is not null
    union all select (aclexplode(datacl)).grantee from pg_database where datacl is not null
  ) as grants where grantee = 'atlas_app'::regrole),
  0,
  'atlas_app no tiene privilegios propios'
);

select ok(
  (select setconfig @> array['idle_in_transaction_session_timeout=10s', 'lock_timeout=5s', 'statement_timeout=15s']
   from pg_db_role_setting where setrole = 'atlas_app'::regrole and setdatabase = 0),
  'atlas_app limita transacciones inactivas, bloqueos y sentencias'
);

-- Conectado como atlas_app (simulado con SET ROLE dentro de esta transacción revertida). Las funciones de pgTAP
-- no son ejecutables por atlas_app: el resultado se obtiene con una función temporal que devuelve el SQLSTATE.
-- SET ROLE se autoriza contra el usuario de la sesión (aquí postgres), así que los cambios de rol desde una
-- conexión real de atlas_app se prueban en tests/session.test.mjs.
grant atlas_app to postgres with set true;

create function pg_temp.sqlstate_as(p_role text, p_sql text)
returns text
language plpgsql
as $$
begin
  begin
    execute format('set local role %I', p_role);
    execute p_sql;
    -- Fuerza la reversión de la subtransacción, incluido el cambio de rol.
    raise exception using errcode = 'P0042';
  exception when others then
    return case when sqlstate = 'P0042' then 'ok' else sqlstate end;
  end;
end
$$;

select is(pg_temp.sqlstate_as('atlas_app', 'select count(*) from public.companies'), '42501', 'atlas_app sin SET ROLE no lee sociedades');
select is(pg_temp.sqlstate_as('atlas_app', 'select count(*) from public.memberships'), '42501', 'atlas_app sin SET ROLE no lee membresías');
select is(current_user::text, 'postgres', 'el rol vuelve a postgres tras cada comprobación');

-- Sociedades propias.
select is(pg_temp.own_codes('{"sub":"00000000-0000-4000-8000-0000000005a1"}'), array['SES-ES'], 'Ana solo ve Sesión ES');
select is(pg_temp.own_codes('{"sub":"00000000-0000-4000-8000-0000000005b1"}'), array['SES-CL', 'SES-ES'], 'Bruno ve sus dos sociedades');
select is(pg_temp.own_codes('{"sub":"00000000-0000-4000-8000-0000000005c1"}'), '{}'::text[], 'Carla, revocada, no ve ninguna');
select is(pg_temp.own_codes('{"sub":"00000000-0000-4000-8000-0000000005d1"}'), '{}'::text[], 'Diego, sin membresías, no ve ninguna');
select is(pg_temp.own_codes(''), '{}'::text[], 'sin reclamaciones no hay sociedades');
select is(pg_temp.own_codes('{"sub":"no-es-un-uuid"}'), '{}'::text[], 'un sub no válido no tiene sociedades');
select is(
  pg_temp.own_codes('{"sub":"00000000-0000-4000-8000-0000000005b1"}', '00000000-0000-4000-8000-0000000005c7'),
  array['SES-CL', 'SES-ES'],
  'la lista no depende de la sociedad activa'
);

select is(pg_temp.sqlstate_as('anon', 'select * from private.list_own_companies()'), '42501', 'anon no puede listar sociedades');

select ok(
  (select prosecdef and provolatile = 's' and proconfig @> array['search_path=pg_catalog, pg_temp']
   from pg_proc where oid = 'private.list_own_companies()'::regprocedure)
  and not exists (
    select 1 from pg_proc, aclexplode(proacl) as acl
    where oid = 'private.list_own_companies()'::regprocedure and acl.grantee = 0
  ),
  'list_own_companies es SECURITY DEFINER, STABLE, con search_path vacío y sin EXECUTE público'
);

select * from finish(true);
rollback;
