-- Roles, asignaciones y evaluación de permisos por sociedad y delegación. Datos ficticios. Todo se revierte al terminar.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(122);

-- Usuarios ficticios: Ana (ES: Madrid, Barcelona, la inactiva Zaragoza), Bruno (ES: Madrid y Barcelona; CL: Santiago),
-- Carla (ES revocada), Diego (sin membresías) y Elena (ES: Madrid), que se revoca durante la prueba.
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'ana@example.test'),
  ('00000000-0000-4000-8000-00000000000b', 'bruno@example.test'),
  ('00000000-0000-4000-8000-00000000000c', 'carla@example.test'),
  ('00000000-0000-4000-8000-00000000000d', 'diego@example.test'),
  ('00000000-0000-4000-8000-00000000000e', 'elena@example.test');

insert into public.companies (id, code, name, country_code, currency_code, time_zone) values
  ('10000000-0000-4000-8000-000000000001', 'TEST-ES', 'Atlas ES Pruebas', 'ES', 'EUR', 'Europe/Madrid'),
  ('10000000-0000-4000-8000-000000000002', 'TEST-CL', 'Atlas CL Pruebas', 'CL', 'CLP', 'America/Santiago');

insert into public.branches (id, company_id, code, name, is_active) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'MAD', 'Madrid', true),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'BCN', 'Barcelona', true),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'ZAZ', 'Zaragoza', false),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'VAL', 'Valencia', true),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'SCL', 'Santiago', true);

insert into public.memberships (id, company_id, user_id, status, revoked_at) values
  ('30000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000a', 'active', null),
  ('30000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000b', 'active', null),
  ('30000000-0000-4000-8000-0000000000b2', '10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-00000000000b', 'active', null),
  ('30000000-0000-4000-8000-00000000000c', '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000c', 'revoked', now()),
  ('30000000-0000-4000-8000-00000000000e', '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000e', 'active', null);

insert into public.membership_branches (company_id, membership_id, branch_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-000000000004'),
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '20000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-0000000000b2', '20000000-0000-4000-8000-000000000003'),
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000c', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000e', '20000000-0000-4000-8000-000000000001');

-- Permisos de prueba de ámbito delegación, solo dentro de esta transacción.
insert into public.permissions (code, scope, description) values
  ('test.read', 'branch', 'Lectura de prueba'),
  ('test.write', 'branch', 'Escritura de prueba');

insert into public.roles (id, company_id, code, name, is_active) values
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'EDITOR', 'Edición', true),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'READER', 'Lectura', true),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'ADMIN-T', 'Administración', true),
  ('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'OLD-EDITOR', 'Edición antigua', false),
  ('40000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'BRANCH-ADMIN', 'Administración local', true),
  ('40000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 'UNUSED', 'Sin asignar', true),
  ('40000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000002', 'ADMIN-CL', 'Administración Chile', true),
  ('40000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000002', 'EMPTY-CL', 'Sin permisos Chile', true);

insert into public.role_permissions (company_id, role_id, permission_code) values
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'test.read'),
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'test.write'),
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'test.read'),
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000003', 'access.manage'),
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000003', 'test.read'),
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000004', 'test.write'),
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000005', 'access.manage'),
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000006', 'test.write'),
  ('10000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000009', 'access.manage'),
  ('10000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000009', 'test.read'),
  ('10000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000009', 'test.write');

