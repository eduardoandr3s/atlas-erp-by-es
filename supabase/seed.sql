-- Datos de ejemplo ficticios para desarrollo local. Solo se aplica a la base local de db:reset.
-- Los usuarios @atlas.test los crea db:reset en Supabase Auth antes de esta semilla.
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

-- Rol de administración de cada sociedad.
insert into public.roles (company_id, code, name)
select c.id, 'ADMIN', 'Administración'
from public.companies c
where c.code in ('ATLAS-ES', 'ATLAS-CL');

insert into public.role_permissions (company_id, role_id, permission_code)
select r.company_id, r.id, 'access.manage'
from public.roles r
where r.code = 'ADMIN';

-- Rol sin permisos para probar asignaciones sin conceder la administración.
insert into public.roles (company_id, code, name)
select c.id, 'CONSULTA', 'Consulta'
from public.companies c
where c.code = 'ATLAS-ES';

-- Membresías de los usuarios ficticios, buscados por correo (sin SSO).
-- Ana: Atlas ES en Madrid. Bruno: Atlas ES en Madrid y Barcelona, y Atlas CL en Santiago.
-- Carla: membresía revocada en Atlas ES. Diego: sin membresías.
insert into public.memberships (company_id, user_id)
select c.id, u.id
from (values
  ('ana@atlas.test', 'ATLAS-ES'),
  ('bruno@atlas.test', 'ATLAS-ES'),
  ('bruno@atlas.test', 'ATLAS-CL'),
  ('carla@atlas.test', 'ATLAS-ES')
) as m (email, company_code)
join auth.users u on lower(u.email) = m.email and u.is_sso_user = false
join public.companies c on c.code = m.company_code;

insert into public.membership_branches (company_id, membership_id, branch_id)
select ms.company_id, ms.id, b.id
from (values
  ('ana@atlas.test', 'ATLAS-ES', 'MAD'),
  ('bruno@atlas.test', 'ATLAS-ES', 'MAD'),
  ('bruno@atlas.test', 'ATLAS-ES', 'BCN'),
  ('bruno@atlas.test', 'ATLAS-CL', 'SCL'),
  ('carla@atlas.test', 'ATLAS-ES', 'MAD')
) as a (email, company_code, branch_code)
join auth.users u on lower(u.email) = a.email and u.is_sso_user = false
join public.companies c on c.code = a.company_code
join public.memberships ms on ms.company_id = c.id and ms.user_id = u.id
join public.branches b on b.company_id = c.id and b.code = a.branch_code;

-- Rol ADMIN de Bruno en Atlas ES, para mostrar permisos efectivos. Solo semilla local: el aprovisionamiento
-- del primer administrador en otros entornos queda pendiente.
insert into public.membership_roles (company_id, membership_id, role_id)
select ms.company_id, ms.id, r.id
from public.memberships ms
join public.companies c on c.id = ms.company_id and c.code = 'ATLAS-ES'
join auth.users u on u.id = ms.user_id and lower(u.email) = 'bruno@atlas.test'
join public.roles r on r.company_id = c.id and r.code = 'ADMIN';

-- La revocación de Carla se aplica tras autorizar sus delegaciones, como ocurriría en la realidad.
update public.memberships ms
set status = 'revoked', revoked_at = now()
from auth.users u
where u.id = ms.user_id and lower(u.email) = 'carla@atlas.test';

-- Si falta algún usuario, las inserciones anteriores insertan cero filas sin error: se exige el recuento.
do $$
begin
  if (select count(*) from auth.users where lower(email) like '%@atlas.test') <> 4 then
    raise exception 'La semilla espera exactamente 4 usuarios ficticios @atlas.test.';
  end if;
  if (select count(*) from public.memberships) <> 4
    or (select count(*) from public.memberships where status = 'active') <> 3
    or (select count(*) from public.membership_branches) <> 5
    or (select count(*) from public.roles) <> 3
    or (select count(*) from public.membership_roles where revoked_at is null) <> 1 then
    raise exception 'La semilla no creó las membresías, delegaciones, roles y asignaciones esperados.';
  end if;
end
$$;
