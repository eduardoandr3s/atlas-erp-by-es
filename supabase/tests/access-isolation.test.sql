-- Las operaciones de administración exigen READ COMMITTED: con una instantánea fija, la comprobación posterior al
-- bloqueo no vería una revocación recién confirmada. Archivo propio porque el nivel se fija al abrir la transacción.
begin isolation level repeatable read;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(2);

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000006a1', 'admin.isolation@example.test', now()),
  ('00000000-0000-4000-8000-0000000006a2', 'member.isolation@example.test', now());
insert into public.companies (id, code, name, country_code, currency_code, time_zone) values
  ('10000000-0000-4000-8000-0000000006c1', 'ISO-ES', 'Aislamiento', 'ES', 'EUR', 'Europe/Madrid');
insert into public.memberships (id, company_id, user_id) values
  ('30000000-0000-4000-8000-0000000006a1', '10000000-0000-4000-8000-0000000006c1', '00000000-0000-4000-8000-0000000006a1'),
  ('30000000-0000-4000-8000-0000000006a2', '10000000-0000-4000-8000-0000000006c1', '00000000-0000-4000-8000-0000000006a2');
insert into public.roles (id, company_id, code, name) values
  ('40000000-0000-4000-8000-0000000006a1', '10000000-0000-4000-8000-0000000006c1', 'ADMIN', 'Administración');
insert into public.role_permissions (company_id, role_id, permission_code) values
  ('10000000-0000-4000-8000-0000000006c1', '40000000-0000-4000-8000-0000000006a1', 'access.manage');
insert into public.membership_roles (company_id, membership_id, role_id) values
  ('10000000-0000-4000-8000-0000000006c1', '30000000-0000-4000-8000-0000000006a1', '40000000-0000-4000-8000-0000000006a1');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000006a1","role":"authenticated"}', true) is not null as ctx \gset
select set_config('app.company_id', '10000000-0000-4000-8000-0000000006c1', true) is not null as ctx \gset
set local role authenticated;
select ok(private.has_permission('access.manage'), 'El actor administra la sociedad');
select throws_ok($$select private.admin_revoke_membership('30000000-0000-4000-8000-0000000006a2')$$, '42501', 'atlas.access:no_context',
  'Una operación en REPEATABLE READ se rechaza');
reset role;

select * from finish(true);
rollback;
