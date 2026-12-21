-- Aislamiento de lectura por sociedad, membresía y delegación. Datos ficticios. Todo se revierte al terminar.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(53);

-- Usuarios ficticios: Ana (ES, Madrid y la delegación inactiva Zaragoza), Bruno (ES Madrid y Barcelona; CL Santiago),
-- Carla (ES revocada, con Madrid aún vinculada) y Diego (sin membresías).
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'ana@example.test'),
  ('00000000-0000-4000-8000-00000000000b', 'bruno@example.test'),
  ('00000000-0000-4000-8000-00000000000c', 'carla@example.test'),
  ('00000000-0000-4000-8000-00000000000d', 'diego@example.test');

insert into public.companies (id, code, name, country_code, currency_code, time_zone) values
  ('10000000-0000-4000-8000-000000000001', 'TEST-ES', 'Atlas ES Pruebas', 'ES', 'EUR', 'Europe/Madrid'),
  ('10000000-0000-4000-8000-000000000002', 'TEST-CL', 'Atlas CL Pruebas', 'CL', 'CLP', 'America/Santiago');

insert into public.branches (id, company_id, code, name, is_active) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'MAD', 'Madrid', true),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'BCN', 'Barcelona', true),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'ZAZ', 'Zaragoza', false),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'SCL', 'Santiago', true);

insert into public.memberships (id, company_id, user_id, status, revoked_at) values
  ('30000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000a', 'active', null),
  ('30000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000b', 'active', null),
  ('30000000-0000-4000-8000-0000000000b2', '10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-00000000000b', 'active', null),
  ('30000000-0000-4000-8000-00000000000c', '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000c', 'revoked', now());

insert into public.membership_branches (company_id, membership_id, branch_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-000000000004'),
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '20000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-0000000000b2', '20000000-0000-4000-8000-000000000003'),
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000c', '20000000-0000-4000-8000-000000000001');

-- Las aserciones se ejecutan como postgres sobre resultados calculados con el rol y el contexto de cada caso.
-- Así pgTAP conserva sus tablas temporales y las consultas evaluadas no tienen BYPASSRLS.
-- Las membresías se identifican por su UUID para distinguir la propia de la de otro usuario.
create temporary table visible (case_name text, relation text, code text) on commit drop;
grant insert on visible to authenticated;

create function pg_temp.capture(case_name text, claims text, company_id text, legacy_sub text default '')
returns void
language plpgsql
as $$
begin
  -- El adaptador fija siempre los tres valores al empezar la transacción, aunque estén vacíos.
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(legacy_sub, ''), true);
  perform set_config('app.company_id', coalesce(company_id, ''), true);
  execute 'set local role authenticated';
  if current_user <> 'authenticated' then
    raise exception 'La captura % no se ejecuta como authenticated', case_name;
  end if;
  insert into pg_temp.visible select case_name, 'company', code from public.companies;
  insert into pg_temp.visible select case_name, 'branch', code from public.branches;
  insert into pg_temp.visible select case_name, 'membership', id::text from public.memberships;
  insert into pg_temp.visible select case_name, 'membership_branch', membership_id::text || '/' || branch_id::text
    from public.membership_branches;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('app.company_id', '', true);
end
$$;

create function pg_temp.claims(user_id text) returns text language sql
as $$ select json_build_object('sub', user_id, 'role', 'authenticated')::text $$;

