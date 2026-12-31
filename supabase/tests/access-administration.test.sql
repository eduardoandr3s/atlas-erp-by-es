-- Administración de accesos: operaciones, autoescalada, auditoría y lectura administrativa. Datos ficticios.
-- Todo se revierte al terminar. La concurrencia se prueba en tests/access-scenarios.mjs, con dos conexiones.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(217);

-- Identificadores legibles y estables: pg_temp.id('m.ana') es la membresía de Ana.
create function pg_temp.id(name text) returns uuid language sql immutable as $$ select md5(name)::uuid $$;

insert into auth.users (id, email, email_confirmed_at, is_sso_user, banned_until, deleted_at)
select pg_temp.id('u.' || u.name), u.email, u.confirmed, u.sso, u.banned, u.deleted
from (values
  ('ana', 'ana@example.test', now(), false, null::timestamptz, null::timestamptz),
  ('bruno', 'bruno@example.test', now(), false, null, null),
  ('carla', 'carla@example.test', now(), false, null, null),
  ('diego', 'Diego@example.test', now(), false, null, null),
  ('elena', 'elena@example.test', now(), false, now() - interval '1 day', null),
  ('fran', 'fran@example.test', now(), false, null, null),
  ('gema', 'gema@example.test', now(), false, null, null),
  ('hugo', 'hugo@example.test', now(), false, null, null),
  ('dupe1', 'dupe@example.test', now(), false, null, null),
  ('dupe2', 'Dupe@example.test', now(), false, null, null),
  ('sso', 'sso@example.test', now(), true, null, null),
  ('unconfirmed', 'unconfirmed@example.test', null, false, null, null),
  ('banned', 'banned@example.test', now(), false, now() + interval '1 day', null),
  ('deleted', 'deleted@example.test', now(), false, null, now())
) as u (name, email, confirmed, sso, banned, deleted);

insert into public.companies (id, code, name, country_code, currency_code, time_zone) values
  (pg_temp.id('c.es'), 'TEST-ES', 'Atlas ES Pruebas', 'ES', 'EUR', 'Europe/Madrid'),
  (pg_temp.id('c.cl'), 'TEST-CL', 'Atlas CL Pruebas', 'CL', 'CLP', 'America/Santiago');

insert into public.branches (id, company_id, code, name, is_active)
select pg_temp.id('b.' || b.name), pg_temp.id('c.' || b.company), upper(b.name), b.name, b.active
from (values ('mad', 'es', true), ('bcn', 'es', true), ('val', 'es', true), ('zaz', 'es', false), ('scl', 'cl', true))
  as b (name, company, active);

-- Bruno administra Atlas ES y solo es miembro de Atlas CL. Hugo tiene access.manage solo en una delegación.
insert into public.memberships (id, company_id, user_id, status, revoked_at)
select pg_temp.id('m.' || m.name), pg_temp.id('c.' || m.company), pg_temp.id('u.' || m.member),
  case when m.active then 'active' else 'revoked' end, case when not m.active then now() end
from (values
  ('ana', 'es', 'ana', true), ('bruno', 'es', 'bruno', true), ('carla', 'es', 'carla', false),
  ('elena', 'es', 'elena', true), ('fran', 'es', 'fran', true), ('hugo', 'es', 'hugo', true),
  ('bruno-cl', 'cl', 'bruno', true), ('gema', 'cl', 'gema', true)
) as m (name, company, member, active);

insert into public.membership_branches (company_id, membership_id, branch_id)
select pg_temp.id('c.' || a.company), pg_temp.id('m.' || a.member), pg_temp.id('b.' || a.branch)
from (values
  ('es', 'ana', 'mad'), ('es', 'bruno', 'mad'), ('es', 'bruno', 'bcn'), ('es', 'carla', 'mad'), ('es', 'carla', 'bcn'),
  ('es', 'elena', 'mad'), ('es', 'elena', 'bcn'), ('es', 'fran', 'mad'), ('es', 'fran', 'zaz'), ('es', 'hugo', 'mad'),
  ('cl', 'bruno-cl', 'scl'), ('cl', 'gema', 'scl')
) as a (company, member, branch);

-- Permisos de prueba, solo dentro de esta transacción.
insert into public.permissions (code, scope, description) values
  ('test.read', 'branch', 'Lectura de prueba'),
  ('test.write', 'branch', 'Escritura de prueba'),
  ('test.close', 'company', 'Cierre de prueba');

insert into public.roles (id, company_id, code, name, is_active)
select pg_temp.id('r.' || r.name), pg_temp.id('c.' || r.company), upper(r.name), r.name, r.active
from (values ('admin', 'es', true), ('empty', 'es', true), ('reader', 'es', true), ('writer', 'es', true), ('closer', 'es', true),
  ('old', 'es', false), ('admin-cl', 'cl', true), ('empty-cl', 'cl', true)) as r (name, company, active);

insert into public.role_permissions (company_id, role_id, permission_code)
select pg_temp.id('c.' || p.company), pg_temp.id('r.' || p.role), p.code
from (values ('es', 'admin', 'access.manage'), ('es', 'reader', 'test.read'), ('es', 'writer', 'test.write'),
  ('es', 'closer', 'test.close'), ('es', 'old', 'test.write'), ('cl', 'admin-cl', 'access.manage')) as p (company, role, code);

