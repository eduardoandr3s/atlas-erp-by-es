# Proposal

## Why

El [hito 2](../../../../docs/ROADMAP.md) exige que un administrador conceda acceso limitado a una sociedad y a sus delegaciones. Antes de construir sesiones, roles o pantallas, la base de datos debe poder expresar quién pertenece a qué sociedad y qué delegaciones puede ver, y negarlo todo lo demás con RLS ([D03](../../../../docs/adr/0003-multi-company-architecture.md), [D04](../../../../docs/adr/0005-row-level-security.md)). Este cambio es el primer incremento del hito: un modelo mínimo verificable con dos sociedades ficticias, sin interfaz.

## What Changes

- Levantar en local la imagen PostgreSQL de Supabase fijada por digest, publicada solo en 127.0.0.1, con un comando para recrearla y aplicar migraciones y datos de ejemplo ficticios.
- Primera migración con `companies`, `branches`, `memberships` y `membership_branches`. Claves compuestas que impiden vincular una membresía a una delegación de otra sociedad.
- RLS en las cuatro tablas. Un usuario autenticado solo lee la sociedad activa de su transacción si tiene una membresía activa en ella, y solo las delegaciones que esa membresía autoriza. Sin sociedad activa, con membresía revocada o como anónimo no ve nada. Ninguna escritura está permitida a `anon` ni a `authenticated`.
- Pruebas pgTAP dentro del contenedor y un script npm que las ejecuta, también en el flujo `quality`.
- Documentar el modelo, la forma de fijar el contexto y sus límites.

## Capabilities

### New Capabilities

- `tenancy-foundation` — Base de datos local reproducible y aislamiento de lectura por sociedad, membresía y delegación.

### Modified Capabilities

- `quality-pipeline` — El flujo ejecuta las pruebas de base de datos.

## Impact

Nuevos `supabase/compose.yaml`, `supabase/migrations/`, `supabase/seed.sql`, `supabase/tests/`, `scripts/local-database.mjs` y `tests/database.test.mjs`. Se modifican `package.json` (scripts, sin dependencias nuevas), `.github/workflows/quality.yml`, README, `docs/DATABASE.md`, `docs/SECURITY.md`, `docs/ARCHITECTURE.md` y la hoja de ruta. No cambia el bloqueo. Es independiente del cambio `add-container-environment`, que está en otra rama, y puede integrarse en cualquier orden.

Requiere Docker con Compose y acceso a `public.ecr.aws`. Sin servicios de Supabase Auth, API ni Studio: las pruebas simulan la sesión con las mismas variables que usa Supabase (`request.jwt.claims` y el rol `authenticated`).

**Exclusiones.** Roles y permisos configurables (D11), cuya granularidad sigue abierta en el [ADR 0004](../../../../docs/adr/0004-authorization-model.md). Altas, cambios y revocaciones desde la aplicación, auditoría (D12), Supabase Auth real, sesión en Next.js, selector de sociedad e interfaz. Clientes y demás módulos.

**Decisiones que requieren aprobación del propietario.**

1. Usar la imagen `supabase/postgres` con un Compose propio en lugar del CLI de Supabase, que con Docker publica la base en todas las interfaces.
2. Transmitir la sociedad activa en el ajuste de transacción `app.company_id`, que el servidor fijará tras validar la membresía.
3. El modelo y los nombres de tablas y estados.
4. Dejar fuera de este incremento la escritura, RBAC y auditoría.

Ver alternativas en el [diseño](design.md).
