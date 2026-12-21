# Design

## Context

La [base multiempresa](../../../../supabase/migrations/20261220000000_tenancy_foundation.sql) fija en cada transacción el usuario (`request.jwt.claims`) y la sociedad activa (`app.company_id`), y resuelve la membresía activa con `private.active_membership_id()`. Las delegaciones autorizadas están en `membership_branches`. Falta expresar qué acciones permite cada membresía. El [ADR 0004](../../../../docs/adr/0004-authorization-model.md) exige evaluar juntos rol, acción, membresía, sociedad, delegación y estado, y la [guía de seguridad](../../../../docs/SECURITY.md#fronteras-de-confianza) pide roles configurables por sociedad, denegar por defecto y no combinar privilegios de ámbitos distintos.

## Goals / Non-Goals

**Objetivos.** Modelo de roles y permisos con integridad entre sociedades, evaluación única en la base de datos que usen las políticas de los módulos, lectura propia de roles y pruebas pgTAP de los escenarios de la matriz de acceso que no dependen de módulos de negocio.

**Fuera de alcance.** Escritura desde la aplicación, visibilidad administrativa de membresías ajenas, auditoría, Supabase Auth, sesión en Next.js e interfaz.

## Decisions

### Catálogo de permisos

`permissions(code, scope, description)`: catálogo global, sin `company_id`, poblado solo por migraciones. `code` sigue el patrón `dominio.acción` (`^[a-z][a-z_]*(\.[a-z][a-z_]*)+$`) y `scope` es `company` o `branch`. Esta migración incorpora `access.manage` (ámbito sociedad), que usará el incremento de administración. Cada módulo añadirá los suyos, por ejemplo `customers.read` y `customers.write` de ámbito delegación con el hito 3.

Alternativa descartada: permisos configurables por sociedad. Un permiso solo tiene sentido si el código lo comprueba, así que crearlo desde la interfaz no concede nada y abre errores de configuración.

### Roles y sus permisos

`roles(id, company_id, code, name, is_active)`, con códigos únicos por sociedad y la clave `(company_id, id)` como destino de claves compuestas. `role_permissions(company_id, role_id, permission_code)` referencia `(company_id, role_id)` y el catálogo. Desactivar un rol retira sus permisos a todos sus titulares sin tocar asignaciones.

### Asignación (punto abierto del ADR 0004)

`membership_roles(id, company_id, membership_id, role_id, branch_id, created_at, revoked_at)`:

- `branch_id` nulo: el rol se aplica a la sociedad y a todas las delegaciones autorizadas a la membresía, incluidas las que se autoricen después.
- `branch_id` informado: solo a esa delegación, y nunca concede permisos de ámbito sociedad.
- Claves compuestas `(company_id, membership_id)`, `(company_id, role_id)` y `(company_id, branch_id)` impiden mezclar sociedades.
- La revocación fija `revoked_at`, sin borrar. Un índice único parcial `NULLS NOT DISTINCT` sobre `(membership_id, role_id, branch_id)` con `revoked_at` nulo impide duplicar una asignación vigente y permite volver a asignarla tras revocar. `revoked_at` no puede ser anterior a `created_at`.
- Una asignación es evidencia: un trigger rechaza su borrado y cualquier modificación salvo pasar de vigente a revocada, y fija él mismo la fecha de revocación (SR-D-02, SR-I-04).
- Una asignación nace vigente, con `created_at` de la base, en una membresía activa y, si tiene delegación, en una delegación autorizada a la membresía. Un trigger `BEFORE` sin privilegios fija la fecha y rechaza `revoked_at`. Un trigger `AFTER` `SECURITY DEFINER` comprueba membresía y delegación con `FOR SHARE`, de modo que una revocación o retirada concurrente espera y su trigger revoca también la asignación nueva (SR-I-03). Al ser `AFTER`, se ejecuta tras las claves foráneas y el `WITH CHECK` de RLS y no revela si existe una membresía de otra sociedad (SR-V-01).
- No hay clave foránea hacia `membership_branches`: retirar la autorización de una delegación debe seguir siendo posible aunque existan asignaciones históricas en ella. La evaluación exige además que la delegación siga autorizada.

**Revocación duradera (SR-D-01).** Dos triggers garantizan en la propia base que volver a autorizar o reactivar no restaura roles anteriores:

- Al borrar una fila de `membership_branches`, se revocan en la misma transacción las asignaciones vigentes de esa membresía en esa delegación.
- Al pasar una membresía de `active` a `revoked`, se revocan todas sus asignaciones vigentes.
- `membership_branches` no admite `UPDATE`: cambiar una autorización es retirarla y crear otra, para que la retirada revoque (SR-I-01).
- `memberships` no admite cambiar `id`, `company_id`, `user_id` ni `created_at`, que transferirían delegaciones y roles a otro usuario (SR-I-05).
- `memberships`, `membership_branches` y `membership_roles` rechazan `TRUNCATE`, que no dispara triggers de fila (SR-I-02).

El propietario `postgres` puede desactivar triggers con `session_replication_role`. No es una escalada: la protección frente al propietario es organizativa y consiste en no usarlo en el flujo ordinario (SR-I-06).

Son `SECURITY DEFINER` para que la revocación se aplique aunque quien retira el acceso no pueda modificar `membership_roles`. Una asignación sin delegación sigue cubriendo las delegaciones que se autoricen después: es su propósito, y la interfaz de administración deberá advertirlo.

Alternativas:

- **Rol por membresía, sin delegación.** No expresa «editar en Madrid y solo leer en Barcelona».
- **Rol siempre por delegación.** No tiene dónde colocar los permisos de sociedad y obliga a repetir asignaciones por cada delegación.
- **Ámbito en el rol en lugar de en la asignación.** Duplica roles idénticos por delegación.

Los permisos de una membresía en una delegación son la unión de los roles vigentes que la cubren en la misma sociedad. Nunca se combinan con los de otra sociedad, que es el sentido de la regla de no combinar ámbitos.

### Evaluación

`private.has_permission(p_permission text, p_branch_id uuid default null) returns boolean`, `STABLE`, `SECURITY DEFINER`, `search_path` vacío, `EXECUTE` solo para `authenticated`. No recibe usuario ni sociedad: los toma del contexto de la transacción. Devuelve `true` solo si:

1. `private.active_membership_id()` no es nulo, lo que exige usuario válido, sociedad activa y membresía activa.
2. El permiso existe en el catálogo.
3. Ámbito sociedad: `p_branch_id` es nulo y hay una asignación vigente sin delegación de un rol activo de la sociedad activa con el permiso.
4. Ámbito delegación: `p_branch_id` no es nulo, la delegación pertenece a la sociedad activa y figura en `membership_branches` de la membresía activa, y hay una asignación vigente de un rol activo con el permiso cuya delegación es nula o igual a la indicada.

En cualquier otro caso devuelve `false`, nunca nulo ni error, para que una política o el servidor no confundan una duda con un permiso. `SECURITY DEFINER` evita depender de la visibilidad que RLS da al propio usuario y solo responde sobre él, así que no filtra información ajena más allá de lo que ya puede comprobar sobre sí mismo.

No consulta `branches.is_active`: leer el historial de una delegación inactiva debe seguir siendo posible. Cada módulo decidirá si permite operaciones nuevas en ella.

### RLS y privilegios

Se revocan todos los privilegios de las cuatro tablas a `anon` y `authenticated` y se concede solo `SELECT` a `authenticated`. Políticas:

- `permissions`: visible con membresía activa en la sociedad activa. No es información sensible, pero no hace falta mostrarla sin contexto.
- `membership_roles`: asignaciones efectivas de la membresía activa, con la misma definición que la evaluación: vigentes, de un rol activo y, si tienen delegación, en una delegación aún autorizada (SR-D-04). Las calcula `private.own_assignment_ids()` (`SECURITY DEFINER`), que evita la recursión entre políticas.
- `roles`: roles de la sociedad activa con una asignación efectiva, mediante `private.own_role_ids()`.
- `role_permissions`: filas de esos mismos roles.

La visibilidad completa para quien tenga `access.manage` llegará con el incremento de administración, junto con las escrituras, para revisarlas a la vez.

### Requisitos de las funciones (SR-D-05)

- `has_permission`, `own_assignment_ids` y `own_role_ids` en `LANGUAGE sql`, `STABLE`, no `STRICT`. `has_permission` termina en `coalesce(..., false)`.
- `search_path` vacío y todos los nombres calificados (`public.`, `private.`). `GREATEST` es sintaxis de SQL, no una función del catálogo.
- Propietario `postgres`, sin `FORCE ROW LEVEL SECURITY`. `revoke all ... from public` y `grant execute ... to authenticated` explícitos. Las funciones de trigger no se conceden a nadie.
- La prueba exige por catálogo que toda función `SECURITY DEFINER` de `public` y `private` fije `search_path` vacío, que no haya ninguna en `public` y que `has_permission` sea `STABLE`, no `STRICT` y booleana. Las denegaciones se comprueban con `is(..., false)` para distinguir un NULL.

### Contrato para los módulos (SR-D-03)

La función solo protege si cada módulo la usa en la RLS de la propia sentencia. Reglas para las tablas con delegación:

- `company_id` y `branch_id` no nulos y clave foránea `(company_id, branch_id)` hacia `branches (company_id, id)`.
- Lectura: `company_id = (select private.active_company_id()) and private.has_permission('<módulo>.read', branch_id)`. Una delegación autorizada ya no equivale a permiso de lectura.
- `INSERT` y `UPDATE` con `WITH CHECK` además de `USING`, para que mover un registro a otra delegación exija el permiso en la de destino.
- Las escrituras nuevas en delegaciones inactivas se rechazan explícitamente en cada módulo.
- Una comprobación previa en el servidor no sustituye a la RLS de la sentencia que escribe.

[DATABASE.md](../../../../docs/DATABASE.md#roles-y-permisos) incluye el patrón de referencia. La regresión de movimiento entre delegaciones corresponde al hito 3.

### Requisitos adicionales para el adaptador del servidor (SR-D-08)

Además de los del [cambio anterior](../2026-12-21-add-tenancy-foundation/design.md#requisitos-para-el-adaptador-del-servidor): transacciones cortas en `READ COMMITTED`, de modo que una revocación se aplique en la siguiente sentencia. Una transacción `REPEATABLE READ` o una decisión tomada antes de escribir conservarían el permiso anterior.

### Semilla

Un rol `ADMIN` («Administración») activo con `access.manage` en cada sociedad ficticia, sin asignaciones porque no hay usuarios.

### Pruebas

`supabase/tests/authorization.test.sql` con la misma estructura que `tenancy.test.sql`: transacción revertida, usuarios ficticios, cambio a `authenticated` y contexto con `set_config(..., true)`. Usa permisos de prueba `test.read` y `test.write` de ámbito delegación creados dentro de la transacción, sin incorporarlos al catálogo. 122 aserciones.

| Caso | Resultado |
|---|---|
| Ana: rol de edición en Madrid, rol de lectura en Barcelona | Edita en Madrid, lee en ambas, no edita en Barcelona |
| Bruno: rol sin delegación en Atlas ES con `access.manage` y lectura, y rol sin delegación en Atlas CL con todo | Con Atlas ES activa: `access.manage`, lectura en Madrid y Barcelona, sin escritura en Madrid ni nada en Santiago o Valencia. Con Atlas CL activa: lo contrario |
| Rol con `access.manage` asignado a una delegación | No concede `access.manage` |
| Permiso de sociedad que se tiene, pedido con delegación; permiso de delegación sin ella | `false` |
| Delegación de otra sociedad, inexistente o no autorizada; sociedad ajena, sin contexto o no válida; reclamaciones ausentes o no válidas; permiso desconocido, en mayúsculas o nulo | `false`, nunca NULL |
| Asignación sin delegación y delegación autorizada después | La cubre |
| Permiso añadido o retirado de un rol; rol desactivado y reactivado, con ámbito delegación y sociedad | Efecto en la siguiente evaluación |
| Asignación revocada y nueva asignación | Deniega; la nueva concede |
| Retirar y volver a autorizar una delegación | Revoca la asignación de esa membresía en esa delegación, no la de otras delegaciones ni la de otra membresía en la misma; no se restaura |
| Revocar y reactivar una membresía | Revoca todas sus asignaciones; no se restauran |
| Des-revocar, cambiar membresía, delegación o rol aunque se revoque a la vez, cambiar la fecha de revocación o borrar una asignación | Rechazo 23514. Revocar con otra fecha fija la de la base |
| Asignación en membresía revocada, en delegación no autorizada o ya revocada; `created_at` indicado | Rechazo 23514; la base fija `created_at` |
| `UPDATE` de `membership_branches`, cambio de usuario o de sociedad de una membresía, `TRUNCATE` como propietario de las tres tablas | Rechazo 23514 con el mensaje de la tabla afectada |
| Rol de otra sociedad en una asignación o permiso de rol; `company_id` nulo en un permiso de rol; permiso inexistente | Rechazo 23503 o 23502 |
| Delegación o sociedad de otra sociedad, o `company_id` nulo en una asignación | Rechazo 23503 o 23502. Las tres claves compuestas, `NOT NULL`, la comprobación de fechas y el orden de los triggers de alta se comprueban además por catálogo |
| Asignación vigente duplicada con y sin delegación; código de rol repetido | Rechazo 23505; el mismo código en otra sociedad se acepta |
| Formatos de código de rol y de permiso; ámbito desconocido | Rechazo 23514 |
| Borrar rol con asignaciones y sin permisos, rol con permisos y sin asignaciones, o membresía con asignaciones y sin delegaciones | Rechazo 23503 |
| Lectura como Ana | Solo sus roles efectivos, sus permisos y sus asignaciones efectivas |
| Lectura de Bruno en Atlas CL; sin sociedad activa; membresía revocada; sin membresía | Solo lo de Atlas CL; nada; nada; nada |
| Escritura, `TRUNCATE` y `FOR UPDATE` como Bruno, que administra Atlas ES | Permiso denegado: no puede asignarse roles ni ampliar los suyos |
| `anon` | Sin lectura ni ejecución de las tres funciones |
| Catálogo de funciones | `SECURITY DEFINER` con `search_path` vacío, ninguna en `public`, `has_permission` `STABLE`, no `STRICT` y booleana |

Las comprobaciones genéricas de catálogo de `tenancy.test.sql` ya recorren todas las tablas y funciones de `public` y `private`, así que también cubren las nuevas.

## Risks / Trade-offs

- **Autoescalada y administración (SR-D-09).** El incremento de administración deberá impedir que quien tenga `access.manage` se asigne roles a sí mismo o conceda permisos que no tiene, evitar perder el último administrador, auditar altas y revocaciones (D12) y advertir que autorizar una delegación amplía las asignaciones sin delegación.

- **Unión de roles.** Asignar un rol amplio sin delegación anula la intención de uno restringido por delegación. Es el comportamiento esperado en RBAC y se documenta para quien administre.
- **Rendimiento.** La función se evalúa por fila si una política la usa con columnas de la fila. Los módulos deberán envolverla en subconsultas cuando el argumento sea constante y medir con volumen. Índices en asignaciones vigentes por membresía y en permisos por rol.
- **Catálogo en migraciones.** Renombrar un permiso exige migrar las filas de `role_permissions`. Se acepta a cambio de que el código sea la fuente de verdad.
- **Sin escritura.** Hasta el incremento de administración, las asignaciones solo se crean con migraciones o como `postgres` en local.

## Migration Plan

Migración aditiva sobre la base local. Para revertir, retirar la migración, la ampliación de la semilla y la prueba, y ejecutar `npm run db:reset`.

## Revisión previa de seguridad

`security_reviewer` revisó el diseño el 21 de diciembre de 2026 con un prototipo propio en un proyecto Compose desechable. Veredicto: FAIL por tres riesgos Medium en controles obligatorios, sin Critical ni High. Resolución:

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-D-01 Reautorizar una delegación o reactivar una membresía resucitaba roles | Medium | Triggers de revocación duradera y pruebas de retirada, reautorización, revocación y reactivación |
| SR-D-02 Asignaciones mutables: des-revocar o cambiar de delegación | Medium | Trigger de guardia que rechaza borrados y cualquier cambio salvo revocar, con pruebas |
| SR-D-03 Sin contrato de uso de la función por los módulos | Medium | Sección «Contrato para los módulos» y patrón en DATABASE.md. Regresión en el hito 3 |
| SR-D-04 La lectura propia no coincidía con la autoridad efectiva | Low | `own_assignment_ids()` con la misma definición que la evaluación, y prueba con rol inactivo y delegación no autorizada |
| SR-D-05 Endurecimiento de funciones sin fijar; NULL frente a false | Low | Requisitos de las funciones, comprobaciones de catálogo y negativos con `is(..., false)` |
| SR-D-06 Restricciones ausentes | Low | `revoked_at >= created_at`, formatos y `NOT NULL` con pruebas. Tras SR-I-03 los triggers impiden llegar a la comprobación de fechas, que se verifica por catálogo |
| SR-D-07 Huecos en el plan de pruebas | Low | Casos añadidos: simétrico entre sociedades, delegación inexistente, mayúsculas, cambios de rol, autoescalada, `FOR UPDATE`, `TRUNCATE` y mutaciones |
| SR-D-08 Revocación y nivel de aislamiento | Info | Requisito adicional para el adaptador |
| SR-D-09 Riesgos del incremento de administración | Info | Registrados en riesgos |

## Revisión de la implementación

Revisiones en paralelo del 21 de diciembre de 2026. Ambas ejecutaron `test:db` en proyectos Compose propios y retiraron sus recursos.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-I-01 Un `UPDATE` de `membership_branches` eludía la revocación duradera | Medium | Trigger que rechaza el `UPDATE`, con prueba |
| SR-I-02 `TRUNCATE` eludía los triggers de fila | Low | Triggers `BEFORE TRUNCATE` en las tres tablas, con pruebas como propietario |
| SR-I-03 Asignaciones latentes en membresías revocadas o delegaciones no autorizadas, incluso por concurrencia | Low | Trigger de alta con bloqueo `FOR SHARE`, con pruebas. La variante concurrente se razona por el bloqueo y no tiene prueba automática |
| SR-I-04 Fecha de revocación libre | Low | La guardia fija la fecha y el alta fija `created_at`, con pruebas |
| SR-I-05 `memberships.user_id` mutable | Low | Trigger de identidad inmutable, con prueba |
| SR-I-06 El propietario puede desactivar triggers | Info | Documentado |
| QA-01 La prueba de permiso de sociedad con delegación no podía fallar | Medium | Caso con Bruno, que tiene `access.manage` |
| QA-02 Sin prueba de cambio de membresía de una asignación | Medium | Prueba añadida. Las de cambio de membresía, delegación y rol revocan a la vez, porque si no la guardia rechazaba por no revocar y la comparación no se ejercía |
| QA-03 Sin prueba de que retirar una delegación respeta otras membresías | Medium | Asignación de Bruno en Barcelona que sigue vigente |
| QA-04 «Rol con asignaciones» fallaba por la clave de permisos | Low | Rol sin permisos con asignación |
| QA-05 Mutaciones no reproducibles | Low | Lista completa en tasks.md |
| QA-06 Incoherencias menores | Low | Tarea 2.2 corregida. El cambio de estado del hito 1 y del primer incremento del hito 2 en la hoja de ruta refleja la integración de las PR #4 y #5 y se mencionará en la PR |

### Verificación final

QA y seguridad emitieron PASS el 21 de diciembre de 2026. Seguridad reprodujo la concurrencia de SR-I-03 con dos sesiones en los cuatro órdenes posibles, sin interbloqueos. Los hallazgos Low de esa verificación se cerraron en la misma rama:

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-V-01 El trigger de alta con privilegios se ejecutaba antes de RLS y revelaba membresías de otra sociedad | Low | Trigger dividido en `BEFORE` sin privilegios y `AFTER` `SECURITY DEFINER`, comprobado por catálogo |
| QA-V-01 La prueba de `TRUNCATE` de `memberships` pasaba por el trigger de otra tabla | Low | Las pruebas de `TRUNCATE` exigen el mensaje de cada tabla |
| QA-V-02 Sin prueba de cambio de sociedad de una membresía | Low | Prueba añadida y escenario ampliado |
| QA-V-03 La comprobación de fechas ya no tenía prueba alcanzable | Low | Comprobación por catálogo |
| QA-V-04 `FOR SHARE` sin prueba automática | Info | Verificado a mano por ambos revisores. Pendiente de un arnés con dos sesiones |