-- Bruno: administración, lectura en todas sus delegaciones y escritura solo en Madrid.
-- Fran: un rol inactivo con escritura, sin delegación. Gema administra Atlas CL.
insert into public.membership_roles (id, company_id, membership_id, role_id, branch_id)
select pg_temp.id('a.' || a.name), pg_temp.id('c.' || a.company), pg_temp.id('m.' || a.member), pg_temp.id('r.' || a.role),
  pg_temp.id('b.' || a.branch)
from (values
  ('bruno-admin', 'es', 'bruno', 'admin', null), ('bruno-reader', 'es', 'bruno', 'reader', null),
  ('bruno-writer', 'es', 'bruno', 'writer', 'mad'), ('fran-old', 'es', 'fran', 'old', null),
  ('hugo-admin', 'es', 'hugo', 'admin', 'mad'), ('gema-admin', 'cl', 'gema', 'admin-cl', null)
) as a (name, company, member, role, branch);

create function pg_temp.enter(actor text, company text, correlation text default '') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    case when actor is null then '' else json_build_object('sub', pg_temp.id('u.' || actor), 'role', 'authenticated')::text end, true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('app.company_id', case when company is null then '' else pg_temp.id('c.' || company)::text end, true);
  perform set_config('app.correlation_id', correlation, true);
end
$$;

-- Ejecuta una operación como authenticated y devuelve su resultado o «SQLSTATE mensaje». Un argumento con la forma
-- m.ana, b.mad, r.admin o a.x es un identificador; cualquier otro se envía tal cual.
create function pg_temp.act(actor text, company text, operation text, variadic args text[]) returns text language plpgsql as $$
declare
  call text;
  outcome text;
begin
  select format('select private.admin_%I(%s)', operation,
    string_agg(case when a ~ '^[mbra]\.' then quote_literal(pg_temp.id(a)) else quote_nullable(a) end, ', ' order by n))
  into call from unnest(args) with ordinality as t (a, n);
  perform pg_temp.enter(actor, company, '7a7a7a7a-0000-4000-8000-000000000001');
  begin
    execute 'set local role authenticated';
    execute call into outcome;
    execute 'reset role';
  exception when others then
    outcome := sqlstate || ' ' || sqlerrm;
  end;
  execute 'reset role';
  perform pg_temp.enter(null, null);
  return outcome;
end
$$;

-- Primera columna de una consulta como authenticated, ordenada y separada por comas.
create function pg_temp.seen(actor text, company text, query text) returns text language plpgsql as $$
declare
  result text;
