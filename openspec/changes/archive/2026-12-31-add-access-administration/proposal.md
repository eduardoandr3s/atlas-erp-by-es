# Proposal

## Why

El [hito 2](../../../../docs/ROADMAP.md) se cierra cuando un administrador puede otorgar acceso limitado a una sociedad y sus delegaciones, y revocarlo, con evidencia auditable. La [base multiempresa](../../../specs/tenancy-foundation/spec.md), la [autorización contextual](../../../specs/contextual-authorization/spec.md) y la [sesión autenticada](../../../specs/authenticated-session/spec.md) ya aíslan los datos, evalúan permisos y llevan una identidad validada hasta PostgreSQL. Sin embargo, las membresías, las delegaciones autorizadas y las asignaciones de rol solo pueden crearse con migraciones o como `postgres` en local. El permiso `access.manage` existe, pero no habilita ninguna operación.

Este incremento convierte ese permiso en operaciones reales desde la aplicación. Además, implementa por primera vez la [auditoría híbrida](../../../../docs/adr/0011-audit-strategy.md) (D12): un evento de negocio en la misma transacción por cada cambio confirmado y una vía independiente para las denegaciones. Resuelve los riesgos que la revisión de seguridad dejó registrados para este incremento ([SR-D-09](../2026-12-21-add-contextual-authorization/design.md#risks--trade-offs)): autoescalada, pérdida del último administrador, auditoría de altas y revocaciones, y ampliación implícita al autorizar una delegación.

## What Changes

- **Operaciones de administración en la base.** Funciones de PostgreSQL para administrar los accesos de la sociedad activa. Cada una exige `access.manage`, toma el actor y la sociedad del contexto de la transacción y comprueba que los identificadores recibidos pertenecen a la sociedad activa:
  - dar de alta la membresía de un usuario que ya existe en Auth, identificado por su correo;
  - revocar o reactivar una membresía;
  - autorizar o retirar una delegación a una membresía;
  - asignar o revocar un rol existente, para toda la sociedad o para una delegación.
- **Reglas contra la autoescalada.**
  - Nadie administra su propia membresía, sus delegaciones ni sus roles.
  - Solo se asigna un rol si quien asigna tiene todos sus permisos en el mismo ámbito o en uno más amplio.
  - Solo se autoriza una delegación si quien autoriza tiene en ella los permisos de delegación que la membresía destinataria ganaría por sus asignaciones sin delegación.
  - Las operaciones de una sociedad se serializan, de modo que siempre queda al menos un administrador.
- **Lectura administrativa.** Quien tenga `access.manage` en la sociedad activa puede consultar sus membresías, delegaciones autorizadas, roles, asignaciones y el correo de cada miembro. El resto de usuarios sigue viendo solo lo propio.
- **Auditoría de negocio.** Tabla de eventos de acceso de solo inserción. Se escribe en la misma transacción que el cambio, con acción, actor, sociedad, membresía, delegación, rol, instante UTC y correlación de la petición. Solo la leen los administradores de la sociedad. Una operación que no cambia el estado no genera evento, así que un reintento idéntico no lo duplica.
- **Denegaciones.** Un intento rechazado revierte la transacción y el servidor lo registra después como evento de seguridad, con el registro estructurado ya existente. La reversión no borra la evidencia y un fallo del registro no autoriza nada.
- **Pantalla de administración.** La ruta `/access` está protegida y no usa JavaScript de cliente. Muestra los miembros de la sociedad activa con sus delegaciones y roles, los formularios de cada operación y los últimos eventos de auditoría. Avisa de que autorizar una delegación amplía las asignaciones sin delegación. Cada formulario envía a un manejador del servidor que valida la sesión, el origen y la sociedad activa. `/workspace` enlaza a la pantalla solo para quien tiene el permiso.
- **Pruebas.** pgTAP de las funciones, las políticas y la auditoría, con casos positivos y negativos entre sociedades, autoescalada, último administrador e idempotencia. Pruebas HTTP con la aplicación, Auth y la base reales en el mismo arnés que la sesión.

## Capabilities

### New Capabilities

- `access-administration` — Administración de membresías, delegaciones autorizadas y asignaciones de rol por quien tenga `access.manage` en la sociedad activa, con reglas contra la autoescalada y auditoría de cambios y denegaciones.

### Modified Capabilities

- `tenancy-foundation` — El requisito «Lectura aislada por sociedad y delegación» admite la lectura administrativa de las membresías y delegaciones autorizadas de la sociedad activa.
- `contextual-authorization` — El requisito «Lectura propia de roles» admite la lectura administrativa de los roles, permisos de rol y asignaciones de la sociedad activa. La «Revocación duradera» no cambia: las nuevas operaciones la usan.
- `quality-pipeline` — La verificación de la sesión incluye la administración de accesos.

Los escenarios de «Escritura directa» se mantienen: `authenticated` sigue sin privilegios de escritura sobre esas tablas y solo escribe a través de las funciones.

## Impact

- Nueva migración con políticas de lectura administrativa, la tabla de auditoría, las funciones de administración y sus privilegios. Nueva prueba pgTAP.
- Semilla: Bruno es el administrador de Atlas ES y administra a Ana, a Carla (revocada) y a Diego (sin membresía). Se añade a Atlas ES un rol sin permisos para probar las asignaciones.
- Servidor: correlación de la petición en el contexto transaccional, nuevos eventos de seguridad, manejadores de cada operación, la pantalla `/access` y el enlace desde `/workspace`.
- Pruebas HTTP ampliadas en el arnés de `test:session`. Sin pasos nuevos en `quality.yml`.
- Sin dependencias nuevas.
- Documentación: README, ARCHITECTURE, DATABASE, SECURITY, ADR 0004 y 0011 (estado de implementación) y la hoja de ruta.

**Exclusiones.**
- Crear, editar o desactivar roles y sus permisos. El único permiso del catálogo es `access.manage`: la gestión de roles llegará con los primeros módulos que añadan permisos.
- Crear usuarios en Auth, invitaciones, recuperación de contraseña y cualquier correo saliente.
- Crear sociedades o delegaciones, y aprovisionar el primer administrador fuera del entorno local.
- Tabla de denegaciones en la base, plazos de conservación, alertas y exportación de la auditoría.
- Navegación completa y menú por permisos, que corresponden a `add-contextual-navigation`, junto con Playwright.
- Despliegue.

**Decisiones del propietario.** El propietario aprobó las decisiones 1 a 5 el 22 de diciembre de 2026, y la 6 y la propuesta completa el 26 de diciembre de 2026. Las alternativas se detallan en el [diseño](design.md).

1. **Escrituras mediante funciones.** Las escrituras pasan por funciones `SECURITY DEFINER` con comprobaciones explícitas, en lugar de conceder `INSERT`/`UPDATE` a `authenticated` con políticas `WITH CHECK`. Las invariantes afectan a varias tablas (autoescalada, último administrador, auditoría en la misma transacción) y deben comprobarse con un bloqueo por sociedad.
2. **Lecturas mediante RLS.** La lectura administrativa se resuelve con políticas RLS basadas en `private.has_permission('access.manage')`, coherentes con la guía de `SECURITY.md`. Esto modifica dos requisitos vigentes.
3. **Alta por correo.** El alta busca por correo a un usuario que ya existe en Auth. Riesgo aceptado: un administrador puede averiguar si un correo tiene cuenta en el sistema, lo que se considera admisible en un ERP interno del grupo. La operación queda auditada y limitada a quien tiene `access.manage`.
4. **Sin autoadministración.** Prohibirla garantiza que el actor siga siendo administrador tras cada operación. Como consecuencia, un administrador único necesita a otro para cambiar sus propios accesos.
5. **Denegaciones en el registro de seguridad.** En este incremento local, las denegaciones se registran en el registro estructurado de seguridad y no en una tabla de la base. Así no hace falta una segunda conexión para escribir fuera de la transacción revertida.
6. **Idempotencia por estado.** Una operación que ya está en el estado pedido termina sin cambios ni evento, en lugar de usar claves de idempotencia enviadas por el formulario.
