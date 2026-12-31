# Modelo conceptual de datos

Proyección del dominio para contrastar propuestas. Los nombres físicos, índices y mecanismos de transacción se concretarán al revisar las migraciones. N indica multiplicidad potencial.

```text
usuario 1 -- N membresia N -- 1 sociedad 1 -- N delegacion
                   |                               |
                   +-- N asignacion de acceso N ---+
                   +-- N asignacion de rol N -- 1 rol -- N permisos

sociedad 1 -- N tercero -- 0..1 perfil proveedor (futuro)
                   |    +-- 0..1 perfil cliente
                   +-- N identificadores, direcciones y contactos

cliente 1 -- N customer_branches N -- 1 delegacion
cliente 1 -- N instalaciones N -- 1 direccion
instalacion N -- N contacto (mediante site_contacts)
```

La identidad de autenticación puede participar en varias sociedades. Los roles asignados pertenecen al contexto de la membresía. Un tercero pertenece a una sociedad y puede tener ambos perfiles. Para cada perfil comercial hay un código único en su sociedad. La clave fiscal propuesta combina sociedad, país emisor, tipo y valor normalizado cuando existe, incluso en fichas archivadas. Conservarla como texto para preservar letras y ceros iniciales.

## Pertenencia implementada

La [primera migración](../supabase/migrations/20261220000000_tenancy_foundation.sql) concreta la parte superior del modelo con `companies`, `branches`, `memberships` y `membership_branches`. Las claves compuestas con `company_id` impiden autorizar a una membresía una delegación de otra sociedad. La revocación se expresa con `status` y `revoked_at`, sin borrar filas. Los cambios se registran en la [auditoría de accesos](#administración-y-auditoría-de-accesos). Ver el [diseño del cambio](../openspec/changes/archive/2026-12-21-add-tenancy-foundation/design.md).

## Roles y permisos

Ver la [especificación](../openspec/specs/contextual-authorization/spec.md) y el [diseño](../openspec/changes/archive/2026-12-21-add-contextual-authorization/design.md). La [migración](../supabase/migrations/20261221000000_contextual_authorization.sql) añade el catálogo `permissions`, definido por las migraciones con ámbito de sociedad o de delegación, los roles configurables por sociedad (`roles`, `role_permissions`) y las asignaciones `membership_roles`. Una asignación sin delegación cubre la sociedad y todas las delegaciones autorizadas a la membresía; con delegación, solo esa. Una asignación solo se crea en una membresía activa y en una delegación autorizada. No se borra ni se modifica: solo se revoca, con la fecha de la base. Retirar una delegación o revocar una membresía revoca las afectadas, y la base rechaza modificar una autorización de delegación, cambiar el usuario de una membresía o vaciar esas tablas.

`private.has_permission(permiso, delegación)` evalúa el permiso para el usuario y la sociedad activa de la transacción y devuelve `false` ante cualquier duda. Patrón de referencia para las tablas de los módulos:

```sql
-- company_id y branch_id no nulos, con foreign key (company_id, branch_id) references public.branches (company_id, id)
create policy example_select on public.example for select to authenticated
  using (company_id = (select private.active_company_id()) and private.has_permission('example.read', branch_id));
create policy example_update on public.example for update to authenticated
  using (company_id = (select private.active_company_id()) and private.has_permission('example.write', branch_id))
  with check (company_id = (select private.active_company_id()) and private.has_permission('example.write', branch_id));
```

Cada módulo rechaza además las escrituras nuevas en delegaciones inactivas. Ver el [contrato completo](../openspec/changes/archive/2026-12-21-add-contextual-authorization/design.md#contrato-para-los-módulos-sr-d-03).

## Administración y auditoría de accesos

La [migración](../supabase/migrations/20261223000000_access_administration.sql) añade tres piezas. Ver el [diseño](../openspec/changes/archive/2026-12-31-add-access-administration/design.md).

- **Lectura administrativa.** Quien tiene `access.manage` en la sociedad activa lee sus delegaciones, membresías, roles y asignaciones, también los revocados o inactivos. `private.list_member_emails()` le da el correo de cada miembro. Por eso una consulta que quiera solo lo propio debe filtrar por `private.active_membership_id()`, como hace `/workspace`: RLS ya no lo limita por sí sola para un administrador.
- **Operaciones.** Siete funciones `private.admin_*` son la única vía de escritura de la aplicación en estas tablas. Bloquean la sociedad, vuelven a comprobar el permiso después del bloqueo y devuelven `applied` o `unchanged`. Rechazan con `atlas.access:<código>` y SQLSTATE `42501` (falta autorización) o `23514` (estado no válido). Exigen `READ COMMITTED`.
- **Eventos.** `access_events` recibe un evento por cambio confirmado, en la misma transacción: acción, membresía que actúa, membresía afectada, delegación, rol, asignación, instante de la base y correlación (`app.correlation_id`). La base comprueba que la sociedad y el actor son los del contexto y rechaza `UPDATE`, `DELETE` y `TRUNCATE`.

## Acceso desde el servidor

La [migración de la sesión](../supabase/migrations/20261222000000_authenticated_session.sql) crea el rol de conexión `atlas_app`: inicia sesión, no hereda privilegios (`WITH INHERIT FALSE`), no elude RLS y solo puede cambiar a `authenticated`. Sin ese cambio no lee nada. Tiene límites de tiempo para sentencias, bloqueos y transacciones inactivas. `private.list_own_companies()` devuelve las sociedades con membresía activa del usuario de la transacción sin depender de la sociedad activa, para poder elegirla. Ver el [diseño](../openspec/changes/archive/2026-12-21-add-authenticated-session/design.md#adaptador-transaccional) y las [pruebas pgTAP](../supabase/tests/session.test.sql).

## Delegaciones e instalaciones

Cada cliente tiene una delegación principal obligatoria y cero o más adicionales de la misma sociedad. Cada par cliente y delegación aparece una sola vez. Una restricción de unicidad para la principal evitaría dos principales pero permitiría cero. Comprobar también la existencia al confirmar el alta o cambio de principal y serializar reasignaciones del mismo cliente.

Una instalación pertenece a un cliente y tiene dirección del tercero, delegación responsable asignada y cero o varios contactos del mismo tercero. Un contacto puede atender varios centros. Las referencias propuestas incluyen la sociedad y, según proceda, el tercero y el cliente. Validar tanto la vinculación como la reasignación. Antes de retirar una delegación, resolver sus instalaciones activas conservando su historial bajo control de acceso.

Ejemplo ficticio. Atlas ES asigna el cliente Taller Demo a Madrid como principal y a Barcelona como adicional. Su fábrica en Barcelona admite un contacto del mismo tercero. Una dirección de otro tercero español o una delegación de Atlas CL fallan aunque el usuario pertenezca a ambas sociedades. Atlas CL puede mantener una identidad local con el mismo identificador fiscal sin compartir la ficha.

Véanse [ADR 0007](adr/0007-customer-branch-assignment.md) y los [escenarios de delegaciones](../openspec/changes/add-customer-management/specs/customer-management/spec.md#requirement-delegaciones-del-cliente).

## Operación entre países

| Sociedad ficticia | Moneda base | Idioma inicial | Zona de ejemplo | Configuración fiscal |
|---|---|---|---|---|
| Atlas ES | EUR | es-ES | Europe/Madrid | Perfil español independiente |
| Atlas CL | CLP | es-CL | America/Santiago | Perfil chileno independiente |

Una sociedad española puede contratar con un tercero chileno y prestar servicio en España. Distinguir país fiscal, emisor del identificador, ubicación y moneda de la operación. Guardar importe decimal exacto y código de moneda, sin coma flotante. Definir escala y redondeo por operación antes de facturar. No sumar divisas distintas sin conversión explícita. Registrar instantes en UTC, presentar en la zona configurada y conservar las fechas civiles sin desplazarlas por conversión horaria.

## Consistencia

| Caso | Resultado que deberá verificarse |
|---|---|
| Se pierde la respuesta tras confirmar el alta sin NIF | Revalidar autorización. Con misma clave, ámbito, actor y contenido, recuperar el resultado sin duplicar ficha ni evento. Rechazar contenido distinto para esa clave. |
| Dos editores parten de la misma versión | Conservar el primer cambio confirmado y su evento. Rechazar la versión obsoleta sin sobrescribir y solicitar recarga. |
| Dos altas simultáneas con la misma identidad fiscal | La unicidad en base permite una identidad por sociedad. El conflicto no revela la ficha restringida. |
| Falla la asignación principal o el evento de negocio | Revertir todas las escrituras del intento. Preservar el tercero previo y sus otros perfiles. El [registro de seguridad](SECURITY.md#auditoría) es independiente. |
