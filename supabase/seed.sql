-- Datos de ejemplo ficticios para desarrollo local. Sin usuarios ni membresías: llegarán con Supabase Auth.
insert into public.companies (code, name, country_code, currency_code, time_zone) values
  ('ATLAS-ES', 'Atlas ES', 'ES', 'EUR', 'Europe/Madrid'),
  ('ATLAS-CL', 'Atlas CL', 'CL', 'CLP', 'America/Santiago');

insert into public.branches (company_id, code, name)
select c.id, b.code, b.name
from (values
  ('ATLAS-ES', 'MAD', 'Madrid'),
  ('ATLAS-ES', 'BCN', 'Barcelona'),
  ('ATLAS-CL', 'SCL', 'Santiago')
) as b (company_code, code, name)
join public.companies c on c.code = b.company_code;
