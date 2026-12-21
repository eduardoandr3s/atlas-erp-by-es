-- Una conexión reutilizada no hereda el contexto de la transacción anterior. Datos ficticios que se borran al final.
\set ON_ERROR_STOP on

begin;
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000e1', 'eva@example.test');
insert into public.companies (id, code, name, country_code, currency_code, time_zone)
  values ('10000000-0000-4000-8000-0000000000e1', 'REUSE-ES', 'Atlas Reutilización', 'ES', 'EUR', 'Europe/Madrid');
insert into public.memberships (id, company_id, user_id)
  values ('30000000-0000-4000-8000-0000000000e1', '10000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e1');
commit;

-- Primera transacción con el contexto de Eva, como haría el servidor.
begin;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true) is not null as ignored \gset
select set_config('app.company_id', '10000000-0000-4000-8000-0000000000e1', true) is not null as ignored \gset
set local role authenticated;
select count(*) as with_context from public.companies \gset
commit;

-- Segunda transacción en la misma conexión, sin fijar contexto.
begin;
set local role authenticated;
select count(*) as without_context from public.companies \gset
select coalesce(current_setting('app.company_id', true), '') as leaked_company,
       coalesce(current_setting('request.jwt.claims', true), '') as leaked_claims \gset
commit;

-- Límite documentado: un ajuste de sesión (is_local = false) sí sobrevive a la transacción. El adaptador nunca debe usarlo.
select set_config('app.company_id', '10000000-0000-4000-8000-0000000000e1', false) is not null as ignored \gset
begin;
select coalesce(current_setting('app.company_id', true), '') as session_company \gset
commit;
select set_config('app.company_id', '', false) is not null as ignored \gset

-- Se retiran los datos antes de las aserciones para no dejarlos si una falla.
begin;
delete from public.memberships where id = '30000000-0000-4000-8000-0000000000e1';
delete from public.companies where id = '10000000-0000-4000-8000-0000000000e1';
delete from auth.users where id = '00000000-0000-4000-8000-0000000000e1';
commit;

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(5);
select is(:with_context::int, 1, 'Con contexto, Eva ve su sociedad');
select is(:without_context::int, 0, 'La transacción siguiente sin contexto no ve nada');
select is(:'leaked_company'::text, '', 'app.company_id no sobrevive a la transacción');
select is(:'leaked_claims'::text, '', 'Las reclamaciones no sobreviven a la transacción');
select is(:'session_company'::text, '10000000-0000-4000-8000-0000000000e1',
  'Límite: un ajuste de sesión persiste entre transacciones, por eso el adaptador solo usa ajustes locales');
select * from finish(true);
rollback;