begin
  perform pg_temp.enter(actor, company);
  execute 'set local role authenticated';
  execute format('select coalesce(string_agg(x::text, '','' order by x::text), '''') from (%s) as q (x)', query) into result;
  execute 'reset role';
  perform pg_temp.enter(null, null);
  return result;
end
$$;

create function pg_temp.events() returns bigint language sql as $$ select count(*) from public.access_events $$;

-- Eventos aún no vistos, con nombres legibles.
create temporary table seen_events (id uuid primary key) on commit drop;
create function pg_temp.new_event() returns text language plpgsql as $$
declare
  result text;
begin
  select string_agg(concat_ws(' ', e.action,
    'actor=' || (select n from unnest(array['bruno', 'fran']) n where pg_temp.id('m.' || n) = e.actor_membership_id),
    'member=' || (select split_part(lower(u.email), '@', 1) from public.memberships m join auth.users u on u.id = m.user_id where m.id = e.membership_id),
    'branch=' || (select lower(b.code) from public.branches b where b.id = e.branch_id),
    'role=' || (select lower(r.code) from public.roles r where r.id = e.role_id),
    'revoked=' || e.revoked_assignments,
    case when e.company_id = pg_temp.id('c.es') and e.occurred_at between now() and clock_timestamp()
      and e.correlation_id = '7a7a7a7a-0000-4000-8000-000000000001' then 'ok' else 'MAL' end), '; ')
  into result
  from public.access_events e where e.id not in (select id from pg_temp.seen_events);
  insert into pg_temp.seen_events select id from public.access_events on conflict do nothing;
  return coalesce(result, 'ninguno');
end
$$;

create function pg_temp.active_assignment(member text, role text, branch text default null) returns text language sql as $$
  select mr.id::text from public.membership_roles mr
  where mr.membership_id = pg_temp.id('m.' || member) and mr.role_id = pg_temp.id('r.' || role)
    and mr.branch_id is not distinct from pg_temp.id('b.' || branch) and mr.revoked_at is null
$$;

-- Huella de las tablas de acceso, para comprobar que los rechazos no dejan efectos.
create function pg_temp.fingerprint() returns text language sql as $$
  select md5(concat(
    (select string_agg(m::text, '|' order by m.id) from public.memberships m),
    (select string_agg(b::text, '|' order by b.membership_id, b.branch_id) from public.membership_branches b),
    (select string_agg(r::text, '|' order by r.id) from public.membership_roles r),
    (select string_agg(e::text, '|' order by e.id) from public.access_events e)))
$$;

------------------------------------------------------------------------------------------------------------------
-- Lectura administrativa.
------------------------------------------------------------------------------------------------------------------
select is(pg_temp.seen('bruno', 'es', 'select code from public.branches where company_id is not null'), 'BCN,MAD,VAL,ZAZ',
  'Bruno ve todas las delegaciones de Atlas ES');
select is(pg_temp.seen('bruno', 'es', 'select count(*) from public.memberships'), '6', 'Bruno ve todas las membresías de Atlas ES');
select is(pg_temp.seen('bruno', 'es', $$select status from public.memberships where status = 'revoked'$$), 'revoked', 'Bruno ve la membresía revocada');
select is(pg_temp.seen('bruno', 'es', 'select count(*) from public.membership_branches'), '10', 'Bruno ve todas las delegaciones autorizadas de Atlas ES');
select is(pg_temp.seen('bruno', 'es', 'select code from public.roles'), 'ADMIN,CLOSER,EMPTY,OLD,READER,WRITER',
  'Bruno ve todos los roles de Atlas ES, también inactivos o sin asignar');
select is(pg_temp.seen('bruno', 'es', 'select count(*) from public.role_permissions'), '5', 'Bruno ve los permisos de todos los roles de Atlas ES');
select is(pg_temp.seen('bruno', 'es', 'select count(*) from public.membership_roles'), '5', 'Bruno ve todas las asignaciones de Atlas ES');
select is(pg_temp.seen('bruno', 'es', 'select code from public.companies'), 'TEST-ES', 'Bruno solo ve la sociedad activa');
select is(pg_temp.seen('bruno', 'es', 'select email from private.list_member_emails()'),
  'ana@example.test,bruno@example.test,carla@example.test,elena@example.test,fran@example.test,hugo@example.test',
  'Bruno obtiene los correos de Atlas ES y ninguno de Atlas CL');
select is(pg_temp.seen('bruno', 'cl', 'select code from public.branches union all select code from public.roles'), 'SCL',
  'Con Atlas CL activa Bruno solo ve lo propio');
select is(pg_temp.seen('bruno', 'cl', 'select id from public.memberships'), pg_temp.id('m.bruno-cl')::text, 'Con Atlas CL activa Bruno solo ve su membresía');
select is(pg_temp.seen('bruno', 'cl', 'select 1 from public.membership_roles union all select 1 from public.role_permissions'), '',
  'Con Atlas CL activa Bruno no ve asignaciones ajenas');
select is(pg_temp.seen('bruno', 'cl', 'select membership_id from public.membership_branches'), pg_temp.id('m.bruno-cl')::text,
  'Con Atlas CL activa Bruno solo ve sus delegaciones autorizadas');
select is(pg_temp.seen('bruno', 'cl', 'select email from private.list_member_emails()'), '', 'Con Atlas CL activa Bruno no obtiene correos');
select is(pg_temp.seen('ana', 'es', 'select email from private.list_member_emails()'), '', 'Ana no obtiene correos');
select is(pg_temp.seen('ana', 'es', 'select id from public.memberships'), pg_temp.id('m.ana')::text, 'Ana solo ve su membresía');
select is(pg_temp.seen('hugo', 'es', 'select id from public.memberships'), pg_temp.id('m.hugo')::text,
  'access.manage asignado solo a una delegación no da lectura administrativa');
select is(pg_temp.seen('bruno', null, 'select email from private.list_member_emails()'), '', 'Sin sociedad activa no hay correos');

------------------------------------------------------------------------------------------------------------------
-- Rechazos por autorización, comunes a las siete operaciones. Ninguno deja efectos.
------------------------------------------------------------------------------------------------------------------
create temporary table operations (operation text, args text[], own_args text[], foreign_args text[]) on commit drop;
insert into operations values
  ('add_membership', array['diego@example.test'], array['bruno@example.test'], null),
  ('revoke_membership', array['m.ana'], array['m.bruno'], array['m.gema']),
  ('reactivate_membership', array['m.carla'], array['m.bruno'], array['m.gema']),
  ('authorize_branch', array['m.ana', 'b.bcn'], array['m.bruno', 'b.val'], array['m.gema', 'b.scl']),
  ('remove_branch', array['m.ana', 'b.mad'], array['m.bruno', 'b.mad'], array['m.gema', 'b.scl']),
  ('assign_role', array['m.ana', 'r.empty', null], array['m.bruno', 'r.empty', null], array['m.gema', 'r.empty-cl', null]),
  ('revoke_assignment', array['a.fran-old'], array['a.bruno-reader'], array['a.gema-admin']);
create temporary table before_rejections as select pg_temp.fingerprint() as value;

select is(pg_temp.act('ana', 'es', operation, variadic args), '42501 atlas.access:not_admin', operation || ': Ana, sin access.manage, se rechaza') from operations;
select is(pg_temp.act('hugo', 'es', operation, variadic args), '42501 atlas.access:not_admin',
  operation || ': access.manage solo en una delegación no administra') from operations;
select is(pg_temp.act('bruno', 'cl', operation, variadic coalesce(foreign_args, args)), '42501 atlas.access:not_admin',
  operation || ': el permiso en Atlas ES no vale con Atlas CL activa') from operations;
select is(pg_temp.act('bruno', null, operation, variadic args), '42501 atlas.access:no_context', operation || ': sin sociedad activa se rechaza') from operations;
select is(pg_temp.act(null, 'es', operation, variadic args), '42501 atlas.access:no_context', operation || ': sin identidad se rechaza') from operations;
select is(pg_temp.act('carla', 'es', operation, variadic args), '42501 atlas.access:no_context', operation || ': una membresía revocada se rechaza') from operations;
select is(pg_temp.act('bruno', 'es', operation, variadic own_args), '42501 atlas.access:self', operation || ': nadie se administra a sí mismo') from operations;
select is(pg_temp.act('bruno', 'es', operation, variadic foreign_args), '42501 atlas.access:not_found',
  operation || ': un destino de otra sociedad se rechaza') from operations where foreign_args is not null;
select is(pg_temp.act('bruno', 'es', operation, variadic array_replace(args, args[1], 'm.nadie')), '42501 atlas.access:not_found',
  operation || ': un destino inexistente recibe la misma respuesta') from operations where foreign_args is not null;
select is(pg_temp.act('bruno', 'es', operation, variadic args), '42501 atlas.access:not_found', 'Destino mixto de otra sociedad: ' || operation || ' ' || args::text)
from (values
  ('authorize_branch', array['m.ana', 'b.scl']), ('authorize_branch', array['m.gema', 'b.mad']),
  ('remove_branch', array['m.ana', 'b.scl']), ('remove_branch', array['m.gema', 'b.mad']),
  ('assign_role', array['m.ana', 'r.empty-cl', null]), ('assign_role', array['m.gema', 'r.empty', null]),
  ('assign_role', array['m.ana', 'r.empty', 'b.scl']), ('assign_role', array[null, 'r.empty', null]),
  ('authorize_branch', array['m.ana', null]), ('revoke_membership', array[null::text])) as mixed (operation, args);

-- El rol desactivado del actor deja de administrar.
update public.roles set is_active = false where id = pg_temp.id('r.admin');
select is(pg_temp.act('bruno', 'es', 'revoke_membership', 'm.ana'), '42501 atlas.access:not_admin', 'Con su rol desactivado Bruno no administra');
update public.roles set is_active = true where id = pg_temp.id('r.admin');

------------------------------------------------------------------------------------------------------------------
-- Rechazos por estado y por autoescalada.
------------------------------------------------------------------------------------------------------------------
select is(pg_temp.act('bruno', 'es', 'add_membership', email), '23514 atlas.access:no_account', 'Alta rechazada: ' || label)
from (values ('nadie@example.test', 'correo sin cuenta'), ('dupe@example.test', 'dos cuentas que difieren en mayúsculas'),
  ('sso@example.test', 'inicio de sesión único'), ('unconfirmed@example.test', 'correo sin confirmar'), ('banned@example.test', 'usuario bloqueado'),
  ('deleted@example.test', 'usuario eliminado'), ('', 'correo vacío'), ('   ', 'solo espacios'), (null, 'correo nulo'),
  (repeat('a', 250) || '@example.test', 'correo demasiado largo')) as e (email, label);
select is(pg_temp.act('bruno', 'es', 'add_membership', 'carla@example.test'), '23514 atlas.access:membership_revoked', 'Una membresía revocada no se da de alta');
select is(pg_temp.act('bruno', 'es', 'authorize_branch', 'm.ana', 'b.zaz'), '23514 atlas.access:inactive_target', 'No se autoriza una delegación inactiva');
select is(pg_temp.act('bruno', 'es', 'authorize_branch', 'm.carla', 'b.val'), '23514 atlas.access:inactive_target', 'No se autoriza a una membresía revocada');
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.carla', 'r.empty', null), '23514 atlas.access:inactive_target', 'No se asigna a una membresía revocada');
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.ana', 'r.old', null), '23514 atlas.access:inactive_target', 'No se asigna un rol inactivo');
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.ana', 'r.empty', 'b.bcn'), '23514 atlas.access:branch_not_authorized',
  'No se asigna en una delegación no autorizada a la membresía');
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.ana', 'r.closer', null), '42501 atlas.access:escalation',
  'No se asigna un permiso de sociedad que no se tiene');
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.elena', 'r.writer', 'b.bcn'), '42501 atlas.access:escalation',
  'No se asigna en Barcelona un permiso que solo se tiene en Madrid');
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.elena', 'r.writer', null), '42501 atlas.access:escalation',
  'No se asigna para toda la sociedad un permiso que solo se tiene en Madrid');
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.fran', 'r.reader', null), '42501 atlas.access:escalation',
  'La regla cuenta las delegaciones autorizadas inactivas');
select is(pg_temp.act('bruno', 'es', 'authorize_branch', 'm.fran', 'b.bcn'), '42501 atlas.access:escalation',
  'Autorizar una delegación cuenta los permisos de roles inactivos asignados sin delegación');
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.bruno', 'r.admin', null), '42501 atlas.access:self', 'Autoasignarse un rol vigente da self, no unchanged');
select is(pg_temp.fingerprint(), (select value from before_rejections), 'Ningún rechazo modifica datos ni registra eventos');

------------------------------------------------------------------------------------------------------------------
-- Operaciones aplicadas, idempotencia y eventos.
------------------------------------------------------------------------------------------------------------------
select is(pg_temp.act('bruno', 'es', 'add_membership', '  DIEGO@Example.test '), 'applied', 'Alta de Diego con mayúsculas y espacios');
select is(pg_temp.new_event(), 'membership.created actor=bruno member=diego ok', 'El alta registra su evento');
select results_eq($$select status, (select count(*)::int from public.membership_branches b where b.membership_id = m.id),
  (select count(*)::int from public.membership_roles r where r.membership_id = m.id)
  from public.memberships m where m.user_id = pg_temp.id('u.diego') and m.company_id = pg_temp.id('c.es')$$,
  $$values ('active', 0, 0)$$, 'Diego queda activo, sin delegaciones ni roles');
select is(pg_temp.act('bruno', 'es', 'add_membership', 'diego@example.test'), 'unchanged', 'Repetir el alta no cambia nada');
select is(pg_temp.act('bruno', 'es', 'add_membership', 'elena@example.test'), 'unchanged', 'Un bloqueo de Auth ya vencido no impide reconocer la cuenta');

select is(pg_temp.act('bruno', 'es', 'authorize_branch', 'm.ana', 'b.bcn'), 'applied', 'Se autoriza Barcelona a Ana');
select is(pg_temp.new_event(), 'branch.authorized actor=bruno member=ana branch=bcn ok', 'La autorización registra su evento');
select is(pg_temp.act('bruno', 'es', 'authorize_branch', 'm.ana', 'b.bcn'), 'unchanged', 'Repetir la autorización no cambia nada');
select is(pg_temp.seen('ana', 'es', 'select code from public.branches'), 'BCN,MAD', 'Ana ve Barcelona');
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.ana', 'r.reader', 'b.bcn'), 'applied', 'Se asigna lectura a Ana en Barcelona');
select is(pg_temp.new_event(), 'role.assigned actor=bruno member=ana branch=bcn role=reader ok', 'La asignación registra su evento');
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.ana', 'r.reader', 'b.bcn'), 'unchanged', 'Repetir la asignación no cambia nada');
select is(pg_temp.seen('ana', 'es', format('select private.has_permission(%L, %L)', 'test.read', pg_temp.id('b.bcn'))), 'true', 'Ana lee en Barcelona');
select is(pg_temp.seen('ana', 'es', format('select private.has_permission(%L, %L)', 'test.read', pg_temp.id('b.mad'))), 'false', 'Ana no lee en Madrid');
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.elena', 'r.writer', 'b.mad'), 'applied', 'Se asigna escritura solo en Madrid, donde se tiene');
select is(pg_temp.new_event(), 'role.assigned actor=bruno member=elena branch=mad role=writer ok', 'Evento de la asignación en Madrid');
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.ana', 'r.reader', null), 'applied', 'El mismo rol para toda la sociedad es otra asignación');
select is(pg_temp.new_event(), 'role.assigned actor=bruno member=ana role=reader ok', 'El evento sin delegación la deja nula');
select is(pg_temp.act('bruno', 'es', 'authorize_branch', 'm.ana', 'b.val'), '42501 atlas.access:escalation',
  'No se amplía una asignación sin delegación a una delegación donde el actor no tiene el permiso');

-- Asignaciones ya revocadas, que los recuentos y la regla contra la autoescalada no deben contar (QA-05).
insert into public.membership_roles (id, company_id, membership_id, role_id, branch_id) values
  (pg_temp.id('a.ana-past'), pg_temp.id('c.es'), pg_temp.id('m.ana'), pg_temp.id('r.empty'), pg_temp.id('b.bcn')),
  (pg_temp.id('a.elena-past'), pg_temp.id('c.es'), pg_temp.id('m.elena'), pg_temp.id('r.empty'), pg_temp.id('b.mad'));
update public.membership_roles set revoked_at = now() where id in (pg_temp.id('a.ana-past'), pg_temp.id('a.elena-past'));
select is(pg_temp.act('bruno', 'es', 'remove_branch', 'm.ana', 'b.bcn'), 'applied', 'Se retira Barcelona a Ana');
select is(pg_temp.new_event(), 'branch.removed actor=bruno member=ana branch=bcn revoked=1 ok', 'La retirada cuenta la asignación revocada en cascada');
select ok(pg_temp.active_assignment('ana', 'reader', 'bcn') is null and pg_temp.active_assignment('ana', 'reader') is not null,
  'La retirada revoca solo la asignación de Barcelona');
select is(pg_temp.act('bruno', 'es', 'remove_branch', 'm.ana', 'b.bcn'), 'unchanged', 'Repetir la retirada no cambia nada');
select is(pg_temp.act('bruno', 'es', 'remove_branch', 'm.fran', 'b.zaz'), 'applied', 'Se retira una delegación inactiva');
select is(pg_temp.new_event(), 'branch.removed actor=bruno member=fran branch=zaz revoked=0 ok', 'Evento de la delegación inactiva');
select is(pg_temp.act('bruno', 'es', 'revoke_assignment', 'a.fran-old'), 'applied', 'Se revoca una asignación de un rol inactivo');
select is(pg_temp.new_event(), 'role.revoked actor=bruno member=fran role=old ok', 'Evento de la asignación revocada');
select is(pg_temp.act('bruno', 'es', 'revoke_assignment', 'a.fran-old'), 'unchanged', 'Repetir la revocación no cambia nada');
select is(pg_temp.act('bruno', 'es', 'authorize_branch', 'm.fran', 'b.bcn'), 'applied', 'Una asignación ya revocada no impide autorizar una delegación');
select is(pg_temp.new_event(), 'branch.authorized actor=bruno member=fran branch=bcn ok', 'Evento de la autorización a Fran');

create temporary table elena_assignment as select pg_temp.active_assignment('elena', 'writer', 'mad') as id;
select is(pg_temp.act('bruno', 'es', 'revoke_membership', 'm.elena'), 'applied', 'Se revoca la membresía de Elena');
select is(pg_temp.new_event(), 'membership.revoked actor=bruno member=elena revoked=1 ok', 'La revocación cuenta las asignaciones en cascada en un solo evento');
select is(pg_temp.act('bruno', 'es', 'revoke_membership', 'm.elena'), 'unchanged', 'Repetir la revocación de la membresía no cambia nada');
select is(pg_temp.act('bruno', 'es', 'revoke_assignment', (select id from elena_assignment)), 'unchanged',
  'La asignación de una membresía revocada ya está revocada');
select is(pg_temp.seen('elena', 'es', 'select code from public.companies'), '', 'Elena deja de acceder');
select is(pg_temp.act('bruno', 'es', 'reactivate_membership', 'm.elena'), 'applied', 'Se reactiva a Elena');
select is(pg_temp.new_event(), 'membership.reactivated actor=bruno member=elena ok', 'La reactivación registra su evento');
select is(pg_temp.act('bruno', 'es', 'reactivate_membership', 'm.elena'), 'unchanged', 'Repetir la reactivación no cambia nada');
select is(pg_temp.seen('elena', 'es', 'select code from public.branches union all select code from public.roles'), 'BCN,MAD',
  'Elena conserva sus delegaciones y no recupera el rol');

select is(pg_temp.act('bruno', 'es', 'remove_branch', 'm.carla', 'b.bcn'), 'applied', 'Se depura una delegación de una membresía revocada');
select is(pg_temp.new_event(), 'branch.removed actor=bruno member=carla branch=bcn revoked=0 ok', 'Evento de la depuración');
select is(pg_temp.act('bruno', 'es', 'reactivate_membership', 'm.carla'), 'applied', 'Se reactiva a Carla');
select is(pg_temp.new_event(), 'membership.reactivated actor=bruno member=carla ok', 'Evento de la reactivación de Carla');
select is(pg_temp.seen('carla', 'es', 'select code from public.branches'), 'MAD', 'Carla no ve la delegación retirada');
select is(pg_temp.new_event(), 'ninguno', 'Ninguna operación sin cambios registró eventos');

-- Un segundo administrador puede administrar al primero.
select is(pg_temp.act('bruno', 'es', 'assign_role', 'm.fran', 'r.admin', null), 'applied', 'Bruno nombra administrador a Fran');
select is(pg_temp.new_event(), 'role.assigned actor=bruno member=fran role=admin ok', 'Evento del nombramiento');
select is(pg_temp.act('fran', 'es', 'revoke_assignment', 'a.bruno-admin'), 'applied', 'Fran revoca la administración de Bruno');
select is(pg_temp.new_event(), 'role.revoked actor=fran member=bruno role=admin ok', 'El evento atribuye la revocación a Fran');
select is(pg_temp.act('bruno', 'es', 'revoke_membership', 'm.fran'), '42501 atlas.access:not_admin', 'Bruno deja de administrar de inmediato');
select is(pg_temp.seen('bruno', 'es', 'select id from public.memberships'), pg_temp.id('m.bruno')::text, 'Sin el permiso Bruno solo ve su membresía');
select is(pg_temp.seen('bruno', 'es', 'select code from public.branches'), 'BCN,MAD', 'Sin el permiso Bruno solo ve sus delegaciones');
select is(pg_temp.seen('bruno', 'es', 'select 1 from public.access_events'), '', 'Sin el permiso Bruno no lee eventos');
select is(pg_temp.seen('bruno', 'es', 'select email from private.list_member_emails()'), '', 'Sin el permiso Bruno no obtiene correos');

------------------------------------------------------------------------------------------------------------------
-- Fallo del evento y comprobación final.
------------------------------------------------------------------------------------------------------------------
create temporary table before_failure as select pg_temp.fingerprint() as value;
create function pg_temp.fail_event() returns trigger language plpgsql as $$ begin raise exception 'fallo inyectado'; end $$;
create trigger zz_fail before insert on public.access_events for each row execute function pg_temp.fail_event();
select is(pg_temp.act('fran', 'es', 'revoke_membership', 'm.ana'), 'P0001 fallo inyectado', 'Si el evento falla, la operación falla');
select is(pg_temp.fingerprint(), (select value from before_failure), 'El fallo del evento revierte la operación completa');
drop trigger zz_fail on public.access_events;

-- Escritura fuera de las funciones que deja la sociedad sin administrador: solo la detecta la comprobación final.
create function pg_temp.drop_admins() returns trigger language plpgsql as $$
begin
  update public.membership_roles set revoked_at = now() where role_id = pg_temp.id('r.admin') and branch_id is null and revoked_at is null;
  return null;
end $$;
create trigger zz_drop_admins after insert on public.access_events for each row execute function pg_temp.drop_admins();
select is(pg_temp.act('fran', 'es', 'revoke_membership', 'm.ana'), '23514 atlas.access:last_admin', 'La comprobación final detecta una sociedad sin administrador');
drop trigger zz_drop_admins on public.access_events;
select is(pg_temp.fingerprint(), (select value from before_failure), 'last_admin revierte la operación completa');

-- La correlación no válida o ausente se guarda como nula.
select pg_temp.enter('fran', 'es', 'no-es-un-uuid');
select is(private.admin_revoke_membership(pg_temp.id('m.hugo')), 'applied', 'Una correlación no válida no impide la operación');
select ok((select correlation_id is null from public.access_events where membership_id = pg_temp.id('m.hugo')), 'Una correlación no válida se guarda como nula');

------------------------------------------------------------------------------------------------------------------
-- Integridad e inmutabilidad de los eventos, como propietario y con el contexto de Fran.
------------------------------------------------------------------------------------------------------------------
create temporary table fran_admin as select pg_temp.active_assignment('fran', 'admin')::uuid as id;
create function pg_temp.event(action text, actor text, member text, branch text default null, role text default null,
  assignment uuid default null, revoked integer default null, company text default 'es') returns text language plpgsql as $$
begin
  insert into public.access_events (company_id, occurred_at, actor_membership_id, action, membership_id, branch_id, role_id, assignment_id, revoked_assignments)
  values (pg_temp.id('c.' || company), '2000-01-01', pg_temp.id('m.' || actor), action, pg_temp.id('m.' || member),
    pg_temp.id('b.' || branch), pg_temp.id('r.' || role), assignment, revoked);
  return 'ok';
exception when others then
  return sqlstate;
end
$$;
select is(pg_temp.event('role.revoked', 'fran', 'fran', null, 'old', pg_temp.id('a.fran-old')), 'ok', 'Un role.revoked coherente se acepta');
select is(pg_temp.event('role.assigned', 'fran', 'fran', null, 'admin', (select id from fran_admin)), 'ok', 'Un role.assigned coherente se acepta');
select ok((select bool_and(occurred_at between now() and clock_timestamp()) from public.access_events), 'La base fija el instante y descarta el indicado');
select is(pg_temp.event('membership.created', 'bruno', 'ana'), '23514', 'El actor debe ser el del contexto');
select is(pg_temp.event('membership.created', 'gema', 'gema', company => 'cl'), '23514', 'La sociedad debe ser la activa');
select is(pg_temp.event('membership.created', 'fran', 'gema'), '23503', 'La membresía debe ser de la sociedad');
select is(pg_temp.event('branch.authorized', 'fran', 'ana', 'scl'), '23503', 'La delegación debe ser de la sociedad');
select is(pg_temp.event('role.assigned', 'fran', 'ana', null, 'admin', (select id from fran_admin)), '23514', 'La asignación debe ser de la membresía');
select is(pg_temp.event('role.assigned', 'fran', 'fran', null, 'empty', (select id from fran_admin)), '23514', 'La asignación debe ser del rol');
select is(pg_temp.event('role.assigned', 'fran', 'fran', 'mad', 'admin', (select id from fran_admin)), '23514', 'La asignación debe ser de la delegación');
select is(pg_temp.event('role.revoked', 'fran', 'fran', null, 'admin', (select id from fran_admin)), '23514', 'role.revoked exige una asignación revocada');
select is(pg_temp.event('role.assigned', 'fran', 'fran', null, 'old', pg_temp.id('a.fran-old')), '23514', 'role.assigned exige una asignación vigente');
select is(pg_temp.event('role.assigned', 'fran', 'fran', null, 'admin'), '23514', 'Un evento de rol exige su asignación');
select is(pg_temp.event('membership.created', 'fran', 'ana', 'mad'), '23514', 'Un evento de membresía no lleva delegación');
select is(pg_temp.event('branch.authorized', 'fran', 'ana'), '23514', 'Un evento de delegación exige la delegación');
select is(pg_temp.event('branch.authorized', 'fran', 'ana', 'mad', 'empty'), '23514', 'Un evento de delegación no lleva rol');
select is(pg_temp.event('membership.revoked', 'fran', 'ana'), '23514', 'membership.revoked exige el recuento');
select is(pg_temp.event('branch.removed', 'fran', 'ana', 'mad'), '23514', 'branch.removed exige el recuento');
select is(pg_temp.event('membership.revoked', 'fran', 'ana', revoked => -1), '23514', 'El recuento no es negativo');
select is(pg_temp.event('membership.created', 'fran', 'ana', revoked => 0), '23514', 'Otros eventos no llevan recuento');
select is(pg_temp.event('membership.deleted', 'fran', 'ana'), '23514', 'La acción pertenece a la lista');
select pg_temp.enter(null, null);
select is(pg_temp.event('membership.created', 'fran', 'ana'), '23514', 'Sin contexto no se insertan eventos');

select throws_ok('update public.access_events set correlation_id = null', '23514', 'access_events solo admite inserciones', 'El propietario no modifica eventos');
select throws_ok('delete from public.access_events', '23514', 'access_events solo admite inserciones', 'El propietario no borra eventos');
select throws_ok('truncate public.access_events', '23514', 'access_events no admite TRUNCATE', 'El propietario no vacía eventos');
select throws_ok('truncate public.companies cascade', '23514', null, 'Vaciar sociedades en cascada se rechaza');
alter table public.memberships disable trigger memberships_no_truncate;
alter table public.membership_branches disable trigger membership_branches_no_truncate;
alter table public.membership_roles disable trigger membership_roles_no_truncate;
select throws_ok('truncate public.companies cascade', '23514', 'access_events no admite TRUNCATE', 'Los eventos rechazan por sí mismos el vaciado en cascada');
alter table public.memberships enable trigger memberships_no_truncate;
alter table public.membership_branches enable trigger membership_branches_no_truncate;
alter table public.membership_roles enable trigger membership_roles_no_truncate;
select throws_ok($$delete from public.memberships where id = pg_temp.id('m.hugo')$$, '23503', null, 'Una membresía con eventos no se borra');

-- Lectura de eventos.
select is(pg_temp.seen('fran', 'es', 'select count(*) from public.access_events'), pg_temp.events()::text, 'Fran lee los eventos de Atlas ES');
select is(pg_temp.seen('ana', 'es', 'select 1 from public.access_events'), '', 'Ana no lee eventos');
select is(pg_temp.act('gema', 'cl', 'revoke_membership', 'm.bruno-cl'), 'applied', 'Gema administra Atlas CL');
select is(pg_temp.seen('gema', 'cl', 'select membership_id from public.access_events'), pg_temp.id('m.bruno-cl')::text, 'Gema solo lee los eventos de Atlas CL');
select is(pg_temp.seen('fran', 'es', $$select 1 from public.access_events where company_id <> private.active_company_id()$$), '', 'Fran no lee eventos de Atlas CL');

------------------------------------------------------------------------------------------------------------------
-- Privilegios.
------------------------------------------------------------------------------------------------------------------
create temporary table api (signature text) on commit drop;
insert into api values ('private.list_member_emails()'), ('private.admin_add_membership(text)'), ('private.admin_revoke_membership(uuid)'),
  ('private.admin_reactivate_membership(uuid)'), ('private.admin_authorize_branch(uuid, uuid)'), ('private.admin_remove_branch(uuid, uuid)'),
  ('private.admin_assign_role(uuid, uuid, uuid)'), ('private.admin_revoke_assignment(uuid)');
select ok((select bool_and(has_function_privilege('authenticated', signature, 'execute')) from api), 'authenticated ejecuta las operaciones');
select ok((select not bool_or(has_function_privilege('anon', signature, 'execute')) from api), 'anon no ejecuta ninguna operación');
select ok((select not bool_or(has_function_privilege('atlas_app', signature, 'execute')) from api), 'atlas_app no ejecuta ninguna operación sin cambiar de rol');
select ok((select bool_and(p.prosecdef and p.proowner = 'postgres'::regrole) from pg_proc p where p.oid in (select signature::regprocedure from api)),
  'Las operaciones son SECURITY DEFINER del propietario de las tablas');
select is_empty($$select p.oid::regprocedure from pg_proc p where p.pronamespace = 'private'::regnamespace
  and (p.proname like 'admin\_%' or p.proname like 'access\_events%') and p.oid not in (select signature::regprocedure from api)
  and (p.prosecdef or has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')
    or has_function_privilege('atlas_app', p.oid, 'execute'))$$, 'Las funciones internas no son ejecutables ni elevan privilegios');
select ok((select bool_and(coalesce(p.proconfig, '{}') @> array['search_path=pg_catalog, pg_temp']) from pg_proc p where p.pronamespace = 'private'::regnamespace),
  'Todas las funciones de private fijan un search_path con pg_temp al final');
select ok((select not rolsuper from pg_roles where rolname = 'postgres'), 'postgres no es superusuario');
select ok(not exists (select 1 from unnest(array['insert', 'update', 'delete', 'truncate']) p, unnest(array['anon', 'authenticated', 'atlas_app']) r,
  unnest(array['access_events', 'memberships', 'membership_branches', 'membership_roles', 'roles', 'role_permissions']) t
  where has_table_privilege(r, 'public.' || t, p)), 'Ningún rol de la aplicación escribe directamente en las tablas de acceso');
select ok(not has_table_privilege('anon', 'public.access_events', 'select'), 'anon no lee eventos');
select ok(not has_table_privilege('service_role', 'public.access_events', 'select, insert, update, delete, truncate'), 'service_role no tiene privilegios sobre los eventos');
select ok((select relrowsecurity from pg_class where oid = 'public.access_events'::regclass), 'access_events tiene RLS');

select * from finish(true);
rollback;
