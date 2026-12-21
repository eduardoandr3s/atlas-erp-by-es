# Proposal

## Why

El [hito 2](../../../../docs/ROADMAP.md) exige que un administrador conceda acceso limitado a una sociedad y a sus delegaciones. La [base multiempresa](../../../../supabase/migrations/20261220000000_tenancy_foundation.sql) ya expresa quién pertenece a qué sociedad y qué delegaciones ve, pero no qué puede hacer en cada una. El [ADR 0004](../../../../docs/adr/0004-authorization-model.md) (D11) decide evaluar juntos rol configurable, acción, membresía, sociedad, delegación y estado, y deja abierta la granularidad de asignación de roles. La [guía de seguridad](../../../../docs/SECURITY.md#matriz-de-acceso) exige, por ejemplo, poder editar en Madrid y solo leer en Barcelona.

Este incremento añade ese modelo en la base de datos y una función de evaluación que usarán las políticas de los módulos y el servidor, antes de permitir cualquier escritura. Sigue sin interfaz.

## What Changes

- Catálogo de permisos `permissions`, definido por las migraciones y no editable por las sociedades. Cada permiso tiene ámbito de sociedad o de delegación. Esta migración incorpora `access.manage`, de ámbito sociedad. Cada módulo añadirá sus permisos en su propia migración.
- Roles configurables por sociedad (`roles`, con estado activo) y sus permisos (`role_permissions`).
- Asignaciones de rol a membresías (`membership_roles`), con delegación opcional: sin delegación el rol se aplica a toda la sociedad y a todas las delegaciones autorizadas de la membresía; con delegación, solo a esa delegación. La revocación se expresa con fecha, sin borrar filas.
- Función `private.has_permission(permiso, delegación)`, que responde solo sobre el usuario y la sociedad activa de la transacción y deniega ante cualquier duda.
- RLS de solo lectura: cada usuario ve el catálogo y únicamente sus propios roles y asignaciones vigentes en la sociedad activa. Sin escritura para `anon` ni `authenticated`.
- Semilla con un rol de administración ficticio por sociedad, sin usuarios. Pruebas pgTAP del modelo y de la evaluación.

## Capabilities

### New Capabilities

- `contextual-authorization` — Roles configurables por sociedad, asignación por membresía con alcance opcional de delegación y evaluación de permisos en la base de datos.

### Modified Capabilities

Ninguna. Las tablas y políticas de `tenancy-foundation` no cambian.

## Impact

Nueva migración en `supabase/migrations/`, nuevo `supabase/tests/authorization.test.sql` y semilla ampliada. Se actualizan `docs/DATABASE.md`, `docs/SECURITY.md`, el ADR 0004 (granularidad elegida) y la hoja de ruta. Sin dependencias nuevas ni cambios en el flujo `quality`, que ya ejecuta todos los archivos de `supabase/tests/`.

**Exclusiones.** Altas, cambios y revocaciones desde la aplicación o el servidor, y la visibilidad de las membresías ajenas para quien administra, que llegarán con el incremento de administración. Auditoría (D12), Supabase Auth, sesión en Next.js, selector de sociedad e interfaz. Permisos de clientes y demás módulos.

**Decisiones que requieren aprobación del propietario.**

1. Granularidad de asignación (punto abierto del ADR 0004): rol por membresía con delegación opcional.
2. Catálogo de permisos definido en código mediante migraciones y roles configurables por sociedad.
3. Que `private.has_permission` ignore si la delegación está activa: leer el historial de una delegación inactiva debe seguir siendo posible, y cada módulo decidirá si permite operaciones nuevas en ella.
4. Revocación de asignaciones por fecha, sin borrado.

Ver alternativas en el [diseño](design.md).
