# Design

## Context

Las tablas de pertenencia (`memberships`, `membership_branches`) y de autorización (`roles`, `role_permissions`, `membership_roles`) ya existen. Sus garantías de integridad y de [revocación duradera](../../specs/contextual-authorization/spec.md) se aplican con claves compuestas y triggers. `authenticated` no tiene privilegios de escritura sobre ninguna de ellas y solo lee lo propio. El servidor llega a PostgreSQL con `atlas_app`, cambia a `authenticated` y fija usuario y sociedad en cada transacción ([adaptador](../archive/2026-12-21-add-authenticated-session/design.md#adaptador-transaccional)).

Este incremento añade la primera escritura privilegiada desde la aplicación y la primera auditoría de negocio ([ADR 0011](../../../docs/adr/0011-audit-strategy.md)). Resuelve el riesgo [SR-D-09](../archive/2026-12-21-add-contextual-authorization/design.md#risks--trade-offs).

## Goals / Non-Goals

**Goals**
- Administrar membresías, delegaciones autorizadas y asignaciones de rol de la sociedad activa con `access.manage`.
- Impedir la autoescalada y la pérdida del último administrador por construcción y bajo concurrencia.
- Registrar cada cambio confirmado en la misma transacción y cada denegación por una vía que sobreviva a la reversión.
- Mantener sin cambios las garantías vigentes de escritura directa, revocación duradera y aislamiento entre sociedades.

**Non-Goals**
- Gestión de roles y permisos, alta de usuarios en Auth, invitaciones y correo.
- Tabla de denegaciones, conservación, alertas y exportación de eventos.
- Navegación y menú por permisos, y despliegue.

## Decisions

### 1. Escrituras mediante funciones `SECURITY DEFINER` (aprobada)

Las siete operaciones (`admin_add_membership`, `admin_revoke_membership`, `admin_reactivate_membership`, `admin_authorize_branch`, `admin_remove_branch`, `admin_assign_role` y `admin_revoke_assignment`) son funciones del esquema `private`, `VOLATILE`, `SECURITY DEFINER`, con `set search_path = pg_catalog, pg_temp` y propiedad del rol que aplica las migraciones. Tienen `EXECUTE` revocado a `public` y concedido solo a `authenticated`.

**Alternativa descartada:** conceder `INSERT`/`UPDATE`/`DELETE` a `authenticated` con políticas `WITH CHECK` basadas en `has_permission` y auditar con triggers. Esta vía tiene cuatro problemas:
- Las reglas contra la autoescalada consultan varias tablas y el estado del propio actor.
- La regla del último administrador exige serializar por sociedad.
- Los triggers de auditoría no conocen la intención: por ejemplo, no distinguen una retirada de delegación de su revocación en cascada.
- Habría que retirar los escenarios vigentes de «Escritura directa».

**Consecuencia:** las funciones eluden la RLS, porque su propietario es el de las tablas. Cada consulta interna filtra de forma explícita por la sociedad del contexto, y las pruebas cubren cada operación con identificadores de otra sociedad. Es la misma técnica que ya usan `has_permission` y los triggers de revocación.

### 2. Lecturas mediante RLS (aprobada)

Se añaden a las tablas de pertenencia y autorización, y a la de eventos, políticas de `SELECT` adicionales:

```sql
using (company_id = (select private.active_company_id()) and (select private.has_permission('access.manage')))
```

Las políticas permisivas se combinan con `OR`, así que las políticas de lectura propia siguen intactas. `has_permission` es `SECURITY DEFINER`, por lo que no evalúa de nuevo estas políticas y no hay recursión. Envolverla en `(select …)` la evalúa una vez por sentencia.

El correo no está en nuestras tablas. La función `private.list_member_emails()`, `SECURITY DEFINER`, devuelve `(membership_id, email)` de las membresías de la sociedad activa solo si el actor tiene `access.manage` en ella. En cualquier otro caso devuelve cero filas.

**Alternativa descartada:** funciones de lectura para todo. Mantendrían los requisitos vigentes sin cambios, pero ampliarían el código que elude la RLS y se apartarían de la guía de `SECURITY.md`.

### 3. Alta por correo de un usuario existente (aprobada)

`private.admin_add_membership(p_email text)` normaliza el correo con `lower(btrim())` y rechaza en la base un correo vacío o de más de 254 caracteres y busca en `auth.users` los usuarios que cumplan cuatro condiciones: no son de inicio de sesión único (`is_sso_user = false`), no están eliminados (`deleted_at is null`), tienen el correo confirmado (`email_confirmed_at is not null`) y no están bloqueados (`banned_until is null or banned_until <= now()`). Solo acepta si hay exactamente una coincidencia. Con cero o con varias responde `no_account` sin elegir ninguna (SR-D-02). El índice único parcial de GoTrue (`users_email_partial_key`) distingue mayúsculas, así que no garantiza la unicidad de `lower(email)`: dos cuentas creadas por SQL o por la API de administración podrían diferir solo en mayúsculas. Una membresía activa que ya existe da `unchanged`. Una revocada se rechaza con `membership_revoked`, para que se use la reactivación y quede un evento explícito.

**Riesgo aceptado:** un administrador puede saber si un correo tiene cuenta. La función solo la ejecuta quien tiene `access.manage`, que es un permiso de confianza, y el registro de seguridad conserva cada rechazo sin guardar el correo.

### 4. Sin autoadministración y serialización por sociedad (aprobada)

Toda operación cuyo destino sea una membresía del propio actor se rechaza con `self`. Cada operación sigue este orden:

1. Contexto obligatorio: `private.current_user_id()`, `private.active_company_id()` y `private.active_membership_id()` no nulos, y `current_setting('transaction_isolation') = 'read committed'`. Con otro nivel de aislamiento, la instantánea fija haría que el paso 4 viera un estado anterior, así que se rechaza con `no_context` (SR-D-03).
2. Filtro previo `private.has_permission('access.manage')`. Quien no es administrador recibe `not_admin` sin llegar a tomar el bloqueo, y no puede retener la sociedad con peticiones repetidas (SR-D-04).
3. Bloqueo de la sociedad con `select 1 from public.companies where id = v_company for no key update`. Las operaciones de administración de una misma sociedad se ejecutan de una en una. `FOR NO KEY UPDATE` no entra en conflicto con el `FOR KEY SHARE` de las claves foráneas, así que no bloquea altas en otras tablas de la sociedad.
4. `private.has_permission('access.manage')` de nuevo, después del bloqueo. Es la comprobación autoritativa. En `READ COMMITTED`, cada sentencia de una función `VOLATILE` toma una instantánea nueva, de modo que ve la revocación que confirmó la operación anterior.
5. Resolución de los destinos filtrada por la sociedad activa. Un destino ajeno o inexistente da `not_found`.
6. Comprobaciones en orden fijo (SR-D-10): primero `self`, después la validez del estado (`inactive_target`, `branch_not_authorized`, `membership_revoked`), después `escalation` y por último la idempotencia (`unchanged`). Así, una autoasignación de un rol que ya se tiene da `self` y no `unchanged`.
7. Cambio, evento de auditoría y comprobación final defensiva: tiene que seguir existiendo en la sociedad una membresía activa con una asignación vigente, sin delegación, de un rol activo con `access.manage`. Si no existe, rechaza con `last_admin` (SR-D-01).

**Por qué no se pierde el último administrador.** El actor no puede tocar sus propios accesos y, tras el bloqueo, se comprueba que sigue siendo administrador. Por tanto, al confirmar queda al menos él. Dos administradores que se revocan a la vez se serializan: el segundo falla en el paso 4. La propiedad que se protege es más fuerte que no quedarse sin administrador: **un administrador cuya revocación ya está confirmada no puede aplicar ninguna operación**. Con tres administradores (A, B y C), si A revoca a B, B no puede revocar a A aunque quede C. La comprobación del paso 7 solo protege frente a regresiones y no sustituye al paso 4. Las pruebas cubren cada una por separado.

**Consecuencia:** un administrador único necesita a otro para cambiar sus accesos. En local, la semilla aporta el primero. Aprovisionarlo en otros entornos queda fuera de este incremento.

### 5. Reglas contra la autoescalada

- **Asignar el rol R** a la membresía M, con delegación B o sin ella. Por cada permiso P de R:
  - si P es de sociedad, el actor necesita `has_permission(P)`;
  - si P es de delegación, el actor necesita `has_permission(P, b)` en cada delegación b que la asignación cubre: B o, sin delegación, todas las autorizadas a M, activas o inactivas. `has_permission` no tiene en cuenta si la delegación está activa, así que reactivarla no debe ampliar nada (SR-D-08).

  Además, R debe estar activo, M debe estar activa y B, si se indica, autorizada a M. Los triggers vigentes ya comprueban estas dos últimas condiciones.
- **Autorizar la delegación B** a M. Por cada permiso P de delegación incluido en los roles de las asignaciones vigentes de M sin delegación, activos o no, el actor necesita `has_permission(P, B)`. B debe estar activa y M activa. Así, autorizar una delegación nunca concede a M en ella un permiso que el actor no tenga.
- **Revocar** una membresía, una delegación o una asignación no amplía privilegios y solo exige `access.manage`. Reactivar una membresía no restaura asignaciones, así que tampoco los amplía. Sí restaura la visibilidad de las delegaciones que siguen autorizadas.
- **Retirar delegaciones de una membresía revocada** está permitido, como excepción a `inactive_target`. Así, el administrador puede depurarlas antes de reactivar la membresía sin abrir una ventana de visibilidad. La pantalla muestra en las membresías revocadas las delegaciones que se restaurarán (SR-D-08).

Ahora mismo el único permiso es `access.manage`, de sociedad. Las reglas de delegación se prueban con permisos y roles creados por la prueba pgTAP, para que estén verificadas cuando los módulos añadan permisos.

### 6. Idempotencia por estado (aprobada)

Cada función devuelve `applied` o `unchanged`. `unchanged` no escribe nada ni registra evento. Es el caso de una delegación ya autorizada o ya retirada, de un rol ya vigente en el mismo ámbito, de una asignación ya revocada o de una membresía ya activa o ya revocada.

**Estados por operación (SR-R-02).** Las revocaciones nunca se rechazan por un estado inactivo: retirar el acceso tiene que ser posible siempre.

| Operación | `inactive_target` | `unchanged` |
|---|---|---|
| `add_membership` | — (revocada: `membership_revoked`) | Membresía ya activa |
| `reactivate_membership` | — | Membresía ya activa |
| `revoke_membership` | — | Membresía ya revocada |
| `authorize_branch` | Membresía revocada o delegación inactiva | Delegación ya autorizada |
| `remove_branch` | — (también con membresía revocada o delegación inactiva) | Delegación no autorizada |
| `assign_role` | Membresía revocada o rol inactivo | Asignación ya vigente en el mismo ámbito |
| `revoke_assignment` | — (también con membresía revocada o rol inactivo) | Asignación ya revocada |

**Alternativa:** claves de idempotencia enviadas por el formulario, con una tabla de claves usadas. Distinguen dos intenciones iguales separadas en el tiempo, pero añaden estado, caducidad y otra superficie de abuso, y las operaciones de acceso ya son idempotentes por naturaleza.

### 7. Denegaciones en el registro de seguridad (aprobada)

Las funciones rechazan con `raise exception using errcode = '42501'` cuando falta autorización, y con `errcode = '23514'` cuando el estado no es válido. El mensaje es exactamente `atlas.access:<código>`, con un código de un vocabulario cerrado (SR-D-13):

| Código | SQLSTATE | Caso |
|---|---|---|
| `no_context` | 42501 | Sin usuario, sociedad o membresía activa |
| `not_admin` | 42501 | Sin `access.manage` tras el bloqueo |
| `not_found` | 42501 | Destino inexistente o de otra sociedad |
| `self` | 42501 | Destino en la propia membresía |
| `escalation` | 42501 | Permisos que el actor no tiene en el ámbito |
| `no_account` | 23514 | Correo sin usuario de contraseña |
| `membership_revoked` | 23514 | Alta de una membresía revocada |
| `inactive_target` | 23514 | Autorizar o asignar con una membresía revocada, una delegación inactiva o un rol inactivo |
| `branch_not_authorized` | 23514 | Asignación en una delegación no autorizada |
| `last_admin` | 23514 | La comprobación final no encuentra ningún administrador |

El servidor solo acepta la pareja exacta de SQLSTATE y mensaje de esta lista, y trata cualquier otro error como `error`. Nunca reenvía `message`, `detail` ni `hint` al navegador. La transacción se revierte en todos los casos. Después, el manejador registra el evento (SR-D-07):

- **`access.denied`**: los códigos 42501. También `reason: "page"` cuando `/access` responde `notFound()`, `reason: "invalid"` ante una entrada no válida y `reason: "session"` o `reason: "company"` cuando la sesión o la sociedad no son válidas en el manejador.
- **`access.rejected`**: los códigos 23514 salvo `last_admin`.
- **`access.error`**: `last_admin`, con `reason: "last_admin"`, porque indica una regresión o una escritura fuera de las funciones (SR-D-11), y cualquier otro error.

Los campos son `action`, `reason`, `user`, `company`, `target`, `role`, `branch` y `correlationId`. `target` es la membresía o la asignación, y `role` y `branch` los demás identificadores de la acción. Todos son identificadores recibidos que han pasado `parseUuid`, nunca el correo. `action` solo se registra si pertenece a la lista cerrada (si no, `unknown`), y ningún campo del formulario que no haya superado la validación llega al registro (SR-R-04). Si la escritura del registro falla, la respuesta sigue siendo de rechazo. El navegador recibe un mensaje fijo por categoría. `not_found` y los motivos de autorización comparten texto, de modo que un identificador ajeno no se distingue de uno inexistente.

## Auditoría

Tabla `public.access_events`:

| Columna | Tipo y regla |
|---|---|
| `id` | `uuid` por defecto `gen_random_uuid()` |
| `company_id` | `uuid not null`, referencia a `companies` |
| `occurred_at` | `timestamptz not null`, que fija un trigger con `clock_timestamp()`. El bloqueo ya está tomado, así que sigue el orden de los cambios |
| `actor_membership_id` | `uuid not null`, clave compuesta con `company_id` hacia `memberships`. El actor es miembro de la sociedad. |
| `action` | `text not null`, una de estas: `membership.created`, `membership.revoked`, `membership.reactivated`, `branch.authorized`, `branch.removed`, `role.assigned`, `role.revoked` |
| `membership_id` | `uuid not null`, clave compuesta hacia `memberships` |
| `branch_id`, `role_id`, `assignment_id` | `uuid`, claves compuestas cuando corresponden |
| `revoked_assignments` | `integer >= 0`, obligatorio en `membership.revoked` y `branch.removed` y nulo en el resto. La función lo cuenta bajo el bloqueo antes del cambio que dispara la cascada. |
| `correlation_id` | `uuid`, que se toma de `current_setting('app.correlation_id', true)` si es un UUID válido |

Reglas de la tabla:
- No guarda correos ni nombres. El actor se identifica por su membresía en la sociedad, nunca por un valor del cliente.
- Restricciones `CHECK` por acción. `membership.*` no lleva delegación, rol ni asignación. `branch.*` exige `branch_id` y no lleva rol ni asignación. `role.*` exige `role_id` y `assignment_id`, y `branch_id` es el de la asignación.
- Un trigger de inserción, sin privilegios propios porque solo insertan funciones del propietario, con `search_path = pg_catalog, pg_temp` y `EXECUTE` revocado a `public`, comprueba la **pertenencia** y no el estado (SR-R-03): la asignación pertenece a la membresía, al rol y a la delegación registrados, y la asignación está vigente en `role.assigned` y revocada en `role.revoked`. Exige también `company_id = private.active_company_id()` y `actor_membership_id = private.active_membership_id()`, de modo que la propia base garantiza el actor. Las inserciones de prueba como propietario fijan el contexto. La clave `(company_id, assignment_id)` exige añadir `unique (company_id, id)` a `membership_roles`, un cambio aditivo (SR-D-05).
- Unos triggers rechazan `UPDATE`, `DELETE` y `TRUNCATE`, este último también cuando llega en cascada, en el DML ordinario de cualquier rol, incluido el propietario. Frente al propietario o a un superusuario que altere la tabla o sus triggers (`ALTER TABLE … DISABLE TRIGGER`, `DROP`, `session_replication_role`), la protección es organizativa: migraciones revisadas. Una copia externa o encadenada queda para una fase posterior (SR-D-06).
- `authenticated` solo tiene `SELECT`, filtrado por la política del apartado 2.
- Las claves foráneas impiden borrar membresías con eventos, y así conservan la evidencia.
- Las funciones insertan el evento antes de devolver `applied`. Si el `INSERT` falla, la excepción revierte la operación completa.

**Correlación.** `setContextSql` añade `set_config('app.correlation_id', $3, true)` con el identificador que `proxy.ts` fija en cada petición y que sustituye cualquier valor del cliente. Las transacciones que no la reciben la dejan vacía y el evento la guarda como nula.

## Servidor y pantalla

- **Módulo de dominio `src/server/access.ts`, solo de servidor.** Contiene la lista cerrada de acciones (`add_membership`, `revoke_membership`, `reactivate_membership`, `authorize_branch`, `remove_branch`, `assign_role`, `revoke_assignment`) con un esquema por acción que solo lee sus campos e ignora el resto. Nunca lee sociedad ni actor del formulario. Incluye además la validación de entrada sin dependencias nuevas y la llamada parametrizada a cada función. También traduce los errores según la tabla anterior. Los identificadores se validan con `parseUuid`. El correo se recorta y admite como máximo 254 caracteres.
- **Manejador `POST /access/actions`.** Sigue los mismos pasos que los manejadores de sesión:
  1. correlación;
  2. `rejectForeignOrigin`;
  3. sesión validada;
  4. sociedad de la cookie validada en la transacción;
  5. formulario: solo `application/x-www-form-urlencoded`, `Content-Length` de 4 KiB como máximo comprobado antes de leer y lectura del cuerpo con ese mismo límite; si no se cumple, `invalid` sin consultar la base (SR-D-09);
  6. operación, registro de la denegación y redirección 303 a `/access?result=<código>`.

  Quien ya no administra (`not_admin`) vuelve a `/workspace`, porque `/access` le respondería 404.

  El código del resultado sale de un vocabulario fijo (`applied`, `unchanged`, `denied`, `invalid`, `no_account`, `membership_revoked`, `inactive_target`, `branch_not_authorized`, `error`) y la página lo traduce con una tabla cerrada e ignora cualquier otro valor, de modo que nunca refleja texto del cliente. `next.config.ts` añade `/access` y `/access/actions` a la lista de rutas con `Cache-Control: private, no-store`.
- **Página `/access`.** Es un componente de servidor sin JavaScript de cliente y responde con `Cache-Control: private, no-store`. En una sola transacción comprueba la membresía y `has_permission('access.manage')`. Si falla, responde con `notFound()`: un 404 con la misma página que una ruta inexistente. Next.js la entrega en la carga RSC y la completa el navegador, así que el HTML inicial no es idéntico. La página no define título propio para no revelarlo. Si no, lee los miembros con su correo, las delegaciones de la sociedad, los roles, las asignaciones y los 50 eventos más recientes. Cada miembro tiene formularios con sus acciones válidas, y la propia membresía se muestra sin formularios. El formulario de autorizar delegación incluye el aviso de ampliación. Al asignar un rol hay que elegir de forma expresa el rol y el ámbito; toda la sociedad se envía como `company`.
- **`/workspace`.** Muestra el enlace a `/access` si `access.manage` aparece en sus permisos efectivos. Su lista de delegaciones filtra por la membresía propia: con la lectura administrativa, RLS devolvería a un administrador todas las de la sociedad.
- **Registro de seguridad.** Nuevos eventos `access.denied`, `access.rejected` y `access.error`, y los campos `action`, `target`, `role` y `branch` en la lista permitida.

## Pruebas

- **pgTAP `supabase/tests/access-administration.test.sql`.** Usa sus propios datos ficticios, como `authorization.test.sql`, y cubre:
  - cada operación en positivo y en negativo para cada código;
  - destinos de otra sociedad;
  - sin contexto y como `anon`;
  - autoadministración;
  - autoescalada con permisos de delegación de prueba;
  - idempotencia sin evento;
  - evento completo y correlación;
  - fallo inyectado del evento, con un trigger temporal que revierte la operación;
  - inmutabilidad de los eventos, también como propietario;
  - lecturas administrativas y su pérdida tras la revocación;
  - privilegios de `EXECUTE`: concedido a `authenticated` y denegado a `anon` y a `atlas_app` sin `set role`;
  - ausencia de escritura directa;
  - correo con dos cuentas que difieren en mayúsculas, sin confirmar, bloqueada, SSO o eliminada: `no_account` sin filas;
  - rol ADMIN del actor desactivado como `postgres` dentro de la prueba: `not_admin`;
  - `access.manage` solo en una asignación con delegación: no cuenta como administrador;
  - `last_admin` forzado como `postgres`;
  - rechazo dentro de `begin isolation level repeatable read`;
  - autoasignación de un rol ya vigente: `self`;
  - autorización con asignaciones sin delegación de roles inactivos y asignación sin delegación con una delegación autorizada inactiva: `escalation`;
  - retirada de una delegación de una membresía revocada;
  - recuento en cascada de `membership.revoked` y `branch.removed`;
  - eventos mal formados insertados como propietario y rechazados;
  - `list_member_emails` sin filas para quien no es administrador y nunca con correos de otra sociedad;
  - revocaciones sin bloqueo por estados inactivos: retirar una delegación inactiva autorizada y revocar una asignación de un rol inactivo se aplican con evento, y revocar una membresía ya revocada o una asignación de una membresía revocada da `unchanged`;
  - trigger de coherencia: `role.revoked` sobre una asignación revocada se acepta, y un actor distinto del contexto o una asignación de otra membresía se rechazan;
  - `truncate public.companies cascade` rechazado por los triggers de eventos y pertenencia, y `postgres` sin `rolsuper` en `pg_roles`.
- **Concurrencia.** La prueba de integración abre dos conexiones como `atlas_app` con dos administradores de prueba. La primera revoca al segundo y retiene la transacción. La segunda intenta revocar al primero, queda bloqueada, y tras la confirmación recibe exactamente `not_admin`. El caso se repite con tres administradores: tras la confirmación, B recibe `not_admin`, A sigue activo y C también. Para comprobar el filtro previo (SR-R-01), un administrador retiene el bloqueo con una operación abierta y, mientras tanto, un no administrador llama a una función: debe recibir `not_admin` en menos de 1 s, sin esperar a `lock_timeout` ni recibir `error`. Una transacción pgTAP no puede probar esto.
- **HTTP**, en el arnés de `test:session` y en un módulo aparte, `tests/access-scenarios.mjs`, que se invoca con la pila ya arrancada para no duplicar el arranque. Cubre:
  - los escenarios de pantalla;
  - origen ajeno;
  - permiso retirado con el formulario abierto;
  - entrada no válida, cuerpo grande, multipart y campos sobrantes ignorados;
  - `no-store` en `/access` y `/access/actions`;
  - `?result=<script>` sin reflejarse;
  - la correlación del evento igual a la de la petición;
  - la denegación con un identificador de Atlas CL registrada con su `target` y sin ningún «@».
- **Mutaciones en copias desechables.** Cada una de estas debe hacer fallar alguna prueba:
  - sin comprobación de `access.manage`;
  - sin filtro de sociedad en la resolución de destinos;
  - sin regla `self`;
  - sin regla de autoescalada de asignación o de delegación;
  - sin bloqueo;
  - `has_permission` solo antes del bloqueo;
  - sin filtro previo;
  - sin comprobación final;
  - sin comprobación de aislamiento;
  - política administrativa sin filtro de sociedad, y otra sin `has_permission`;
  - `list_member_emails` sin filtro de sociedad o sin `has_permission`;
  - regla de autorización de delegación que ignora los roles inactivos;
  - traducción de errores solo por SQLSTATE;
  - página sin `no-store`;
  - `result` reflejado sin la tabla cerrada;
  - actor del evento que no sale de `active_membership_id()`;
  - evento omitido;
  - correlación tomada del formulario;
  - manejador sin `rejectForeignOrigin`;
  - página sin `notFound()`.

## Risks / Trade-offs

- **Código que elude la RLS.** Siete funciones de escritura y una de lectura `SECURITY DEFINER`. Se mitiga con un único preámbulo común, filtros explícitos, `search_path` con `pg_temp` en último lugar, roles de la aplicación sin privilegio `TEMPORARY`, pruebas entre sociedades por operación y mutaciones.
- **Enumeración de cuentas.** Es un riesgo aceptado (decisión 3) y queda auditado.
- **Contención.** El bloqueo serializa solo la administración de una sociedad. `lock_timeout = 5s` de `atlas_app` limita la espera, y un tiempo agotado se trata como `error`.
- **Datos personales en pantalla.** Los correos solo los ven los administradores, sin caché y sin guardarse en eventos ni en el registro.
- **Ampliación al autorizar delegaciones.** Se avisa en la pantalla y queda limitada por la regla del apartado 5.
- **Unión de roles.** Asignar un rol sin delegación anula la restricción por delegación de otro rol. Es el comportamiento de RBAC ya documentado.
- **Volumen de eventos.** Sin plazo de conservación en este incremento local. Queda registrado para una fase posterior.
- **Administrador único.** No puede cambiar sus accesos (decisión 4).
- **Escrituras fuera de las funciones (SR-D-11).** El bloqueo, el último administrador y la autoescalada solo valen dentro de las funciones. Una migración o una sesión `postgres` que desactive un rol, añada permisos a roles con asignaciones o revoque membresías puede dejar la sociedad sin administrador o ampliar permisos en silencio. Se documenta en SECURITY.md, y la futura gestión de roles deberá reutilizar el mismo preámbulo.
- **Administradores equivalentes (SR-D-14).** Todo administrador puede crear otros y revocar a los demás. Autorizar una delegación da visibilidad de ella aunque no haya asignaciones, así que los módulos deben exigir siempre `has_permission` para sus datos. Se documenta en SECURITY.md.

## Migration Plan

Migración aditiva `20261223000000_access_administration.sql`: políticas, tabla, triggers, funciones y privilegios. Sin cambios en los datos existentes. Para revertir, retirar la migración, la prueba y el código, y ejecutar `npm run db:reset`.

## Open Questions

Ninguna. Resueltas el 26 de diciembre de 2026:
- El propietario aprobó la decisión 6, idempotencia por estado, y la propuesta completa.
- La semilla añade a Atlas ES un rol sin permisos (`CONSULTA`) para la demostración manual.
- Los usuarios ficticios se crean con `email_confirm: true` (`supabase/jobs/create-users.mjs`). La prueba HTTP del alta de Diego lo verifica (SR-R-06).

## Revisión de seguridad del diseño

Primera ronda del 22 de diciembre de 2026: **FAIL**, con 2 Medium, 10 Low y 2 Info. Todos están incorporados al diseño sin cambiar las decisiones aprobadas. Se resolvieron en la segunda ronda.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-D-01 La comprobación final enmascara el orden de bloqueo y permiso | Medium | Código `last_admin`, caso de tres administradores con `not_admin` exacto, mutaciones «permiso solo antes del bloqueo» y «sin comprobación final» |
| SR-D-02 Cuenta por correo no única, sin confirmar o bloqueada | Medium | Exactamente una cuenta confirmada y sin bloqueo, longitud validada en la base, afirmación de unicidad corregida, pruebas por caso |
| SR-D-03 Dependencia de READ COMMITTED | Low | Comprobación del aislamiento en el preámbulo, con prueba y mutación |
| SR-D-04 Bloqueo tomado por no administradores | Low | Filtro previo de permiso antes del bloqueo, comprobado con el bloqueo retenido por otra conexión |
| SR-D-05 Integridad estructural de los eventos | Low | `unique` en `membership_roles`, `CHECK` por acción, trigger de coherencia y recuento en `branch.removed` |
| SR-D-06 La inmutabilidad promete demasiado | Low | Limitada a DML ordinario en la especificación; protección organizativa documentada |
| SR-D-07 Registro de denegaciones incompleto | Low | Campo `target`, denegaciones previas a la base, categoría `access.rejected` |
| SR-D-08 Reactivación con delegaciones e inactivas en la regla | Low | Retirada permitida sobre membresías revocadas; delegaciones inactivas incluidas en la regla |
| SR-D-09 Formulario, campos y `no-store` | Low | Tipo de contenido, límite de 4 KiB, esquema por acción, `no-store` explícito |
| SR-D-10 Orden de las comprobaciones | Low | Orden fijo con `self` antes de `unchanged` |
| SR-D-11 Escrituras fuera de las funciones | Low | Riesgo documentado |
| SR-D-12 Huecos de pruebas y mutaciones | Low | Casos y mutaciones añadidos |
| SR-D-13 Códigos sin espacio de nombres | Info | Prefijo `atlas.access:` y pareja exacta de SQLSTATE y mensaje |
| SR-D-14 Administradores equivalentes | Info | Documentado |

Segunda ronda del 22 de diciembre de 2026: **PASS** del diseño. Las 14 resoluciones cierran sus hallazgos. Hay 4 Low y 2 Info nuevos, también incorporados. Los puntos que quedaban por verificar (instantánea por expresión, `TRUNCATE` en cascada, `postgres` sin superusuario y SR-R-06) pasan a ser pruebas obligatorias.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-R-01 Filtro previo no observable y sin mutación | Low | Prueba con el bloqueo retenido y respuesta en menos de 1 s; mutación «sin filtro previo» |
| SR-R-02 Estados que bloquean revocaciones | Low | Tabla de estados por operación; las revocaciones nunca se rechazan por inactividad |
| SR-R-03 Trigger de coherencia | Low | Comprueba pertenencia y no estado, actor y sociedad del contexto, sin privilegios propios |
| SR-R-04 Campos de las denegaciones | Low | Campos `target`, `role` y `branch`; `action` de la lista o `unknown`; `last_admin` como `access.error` |
| SR-R-05 Requisitos y escenarios | Info | Texto normativo alineado |
| SR-R-06 Correos confirmados en la semilla | Info | Cuestión abierta que se verifica al implementar |

## Revisión de la implementación

Primera ronda del 26 de diciembre de 2026. QA: **PASS** funcional, con 1 Medium y 7 Low. Seguridad: **FAIL**, con 1 Medium, 1 Low y 3 Info.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SEC-I-01 Tipos sombreados desde `pg_temp` en funciones `SECURITY DEFINER`, también anteriores a este cambio | Medium | Sin privilegio `TEMPORARY` para `public` y `pg_temp` al final del `search_path` en todas las funciones de `private`. Prueba `shadowing.test.sql` |
| SEC-I-02 El instante del evento podía invertir el orden de los cambios | Low | `clock_timestamp()` tras el bloqueo, con prueba de dos conexiones |
| SEC-I-03, QA-07 Carácter nulo en el correo | Info, Low | Los caracteres de control son entrada no válida |
| SEC-I-04 Privilegios de `service_role` sobre los eventos | Info | Retirados, con prueba |
| SEC-I-05 Contención del pool compartido | Info | Condición previa al despliegue en `SECURITY.md` |
| QA-01 Rol y ámbito preseleccionados | Medium | Elección expresa y aviso sobre los permisos de sociedad |
| QA-02 Un formulario abierto en una sociedad da el alta en otra | Low | Aplazado por el propietario a un cambio propio: rechazo y aviso cuando la sociedad mostrada no es la activa |
| QA-03 Botones repetidos sin nombre distinguible | Low | Texto para lectores de pantalla |
| QA-04 404 tras perder el permiso | Low | Redirección a `/workspace` |
| QA-05 Reglas del SQL sin prueba | Low | Casos con asignaciones ya revocadas |
| QA-06 Correlación y fallo del registro sin prueba | Low | Correlación comparada con la que recibe la base; un fallo del registro no altera la respuesta |
| QA-08 Documentación desactualizada | Low | Corregida |

Segunda ronda del 26 de diciembre de 2026: **PASS** de seguridad y **PASS** funcional de QA. Hallazgos nuevos, ninguno bloqueante:

| Hallazgo | Severidad | Resolución |
|---|---|---|
| QA-09 Dos botones «Revocar» del mismo rol con igual nombre | Low | El nombre incluye el ámbito, con prueba |
| QA-10, SEC-I-06 Pérdida del registro de seguridad si falla la salida del proceso | Info | Condición previa al despliegue en `SECURITY.md` |
| QA-11 Entradas no válidas que la especificación no citaba | Info | Escenario «Entrada no válida» completado |

Revisión final del 30 de diciembre de 2026, limitada a las correcciones de QA-09 y QA-11 y a la publicación: **PASS** de seguridad y de QA. Ningún hallazgo bloqueante:

| Hallazgo | Severidad | Resolución |
|---|---|---|
| QA-12, QA-13 Textos inexactos sobre QA-02 y SR-D-04 | Low | Corregidos |
| QA-14, SEC-F-02 Espacios de control en los extremos del correo | Info | Se recortan antes de validar. Escenario precisado |
| QA-15 Huecos menores de prueba: nombre «toda la sociedad», correo de 254 caracteres e identificador mal formado en cinco acciones | Info | Comportamiento comprobado por QA. Pruebas permanentes pendientes |
| QA-16, SEC-F-01 Aviso moderado de `minimatch`, solo en desarrollo | Low | Ajeno a este cambio. Actualización en una rama propia |