select pg_temp.capture('ana-es', pg_temp.claims('00000000-0000-4000-8000-00000000000a'), '10000000-0000-4000-8000-000000000001');
select pg_temp.capture('ana-cl', pg_temp.claims('00000000-0000-4000-8000-00000000000a'), '10000000-0000-4000-8000-000000000002');
select pg_temp.capture('bruno-es', pg_temp.claims('00000000-0000-4000-8000-00000000000b'), '10000000-0000-4000-8000-000000000001');
select pg_temp.capture('bruno-cl', pg_temp.claims('00000000-0000-4000-8000-00000000000b'), '10000000-0000-4000-8000-000000000002');
select pg_temp.capture('bruno-none', pg_temp.claims('00000000-0000-4000-8000-00000000000b'), null);
select pg_temp.capture('bruno-invalid', pg_temp.claims('00000000-0000-4000-8000-00000000000b'), 'not-a-uuid');
select pg_temp.capture('bruno-braces', pg_temp.claims('00000000-0000-4000-8000-00000000000b'), '{10000000-0000-4000-8000-000000000001}');
select pg_temp.capture('carla-es', pg_temp.claims('00000000-0000-4000-8000-00000000000c'), '10000000-0000-4000-8000-000000000001');
select pg_temp.capture('diego-es', pg_temp.claims('00000000-0000-4000-8000-00000000000d'), '10000000-0000-4000-8000-000000000001');
select pg_temp.capture('no-claims-es', null, '10000000-0000-4000-8000-000000000001');
select pg_temp.capture('bad-json-es', '{"sub":', '10000000-0000-4000-8000-000000000001');
select pg_temp.capture('array-json-es', '["00000000-0000-4000-8000-00000000000b"]', '10000000-0000-4000-8000-000000000001');
select pg_temp.capture('bad-sub-es', '{"sub":"bruno"}', '10000000-0000-4000-8000-000000000001');
-- Un ajuste heredado residual no suplanta al usuario de las reclamaciones.
select pg_temp.capture('legacy-sub-es', pg_temp.claims('00000000-0000-4000-8000-00000000000d'), '10000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-00000000000b');
select pg_temp.capture('legacy-only-es', null, '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000b');

select set_eq($$select relation, code from visible where case_name = 'ana-es'$$,
  $$values ('company', 'TEST-ES'), ('branch', 'MAD'), ('branch', 'ZAZ'), ('membership', '30000000-0000-4000-8000-00000000000a'),
    ('membership_branch', '30000000-0000-4000-8000-00000000000a/20000000-0000-4000-8000-000000000001'),
    ('membership_branch', '30000000-0000-4000-8000-00000000000a/20000000-0000-4000-8000-000000000004')$$,
  'Ana en Atlas ES ve su sociedad, su membresía, Madrid y la delegación inactiva autorizada, y nada de Bruno');
select is_empty($$select 1 from visible where case_name = 'ana-cl'$$, 'Ana con Atlas CL activa no ve nada');
select set_eq($$select relation, code from visible where case_name = 'bruno-es'$$,
  $$values ('company', 'TEST-ES'), ('branch', 'MAD'), ('branch', 'BCN'), ('membership', '30000000-0000-4000-8000-0000000000b1'),
    ('membership_branch', '30000000-0000-4000-8000-0000000000b1/20000000-0000-4000-8000-000000000001'),
    ('membership_branch', '30000000-0000-4000-8000-0000000000b1/20000000-0000-4000-8000-000000000002')$$,
  'Bruno en Atlas ES ve Madrid y Barcelona, solo su membresía y nada de Atlas CL');
select set_eq($$select relation, code from visible where case_name = 'bruno-cl'$$,
  $$values ('company', 'TEST-CL'), ('branch', 'SCL'), ('membership', '30000000-0000-4000-8000-0000000000b2'),
    ('membership_branch', '30000000-0000-4000-8000-0000000000b2/20000000-0000-4000-8000-000000000003')$$,
  'Bruno en Atlas CL ve solo Santiago');
select is_empty($$select 1 from visible where case_name = 'bruno-none'$$, 'Sin sociedad activa no se ve nada');
select is_empty($$select 1 from visible where case_name = 'bruno-invalid'$$, 'Una sociedad activa no válida equivale a ninguna');
select is_empty($$select 1 from visible where case_name = 'bruno-braces'$$, 'Un UUID con llaves equivale a ninguna sociedad');
select is_empty($$select 1 from visible where case_name = 'carla-es'$$, 'Una membresía revocada no ve nada aunque conserve delegaciones');
select is_empty($$select 1 from visible where case_name = 'diego-es'$$, 'Un usuario sin membresías no ve nada');
select is_empty($$select 1 from visible where case_name = 'no-claims-es'$$, 'Sin reclamaciones no se ve nada');
select is_empty($$select 1 from visible where case_name = 'bad-json-es'$$, 'Unas reclamaciones que no son JSON no conceden acceso');
select is_empty($$select 1 from visible where case_name = 'array-json-es'$$, 'Unas reclamaciones que no son un objeto no conceden acceso');
select is_empty($$select 1 from visible where case_name = 'bad-sub-es'$$, 'Un sub que no es UUID no concede acceso');
select is_empty($$select 1 from visible where case_name = 'legacy-sub-es'$$, 'El ajuste heredado de Bruno no suplanta a Diego');
select is_empty($$select 1 from visible where case_name = 'legacy-only-es'$$, 'El ajuste heredado por sí solo no concede acceso');