-- Ana: edición en Madrid y en la inactiva Zaragoza, lectura en Barcelona, administración solo de Madrid y
-- un rol inactivo en Barcelona. Bruno: administración de Atlas ES y de Atlas CL sin delegación, y lectura en
-- Barcelona. Carla, revocada, no tiene asignaciones. Elena: edición en Madrid y lectura sin delegación.
insert into public.membership_roles (id, company_id, membership_id, role_id, branch_id) values
  ('50000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002'),
  ('50000000-0000-4000-8000-0000000000a3', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '40000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-0000000000a4', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '40000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000002'),
  ('50000000-0000-4000-8000-0000000000a5', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000004'),
  ('50000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '40000000-0000-4000-8000-000000000003', null),
  ('50000000-0000-4000-8000-0000000000b3', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002'),
  ('50000000-0000-4000-8000-0000000000b2', '10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-0000000000b2', '40000000-0000-4000-8000-000000000009', null),
  ('50000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000e', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('50000000-0000-4000-8000-0000000000e2', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000e', '40000000-0000-4000-8000-000000000002', null);

create function pg_temp.claims(user_id text) returns text language sql
as $$ select json_build_object('sub', user_id, 'role', 'authenticated')::text $$;

-- Evalúa un permiso como authenticated con el contexto indicado y restaura el rol. Devuelve el valor tal cual,
-- de modo que is(..., false) distingue un NULL de una denegación.
create function pg_temp.perm(claims text, company_id text, permission text, branch_id uuid)
returns boolean
language plpgsql
as $$
declare
  granted boolean;
begin
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('app.company_id', coalesce(company_id, ''), true);
  execute 'set local role authenticated';
  if current_user <> 'authenticated' then
    raise exception 'La evaluación no se ejecuta como authenticated';
  end if;
  granted := private.has_permission(permission, branch_id);
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('app.company_id', '', true);
  return granted;
end
$$;

create function pg_temp.ana(permission text, branch_id uuid default null) returns boolean language sql
as $$ select pg_temp.perm(pg_temp.claims('00000000-0000-4000-8000-00000000000a'), '10000000-0000-4000-8000-000000000001', permission, branch_id) $$;
create function pg_temp.bruno_es(permission text, branch_id uuid default null) returns boolean language sql
as $$ select pg_temp.perm(pg_temp.claims('00000000-0000-4000-8000-00000000000b'), '10000000-0000-4000-8000-000000000001', permission, branch_id) $$;
create function pg_temp.bruno_cl(permission text, branch_id uuid default null) returns boolean language sql
as $$ select pg_temp.perm(pg_temp.claims('00000000-0000-4000-8000-00000000000b'), '10000000-0000-4000-8000-000000000002', permission, branch_id) $$;
create function pg_temp.elena(permission text, branch_id uuid default null) returns boolean language sql
as $$ select pg_temp.perm(pg_temp.claims('00000000-0000-4000-8000-00000000000e'), '10000000-0000-4000-8000-000000000001', permission, branch_id) $$;

-- Evaluación en contexto.
select is(pg_temp.ana('test.write', '20000000-0000-4000-8000-000000000001'), true, 'Ana edita en Madrid');
select is(pg_temp.ana('test.read', '20000000-0000-4000-8000-000000000001'), true, 'Ana lee en Madrid');
select is(pg_temp.ana('test.read', '20000000-0000-4000-8000-000000000002'), true, 'Ana lee en Barcelona');
select is(pg_temp.ana('test.write', '20000000-0000-4000-8000-000000000002'), false,
  'Ana no edita en Barcelona, ni siquiera con un rol inactivo que lo incluye');
select is(pg_temp.ana('access.manage'), false, 'Un permiso de sociedad asignado solo a una delegación no se concede');
select is(pg_temp.ana('access.manage', '20000000-0000-4000-8000-000000000001'), false, 'Un permiso de sociedad con delegación se deniega');
select is(pg_temp.ana('test.read'), false, 'Un permiso de delegación sin delegación se deniega');
select is(pg_temp.ana('test.write', '20000000-0000-4000-8000-000000000004'), true, 'La delegación inactiva autorizada y cubierta se concede');
select is(pg_temp.ana('test.read', '20000000-0000-4000-8000-000000000005'), false, 'Una delegación no autorizada de la misma sociedad se deniega');
select is(pg_temp.ana('test.read', '20000000-0000-4000-8000-000000000003'), false, 'Una delegación de otra sociedad se deniega');
select is(pg_temp.ana('test.read', '20000000-0000-4000-8000-0000000000ff'), false, 'Una delegación inexistente se deniega');
select is(pg_temp.perm(pg_temp.claims('00000000-0000-4000-8000-00000000000a'), '10000000-0000-4000-8000-000000000002', 'test.read',
  '20000000-0000-4000-8000-000000000003'), false, 'Ana con Atlas CL activa no tiene permisos');
select is(pg_temp.bruno_es('access.manage'), true, 'Bruno administra Atlas ES con su rol sin delegación');
select is(pg_temp.bruno_es('access.manage', '20000000-0000-4000-8000-000000000001'), false,
  'Un permiso de sociedad que se tiene se deniega si se indica una delegación');
select is(pg_temp.bruno_es('test.read', '20000000-0000-4000-8000-000000000001'), true, 'El rol sin delegación cubre Madrid');
select is(pg_temp.bruno_es('test.read', '20000000-0000-4000-8000-000000000002'), true, 'El rol sin delegación cubre Barcelona');
select is(pg_temp.bruno_es('test.read', '20000000-0000-4000-8000-000000000005'), false,
  'El rol sin delegación no cubre una delegación no autorizada a la membresía');
select is(pg_temp.bruno_es('test.write', '20000000-0000-4000-8000-000000000001'), false,
  'Con Atlas ES activa no se aplica la escritura de su rol de Atlas CL');
select is(pg_temp.bruno_es('test.write', '20000000-0000-4000-8000-000000000003'), false,
  'Con Atlas ES activa no se evalúa Santiago, aunque su rol de Atlas CL la cubriría');
select is(pg_temp.bruno_cl('access.manage'), true, 'Bruno administra Atlas CL con Atlas CL activa');
select is(pg_temp.bruno_cl('test.write', '20000000-0000-4000-8000-000000000003'), true, 'Bruno edita en Santiago con Atlas CL activa');
select is(pg_temp.bruno_cl('test.read', '20000000-0000-4000-8000-000000000001'), false, 'Con Atlas CL activa no se evalúa Madrid');
select is(pg_temp.perm(pg_temp.claims('00000000-0000-4000-8000-00000000000b'), null, 'access.manage', null), false, 'Sin sociedad activa se deniega');
select is(pg_temp.perm(pg_temp.claims('00000000-0000-4000-8000-00000000000b'), 'not-a-uuid', 'access.manage', null), false,
  'Una sociedad activa no válida se deniega');
select is(pg_temp.perm('{"sub":', '10000000-0000-4000-8000-000000000001', 'access.manage', null), false, 'Unas reclamaciones no válidas se deniegan');
select is(pg_temp.perm(null, '10000000-0000-4000-8000-000000000001', 'access.manage', null), false, 'Sin reclamaciones se deniega');
select is(pg_temp.bruno_es('test.unknown', '20000000-0000-4000-8000-000000000001'), false, 'Un permiso desconocido se deniega');
select is(pg_temp.bruno_es('ACCESS.MANAGE'), false, 'El código del permiso distingue mayúsculas');
select is(pg_temp.bruno_es(null), false, 'Un permiso nulo devuelve false, no NULL');
select is(pg_temp.perm(pg_temp.claims('00000000-0000-4000-8000-00000000000c'), '10000000-0000-4000-8000-000000000001', 'test.read',
  '20000000-0000-4000-8000-000000000001'), false, 'Una membresía revocada no tiene permisos');
select is(pg_temp.perm(pg_temp.claims('00000000-0000-4000-8000-00000000000d'), '10000000-0000-4000-8000-000000000001', 'test.read',
  '20000000-0000-4000-8000-000000000001'), false, 'Un usuario sin membresía no tiene permisos');

-- Lectura propia, capturada como authenticated antes de los cambios de estado.
create temporary table visible (case_name text, relation text, code text) on commit drop;
grant insert on visible to authenticated;

create function pg_temp.capture(case_name text, claims text, company_id text)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('app.company_id', coalesce(company_id, ''), true);
  execute 'set local role authenticated';
  if current_user <> 'authenticated' then
    raise exception 'La captura % no se ejecuta como authenticated', case_name;
  end if;
  insert into pg_temp.visible select case_name, 'permission', code from public.permissions;
  insert into pg_temp.visible select case_name, 'role', code from public.roles;
  insert into pg_temp.visible select case_name, 'role_permission', role_id::text || '/' || permission_code from public.role_permissions;
  insert into pg_temp.visible select case_name, 'assignment', id::text from public.membership_roles;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('app.company_id', '', true);
end
$$;

select pg_temp.capture('ana-es', pg_temp.claims('00000000-0000-4000-8000-00000000000a'), '10000000-0000-4000-8000-000000000001');
select pg_temp.capture('bruno-cl', pg_temp.claims('00000000-0000-4000-8000-00000000000b'), '10000000-0000-4000-8000-000000000002');
select pg_temp.capture('bruno-none', pg_temp.claims('00000000-0000-4000-8000-00000000000b'), null);
select pg_temp.capture('carla-es', pg_temp.claims('00000000-0000-4000-8000-00000000000c'), '10000000-0000-4000-8000-000000000001');
select pg_temp.capture('diego-es', pg_temp.claims('00000000-0000-4000-8000-00000000000d'), '10000000-0000-4000-8000-000000000001');

select set_eq($$select code from visible where case_name = 'ana-es' and relation = 'role'$$,
  $$values ('EDITOR'), ('READER'), ('BRANCH-ADMIN')$$,
  'Ana solo ve sus roles efectivos: sin el inactivo, sin el de la delegación no autorizada y sin roles ajenos o sin asignar');
select set_eq($$select code from visible where case_name = 'ana-es' and relation = 'role_permission'$$,
  $$values ('40000000-0000-4000-8000-000000000001/test.read'), ('40000000-0000-4000-8000-000000000001/test.write'),
    ('40000000-0000-4000-8000-000000000002/test.read'), ('40000000-0000-4000-8000-000000000005/access.manage')$$,
  'Ana solo ve los permisos de sus roles efectivos');
select set_eq($$select code from visible where case_name = 'ana-es' and relation = 'assignment'$$,
  $$values ('50000000-0000-4000-8000-0000000000a1'), ('50000000-0000-4000-8000-0000000000a2'),
    ('50000000-0000-4000-8000-0000000000a3'), ('50000000-0000-4000-8000-0000000000a5')$$,
  'Ana solo ve sus asignaciones efectivas, sin las de Bruno ni las de Elena');
select ok((select count(*) from visible where case_name = 'ana-es' and relation = 'permission' and code in ('access.manage', 'test.read', 'test.write')) = 3,
  'Con membresía activa se lee el catálogo de permisos');
select set_eq($$select relation, code from visible where case_name = 'bruno-cl' and relation in ('role', 'assignment')$$,
  $$values ('role', 'ADMIN-CL'), ('role', 'EMPTY-CL'), ('assignment', '50000000-0000-4000-8000-0000000000b2')$$,
  'Bruno, que administra Atlas CL, ve todos sus roles y asignaciones y nada de Atlas ES');
select is_empty($$select 1 from visible where case_name = 'bruno-none'$$, 'Sin sociedad activa no se lee nada de autorización');
select is_empty($$select 1 from visible where case_name = 'carla-es'$$, 'Una membresía revocada no lee nada de autorización');
select is_empty($$select 1 from visible where case_name = 'diego-es'$$, 'Sin membresía no se lee nada de autorización');

-- Cambios de configuración, aplicados con el rol propietario, efectivos en la siguiente evaluación.
insert into public.role_permissions (company_id, role_id, permission_code) values
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'test.write');
select is(pg_temp.ana('test.write', '20000000-0000-4000-8000-000000000002'), true, 'Un permiso añadido a un rol asignado se aplica');
delete from public.role_permissions where role_id = '40000000-0000-4000-8000-000000000002' and permission_code = 'test.write';
select is(pg_temp.ana('test.write', '20000000-0000-4000-8000-000000000002'), false, 'Un permiso retirado de un rol deja de aplicarse');
update public.roles set is_active = false where id = '40000000-0000-4000-8000-000000000001';
select is(pg_temp.ana('test.write', '20000000-0000-4000-8000-000000000001'), false, 'Un rol desactivado deja de conceder permisos');
update public.roles set is_active = true where id = '40000000-0000-4000-8000-000000000001';
select is(pg_temp.ana('test.write', '20000000-0000-4000-8000-000000000001'), true, 'Reactivar el rol restaura sus permisos a las asignaciones vigentes');
update public.roles set is_active = false where id = '40000000-0000-4000-8000-000000000003';
select is(pg_temp.bruno_es('access.manage'), false, 'Un rol desactivado deja de conceder permisos de sociedad');
update public.roles set is_active = true where id = '40000000-0000-4000-8000-000000000003';

-- Una asignación sin delegación cubre las delegaciones que se autoricen después.
insert into public.membership_branches (company_id, membership_id, branch_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '20000000-0000-4000-8000-000000000005');
select is(pg_temp.bruno_es('test.read', '20000000-0000-4000-8000-000000000005'), true,
  'Autorizar Valencia a Bruno amplía su rol sin delegación a Valencia');

-- Revocación de una asignación y nueva asignación.
select lives_ok($$update public.membership_roles set revoked_at = now() where id = '50000000-0000-4000-8000-0000000000a1'$$,
  'Revocar una asignación vigente se acepta');
select is(pg_temp.ana('test.write', '20000000-0000-4000-8000-000000000001'), false, 'Una asignación revocada deja de conceder permisos');
select lives_ok($$insert into public.membership_roles (company_id, membership_id, role_id, branch_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001')$$,
  'Una asignación revocada no impide volver a asignar el mismo rol');
select is(pg_temp.ana('test.write', '20000000-0000-4000-8000-000000000001'), true, 'La nueva asignación concede el permiso');

-- Revocación duradera al retirar una delegación autorizada.
delete from public.membership_branches
where membership_id = '30000000-0000-4000-8000-00000000000a' and branch_id = '20000000-0000-4000-8000-000000000002';
select is(pg_temp.ana('test.read', '20000000-0000-4000-8000-000000000002'), false, 'Retirar Barcelona deniega sus permisos');
select ok((select revoked_at is not null from public.membership_roles where id = '50000000-0000-4000-8000-0000000000a2'),
  'Retirar Barcelona revoca la asignación vigente en Barcelona');
select ok((select revoked_at is null from public.membership_roles where id = '50000000-0000-4000-8000-0000000000a3'),
  'Retirar Barcelona no revoca las asignaciones de Madrid');
select ok((select revoked_at is null from public.membership_roles where id = '50000000-0000-4000-8000-0000000000b3'),
  'Retirar Barcelona a Ana no revoca la asignación de Bruno en Barcelona');
insert into public.membership_branches (company_id, membership_id, branch_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-000000000002');
select is(pg_temp.ana('test.read', '20000000-0000-4000-8000-000000000002'), false, 'Volver a autorizar Barcelona no restaura el rol anterior');

-- Revocación duradera al revocar una membresía.
select is(pg_temp.elena('test.read', '20000000-0000-4000-8000-000000000001'), true, 'Elena lee en Madrid antes de la revocación');
update public.memberships set status = 'revoked', revoked_at = now() where id = '30000000-0000-4000-8000-00000000000e';
select is_empty($$select 1 from public.membership_roles where membership_id = '30000000-0000-4000-8000-00000000000e' and revoked_at is null$$,
  'Revocar la membresía revoca todas sus asignaciones vigentes');
update public.memberships set status = 'active', revoked_at = null where id = '30000000-0000-4000-8000-00000000000e';
select is(pg_temp.elena('test.read', '20000000-0000-4000-8000-000000000001'), false, 'Reactivar la membresía no restaura sus roles');
select is(pg_temp.elena('test.write', '20000000-0000-4000-8000-000000000001'), false, 'Reactivar la membresía no restaura su edición en Madrid');

-- Asignaciones como evidencia.
select throws_ok($$update public.membership_roles set revoked_at = null where id = '50000000-0000-4000-8000-0000000000a1'$$,
  '23514', null, 'Una asignación revocada no puede volver a estar vigente');
select throws_ok($$update public.membership_roles set branch_id = '20000000-0000-4000-8000-000000000002', revoked_at = now() where id = '50000000-0000-4000-8000-0000000000a3'$$,
  '23514', null, 'Una asignación no puede cambiar de delegación, ni al revocarla');
select throws_ok($$update public.membership_roles set role_id = '40000000-0000-4000-8000-000000000003', revoked_at = now() where id = '50000000-0000-4000-8000-0000000000a3'$$,
  '23514', null, 'Una asignación no puede cambiar de rol, ni al revocarla');
select throws_ok($$update public.membership_roles set membership_id = '30000000-0000-4000-8000-0000000000b1', revoked_at = now() where id = '50000000-0000-4000-8000-0000000000a3'$$,
  '23514', null, 'Una asignación no puede cambiar de membresía, ni al revocarla');
select lives_ok($$update public.membership_roles set revoked_at = now() + interval '10 years' where id = '50000000-0000-4000-8000-0000000000a3'$$,
  'Revocar con una fecha futura se acepta');
select ok((select revoked_at = now() from public.membership_roles where id = '50000000-0000-4000-8000-0000000000a3'),
  'La base fija la fecha de revocación y descarta la indicada');
select throws_ok($$insert into public.membership_roles (company_id, membership_id, role_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000c', '40000000-0000-4000-8000-000000000002')$$,
  '23514', null, 'Una membresía revocada no recibe asignaciones');
select throws_ok($$insert into public.membership_roles (company_id, membership_id, role_id, branch_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000005')$$,
  '23514', null, 'Una asignación exige que su delegación esté autorizada a la membresía');
select lives_ok($$insert into public.membership_roles (id, company_id, membership_id, role_id, created_at) values
  ('50000000-0000-4000-8000-0000000000b4', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '40000000-0000-4000-8000-000000000002', now() - interval '1 year')$$,
  'Una asignación con fecha de creación indicada se acepta');
select ok((select created_at = now() from public.membership_roles where id = '50000000-0000-4000-8000-0000000000b4'),
  'La base fija la fecha de creación de la asignación');
select throws_ok($$update public.membership_branches set branch_id = '20000000-0000-4000-8000-000000000001'
  where membership_id = '30000000-0000-4000-8000-0000000000b1' and branch_id = '20000000-0000-4000-8000-000000000002'$$,
  '23514', null, 'Una autorización de delegación no se modifica');
select throws_ok($$update public.memberships set user_id = '00000000-0000-4000-8000-00000000000d' where id = '30000000-0000-4000-8000-00000000000a'$$,
  '23514', null, 'Una membresía no cambia de usuario');
select throws_ok($$truncate public.membership_roles cascade$$, '23514', 'membership_roles no admite TRUNCATE', 'El propietario no vacía membership_roles');
select throws_ok($$truncate public.membership_branches cascade$$, '23514', 'membership_branches no admite TRUNCATE',
  'El propietario no vacía membership_branches');
select throws_ok($$truncate public.memberships cascade$$, '23514', 'memberships no admite TRUNCATE', 'El propietario no vacía memberships');
insert into public.memberships (id, company_id, user_id) values
  ('30000000-0000-4000-8000-0000000000d1', '10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000d');
select throws_ok($$update public.memberships set company_id = '10000000-0000-4000-8000-000000000002' where id = '30000000-0000-4000-8000-0000000000d1'$$,
  '23514', 'memberships solo admite cambiar el estado', 'Una membresía no cambia de sociedad');
select throws_ok($$update public.membership_roles set revoked_at = now() + interval '1 day' where id = '50000000-0000-4000-8000-0000000000a1'$$,
  '23514', null, 'La fecha de revocación es inmutable');
select throws_ok($$delete from public.membership_roles where id = '50000000-0000-4000-8000-0000000000a3'$$,
  '23514', null, 'Una asignación no se borra');

-- Integridad.
select throws_ok($$insert into public.membership_roles (company_id, membership_id, role_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '40000000-0000-4000-8000-000000000009')$$,
  '23503', null, 'Una membresía de Atlas ES no recibe un rol de Atlas CL');
select throws_ok($$insert into public.membership_roles (company_id, membership_id, role_id, branch_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003')$$,
  '23503', null, 'Una asignación de Atlas ES no usa una delegación de Atlas CL');
select throws_ok($$insert into public.membership_roles (company_id, membership_id, role_id) values
  ('10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-0000000000b1', '40000000-0000-4000-8000-000000000009')$$,
  '23503', null, 'La sociedad de la asignación debe coincidir con la de la membresía');
select throws_ok($$insert into public.membership_roles (company_id, membership_id, role_id) values
  (null, '30000000-0000-4000-8000-0000000000b1', '40000000-0000-4000-8000-000000000002')$$,
  '23502', null, 'Una asignación sin sociedad no elude las claves compuestas');
select set_eq($$select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.membership_roles'::regclass and contype = 'f'$$,
  $$values ('FOREIGN KEY (company_id, membership_id) REFERENCES memberships(company_id, id)'),
    ('FOREIGN KEY (company_id, role_id) REFERENCES roles(company_id, id)'),
    ('FOREIGN KEY (company_id, branch_id) REFERENCES branches(company_id, id)')$$,
  'membership_roles conserva la sociedad en sus tres claves foráneas');
select ok(exists (select 1 from pg_constraint where conrelid = 'public.membership_roles'::regclass and contype = 'c'
  and pg_get_constraintdef(oid) = 'CHECK (((revoked_at IS NULL) OR (revoked_at >= created_at)))'),
  'membership_roles conserva la comprobación de fechas como segunda barrera');
-- Las comprobaciones con privilegios de propietario se ejecutan después de RLS para no revelar datos ajenos.
select set_eq($$select t.tgname::text || ':' || case when t.tgtype & 2 = 2 then 'before' else 'after' end || ':' || p.prosecdef::text
  from pg_trigger t join pg_proc p on p.oid = t.tgfoid
  where t.tgrelid = 'public.membership_roles'::regclass and not t.tgisinternal and t.tgtype & 4 = 4$$,
  $$values ('membership_roles_before_insert:before:false'), ('membership_roles_after_insert:after:true')$$,
  'El alta solo usa privilegios de propietario en un trigger AFTER');
select ok((select bool_and(attnotnull) from pg_attribute where attrelid = 'public.membership_roles'::regclass
  and attname in ('company_id', 'membership_id', 'role_id', 'created_at')), 'membership_roles exige sociedad, membresía, rol y fecha');
select throws_ok($$insert into public.role_permissions (company_id, role_id, permission_code) values
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-00000000000a', 'test.read')$$,
  '23503', null, 'Un rol de Atlas CL no recibe permisos con la sociedad de Atlas ES');
select throws_ok($$insert into public.role_permissions (company_id, role_id, permission_code) values
  (null, '40000000-0000-4000-8000-000000000002', 'test.write')$$,
  '23502', null, 'Un permiso de rol sin sociedad no elude las claves compuestas');
select throws_ok($$insert into public.role_permissions (company_id, role_id, permission_code) values
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'test.missing')$$,
  '23503', null, 'Un rol no recibe un permiso que no está en el catálogo');
select throws_ok($$insert into public.membership_roles (company_id, membership_id, role_id, branch_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-00000000000a', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000004')$$,
  '23505', null, 'No se duplica una asignación vigente con delegación');
select throws_ok($$insert into public.membership_roles (company_id, membership_id, role_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '40000000-0000-4000-8000-000000000003')$$,
  '23505', null, 'No se duplica una asignación vigente sin delegación');
select throws_ok($$insert into public.membership_roles (company_id, membership_id, role_id, created_at, revoked_at) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '40000000-0000-4000-8000-000000000005', now(), now() + interval '1 day')$$,
  '23514', 'membership_roles: una asignación nace vigente', 'Una asignación nace vigente, aunque la revocación indicada sea posterior');
select throws_ok($$insert into public.roles (company_id, code, name) values ('10000000-0000-4000-8000-000000000001', 'EDITOR', 'Otro')$$,
  '23505', null, 'El código de rol es único en la sociedad');
select lives_ok($$insert into public.roles (company_id, code, name) values ('10000000-0000-4000-8000-000000000002', 'EDITOR', 'Edición Chile')$$,
  'El mismo código de rol puede existir en otra sociedad');
select throws_ok($$insert into public.roles (company_id, code, name) values ('10000000-0000-4000-8000-000000000001', 'editor', 'Minúsculas')$$,
  '23514', null, 'El código de rol tiene formato controlado');
select throws_ok($$insert into public.permissions (code, scope, description) values ('Test.Bad', 'branch', 'Formato')$$,
  '23514', null, 'El código de permiso tiene formato controlado');
select throws_ok($$insert into public.permissions (code, scope, description) values ('test.scope', 'global', 'Ámbito')$$,
  '23514', null, 'El ámbito del permiso es sociedad o delegación');
insert into public.memberships (id, company_id, user_id) values
  ('30000000-0000-4000-8000-0000000000d2', '10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-00000000000d');
insert into public.membership_roles (company_id, membership_id, role_id) values
  ('10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-0000000000d2', '40000000-0000-4000-8000-00000000000a');
select throws_ok($$delete from public.roles where id = '40000000-0000-4000-8000-00000000000a'$$,
  '23503', null, 'Borrar un rol con asignaciones y sin permisos falla');
select throws_ok($$delete from public.roles where id = '40000000-0000-4000-8000-000000000006'$$,
  '23503', null, 'Borrar un rol con permisos falla');
select throws_ok($$delete from public.memberships where id = '30000000-0000-4000-8000-0000000000d2'$$,
  '23503', null, 'Borrar una membresía con asignaciones y sin delegaciones falla');

-- Rol anónimo.
set local role anon;
select throws_ok('select 1 from public.permissions', '42501', null, 'anon no puede leer permissions');
select throws_ok('select 1 from public.roles', '42501', null, 'anon no puede leer roles');
select throws_ok('select 1 from public.role_permissions', '42501', null, 'anon no puede leer role_permissions');
select throws_ok('select 1 from public.membership_roles', '42501', null, 'anon no puede leer membership_roles');
select throws_ok($$select private.has_permission('access.manage')$$, '42501', null, 'anon no puede evaluar permisos');
select throws_ok('select private.own_role_ids()', '42501', null, 'anon no puede usar own_role_ids');
select throws_ok('select private.own_assignment_ids()', '42501', null, 'anon no puede usar own_assignment_ids');
reset role;

-- Escritura directa como Bruno, que administra Atlas ES: la base no admite autoescalada.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true) is not null as ctx \gset
select set_config('app.company_id', '10000000-0000-4000-8000-000000000001', true) is not null as ctx \gset
set local role authenticated;
select throws_ok($$insert into public.membership_roles (company_id, membership_id, role_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-0000000000b1', '40000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'authenticated no puede asignarse roles');
select throws_ok($$insert into public.role_permissions (company_id, role_id, permission_code) values
  ('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000003', 'test.write')$$,
  '42501', null, 'authenticated no puede ampliar los permisos de su rol');
select throws_ok($$insert into public.permissions (code, scope, description) values ('test.extra', 'company', 'Extra')$$,
  '42501', null, 'authenticated no puede crear permisos');
select throws_ok($$insert into public.roles (company_id, code, name) values ('10000000-0000-4000-8000-000000000001', 'NEW', 'Nuevo')$$,
  '42501', null, 'authenticated no puede crear roles');
select throws_ok($$update public.roles set is_active = true$$, '42501', null, 'authenticated no puede activar roles');
select throws_ok($$update public.membership_roles set revoked_at = null$$, '42501', null, 'authenticated no puede restaurar asignaciones');
select throws_ok($$delete from public.membership_roles$$, '42501', null, 'authenticated no puede borrar asignaciones');
select throws_ok($$delete from public.role_permissions$$, '42501', null, 'authenticated no puede retirar permisos de roles');
select throws_ok($$truncate public.permissions$$, '42501', null, 'authenticated no puede vaciar permissions');
select throws_ok($$truncate public.roles$$, '42501', null, 'authenticated no puede vaciar roles');
select throws_ok($$truncate public.role_permissions$$, '42501', null, 'authenticated no puede vaciar role_permissions');
select throws_ok($$truncate public.membership_roles$$, '42501', null, 'authenticated no puede vaciar membership_roles');
select throws_ok($$select 1 from public.membership_roles for update$$, '42501', null, 'authenticated no puede bloquear asignaciones');
reset role;
select set_config('request.jwt.claims', '', true) is not null as ctx \gset
select set_config('app.company_id', '', true) is not null as ctx \gset

select results_eq($$select count(*)::int from public.membership_roles where membership_id = '30000000-0000-4000-8000-0000000000b1'$$, array[3],
  'Las asignaciones de Bruno siguen intactas tras los intentos de escritura');

-- Catálogo de las funciones con privilegios de propietario.
select is_empty($$select p.oid::regprocedure from pg_proc p
  where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prosecdef
    and not coalesce(p.proconfig, '{}') @> array['search_path=pg_catalog, pg_temp']$$,
  'Toda función SECURITY DEFINER fija un search_path con pg_temp al final');
select is_empty($$select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef$$,
  'Ninguna función SECURITY DEFINER en public');
select ok((select provolatile = 's' and not proisstrict and prorettype = 'boolean'::regtype
  from pg_proc where oid = 'private.has_permission(text, uuid)'::regprocedure),
  'has_permission es STABLE, no STRICT y devuelve boolean');

select * from finish(true);
rollback;
