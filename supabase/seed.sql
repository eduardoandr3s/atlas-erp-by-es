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

-- Rol de administración de cada sociedad, sin asignaciones porque no hay usuarios.
insert into public.roles (company_id, code, name)
select c.id, 'ADMIN', 'Administración'
from public.companies c
where c.code in ('ATLAS-ES', 'ATLAS-CL');

insert into public.role_permissions (company_id, role_id, permission_code)
select r.company_id, r.id, 'access.manage'
from public.roles r
where r.code = 'ADMIN';