-- Rol anónimo: sin privilegios sobre ninguna tabla.
set local role anon;
select throws_ok('select 1 from public.companies', '42501', null, 'anon no puede leer companies');
select throws_ok('select 1 from public.branches', '42501', null, 'anon no puede leer branches');
select throws_ok('select 1 from public.memberships', '42501', null, 'anon no puede leer memberships');
select throws_ok('select 1 from public.membership_branches', '42501', null, 'anon no puede leer membership_branches');
select throws_ok('select private.active_membership_id()', '42501', null, 'anon no puede usar las funciones de contexto');
reset role;

-- Escritura directa como Bruno en su propia sociedad activa.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true) is not null as ctx \gset
select set_config('app.company_id', '10000000-0000-4000-8000-000000000001', true) is not null as ctx \gset
set local role authenticated;
select throws_ok($$insert into public.companies (code, name, country_code, currency_code, time_zone) values ('X-ES', 'X', 'ES', 'EUR', 'Europe/Madrid')$$,
  '42501', null, 'authenticated no puede crear sociedades');
select throws_ok($$insert into public.branches (company_id, code, name) values ('10000000-0000-4000-8000-000000000001', 'VAL', 'Valencia')$$,
  '42501', null, 'authenticated no puede crear delegaciones');
select throws_ok($$insert into public.memberships (company_id, user_id) values ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-00000000000a')$$,
  '42501', null, 'authenticated no puede crear membresías');
select throws_ok($$insert into public.membership_branches (company_id, membership_id, branch_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '20000000-0000-4000-8000-000000000004')$$,
  '42501', null, 'authenticated no puede autorizarse delegaciones');
select throws_ok($$update public.memberships set status = 'active', revoked_at = null$$,
  '42501', null, 'authenticated no puede reactivar membresías');
select throws_ok($$update public.memberships set company_id = '10000000-0000-4000-8000-000000000002' where id = '30000000-0000-4000-8000-0000000000b1'$$,
  '42501', null, 'authenticated no puede mover su membresía a otra sociedad');
select throws_ok($$update public.branches set name = 'Otra'$$, '42501', null, 'authenticated no puede modificar delegaciones');
select throws_ok($$delete from public.membership_branches$$, '42501', null, 'authenticated no puede retirar autorizaciones');
select throws_ok($$delete from public.companies$$, '42501', null, 'authenticated no puede borrar sociedades');
select throws_ok($$truncate public.memberships$$, '42501', null, 'authenticated no puede vaciar membresías');
select throws_ok($$select 1 from public.branches for update$$, '42501', null, 'authenticated no puede bloquear filas para modificarlas');
reset role;
select set_config('request.jwt.claims', '', true) is not null as ctx \gset
select set_config('app.company_id', '', true) is not null as ctx \gset

select results_eq($$select count(*)::int from public.memberships where status = 'active' and company_id in
  ('10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002')$$, array[3],
  'Las membresías activas siguen intactas tras los intentos de escritura');

