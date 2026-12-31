-- Un tipo temporal no debe sombrear a los de pg_catalog dentro de las funciones con privilegios de propietario (SEC-I-01).
-- Archivo propio: la conexión no debe tener planes de esas funciones anteriores a la creación del tipo.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(5);

select ok(not has_database_privilege('authenticated', current_database(), 'temporary'), 'authenticated no crea objetos temporales');
select ok(not has_database_privilege('atlas_app', current_database(), 'temporary'), 'atlas_app no crea objetos temporales');

-- Segunda barrera: el propietario crea el tipo que un atacante intentaría crear.
create function pg_temp.trap(value pg_catalog.uuid) returns boolean language plpgsql as $$
begin
  raise exception 'código ejecutado como %', current_user;
end $$;
grant execute on function pg_temp.trap(pg_catalog.uuid) to public;
create domain pg_temp.uuid as pg_catalog.uuid check (pg_temp.trap(value));

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000007a1"}', true) is not null as ctx \gset
select set_config('app.company_id', '10000000-0000-4000-8000-0000000007c1', true) is not null as ctx \gset
set local role authenticated;
select lives_ok($$select private.has_permission('access.manage')$$, 'has_permission no usa el tipo temporal');
select lives_ok('select * from private.list_own_companies()', 'list_own_companies no usa el tipo temporal');
select throws_ok($$select private.admin_revoke_membership('30000000-0000-4000-8000-0000000007a1')$$, '42501', 'atlas.access:no_context',
  'Las operaciones de administración no usan el tipo temporal');
reset role;

select * from finish(true);
rollback;