-- Integridad, comprobada con el rol propietario.
select throws_ok($$insert into public.membership_branches (company_id, membership_id, branch_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-000000000003')$$,
  '23503', null, 'Una membresía de Atlas ES no puede recibir una delegación de Atlas CL');
select throws_ok($$insert into public.membership_branches (company_id, membership_id, branch_id) values
  ('10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-000000000003')$$,
  '23503', null, 'La sociedad de la autorización debe coincidir con la de la membresía');
select throws_ok($$insert into public.membership_branches (company_id, membership_id, branch_id) values
  (null, '30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-000000000002')$$,
  '23502', null, 'Una autorización sin sociedad no elude las claves compuestas');
select throws_ok($$insert into public.branches (company_id, code, name) values ('10000000-0000-4000-8000-000000000001', 'MAD', 'Madrid 2')$$,
  '23505', null, 'El código de delegación es único en la sociedad');
select lives_ok($$insert into public.branches (company_id, code, name) values ('10000000-0000-4000-8000-000000000002', 'MAD', 'Madrid Chile')$$,
  'El mismo código puede existir en otra sociedad');
select throws_ok($$update public.memberships set status = 'revoked' where id = '30000000-0000-4000-8000-00000000000a'$$,
  '23514', null, 'Una membresía revocada exige fecha de revocación');
select throws_ok($$update public.memberships set revoked_at = now() where id = '30000000-0000-4000-8000-0000000000b1'$$,
  '23514', null, 'Una membresía activa no admite fecha de revocación');
select throws_ok($$insert into public.memberships (company_id, user_id) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000a')$$,
  '23505', null, 'Un usuario tiene una sola membresía por sociedad');
select throws_ok($$delete from auth.users where id = '00000000-0000-4000-8000-00000000000c'$$,
  '23503', null, 'Borrar un usuario con membresías falla y conserva la evidencia');
select throws_ok($$delete from public.memberships where id = '30000000-0000-4000-8000-00000000000a'$$,
  '23503', null, 'Borrar una membresía con delegaciones autorizadas falla');

-- Catálogo: toda tabla de public tiene RLS, anon no tiene privilegios y authenticated solo lectura.
-- Incluye vistas, vistas materializadas y tablas foráneas, que no aplican RLS por sí mismas.
select is_empty($$select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity$$,
  'Todas las tablas de public tienen RLS');
select is_empty($$select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm', 'f')
  and has_table_privilege('anon', oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')$$,
  'anon no tiene privilegios sobre las relaciones de public');
select is_empty($$select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm', 'f')
  and has_table_privilege('authenticated', oid, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')$$,
  'authenticated solo puede leer las relaciones de public');
select is_empty($$select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('v', 'm', 'f')
  and has_table_privilege('authenticated', oid, 'SELECT')
  and not (relkind = 'v' and coalesce(reloptions, '{}') @> array['security_invoker=true'])$$,
  'Las vistas legibles de public aplican la RLS de quien consulta');
select is_empty($$select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
  and has_function_privilege('anon', p.oid, 'EXECUTE')$$,
  'anon no ejecuta funciones de public');
select is_empty($$select p.oid::regprocedure from pg_proc p where p.pronamespace = 'private'::regnamespace
  and (has_function_privilege('anon', p.oid, 'EXECUTE') or p.proacl is null or array_to_string(p.proacl, ',') ~ '(^|,)=X')$$,
  'Las funciones de private no son ejecutables por anon ni por PUBLIC');
select ok(not has_schema_privilege('anon', 'private', 'USAGE'), 'anon no usa el esquema private');
select is_empty($$select rolname from pg_roles where rolname in ('anon', 'authenticated') and (rolbypassrls or rolsuper)$$,
  'anon y authenticated no omiten RLS');
select is_empty($$select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p')
  and pg_get_userbyid(relowner) in ('anon', 'authenticated')$$,
  'anon y authenticated no son propietarios de ninguna tabla');

-- Una tabla nueva en public no hereda privilegios para anon ni authenticated.
create table public.default_privileges_probe (id int);
select ok(not has_table_privilege('anon', 'public.default_privileges_probe', 'SELECT')
  and not has_table_privilege('authenticated', 'public.default_privileges_probe', 'SELECT, INSERT'),
  'Las tablas nuevas de public no conceden privilegios por defecto');
create function public.default_privileges_probe_fn() returns int language sql as 'select 1';
select ok(not has_function_privilege('anon', 'public.default_privileges_probe_fn()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.default_privileges_probe_fn()', 'EXECUTE'),
  'Las funciones nuevas de public no son ejecutables por defecto');

select * from finish(true);
rollback;
