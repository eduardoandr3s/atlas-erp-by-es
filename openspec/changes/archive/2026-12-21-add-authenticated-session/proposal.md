# Proposal

## Why

El [hito 2](../../../../docs/ROADMAP.md) exige que un usuario inicie sesión, trabaje solo en las sociedades autorizadas y vea en cada una lo que permiten sus roles. La [base multiempresa](../../../../openspec/specs/tenancy-foundation/spec.md) y la [autorización contextual](../../../../openspec/specs/contextual-authorization/spec.md) ya aíslan los datos y evalúan permisos, pero todas sus pruebas inyectan la identidad y la sociedad activa a mano con `set_config`. Nadie ha demostrado todavía que una petición HTTP real llegue a PostgreSQL con una identidad validada y sin heredar el contexto de otra petición.

Este incremento construye esa cadena de confianza: Supabase Auth local, sesión en Next.js, sociedad activa validada en servidor y un adaptador transaccional que fija el contexto de cada transacción. Se adelanta a la administración de accesos, como recomendó la revisión externa del 21 de diciembre de 2026, para que las futuras escrituras privilegiadas se construyan sobre una identidad verificada y no sobre reclamaciones simuladas.

## What Changes

- **Servicio de autenticación local.** Supabase Auth (GoTrue `v2.199.0`, la versión del CLI de Supabase 3.7.0) en el Compose de `supabase/`, fijado por digest y sin publicarse fuera de 127.0.0.1. Sin registro abierto, sin correo y sin proveedores externos. Un secreto de firma generado en cada equipo, nunca versionado.
- **Usuarios ficticios.** `db:reset` crea mediante la API de administración de Auth local los usuarios de la semilla (por ejemplo, Ana y Bruno) con contraseñas solo de desarrollo, y vincula sus membresías.
- **Rol de conexión del servidor.** Migración con el rol `atlas_app` (`LOGIN`, `NOINHERIT`, sin `BYPASSRLS`, miembro solo de `authenticated`), como exigen los [requisitos del adaptador](../2026-12-21-add-tenancy-foundation/design.md#requisitos-para-el-adaptador-del-servidor). Su contraseña se fija fuera de la migración.
- **Sociedades propias.** Función `private.list_own_companies()`, que devuelve solo las sociedades con membresía activa del usuario de la transacción, para poder elegir sociedad antes de fijarla.
- **Adaptador transaccional en el servidor.** Módulo TypeScript de solo servidor que abre una transacción corta en `READ COMMITTED`, cambia a `authenticated` con `SET LOCAL ROLE` y fija con `set_config(..., true)` las reclamaciones validadas, el ajuste heredado vacío y la sociedad activa.
- **Sesión en Next.js.** Inicio y cierre de sesión con formularios que envían a manejadores de ruta del servidor, cookies de sesión `HttpOnly` gestionadas por `@supabase/ssr`, validación de la identidad contra Auth en cada petición protegida y renovación de la sesión en `proxy.ts`. Caducidad absoluta y por inactividad, límite de intentos por cuenta, respuestas de error indistinguibles, cabeceras contra marcos ajenos y registro de eventos de seguridad sin secretos.
- **Sociedad activa.** Cookie propuesta por el navegador y validada en servidor contra la membresía vigente en cada petición. Pantallas mínimas: inicio de sesión, elección de sociedad y una página protegida que muestra la sociedad, las delegaciones autorizadas y los permisos efectivos.
- **Pruebas.** pgTAP del rol y de la nueva función, y pruebas de integración HTTP con `node:test` contra la aplicación compilada, Auth y la base reales. El flujo `quality` incorpora el paso.

## Capabilities

### New Capabilities

- `authenticated-session` — Identidad validada por Supabase Auth, sociedad activa validada en servidor y contexto transaccional en PostgreSQL para cada petición.

### Modified Capabilities

- `quality-pipeline` — Nuevo requisito de verificación de la sesión en el flujo `quality`.

`tenancy-foundation` y `contextual-authorization` no cambian sus requisitos: este incremento los usa desde peticiones reales.

## Impact

- `supabase/compose.yaml` (Auth y una pasarela mínima), `scripts/local-database.mjs` (generación de secretos locales, usuarios ficticios y contraseña de `atlas_app`), nueva migración, nueva prueba pgTAP y semilla ampliada.
- Código nuevo en `src/` (adaptador, sesión, rutas y pantallas mínimas), `proxy.ts`, prueba `tests/session.test.mjs` y paso nuevo en `quality.yml`.
- Dependencias nuevas, justificadas en el [diseño](design.md#dependencias): `@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.120.0, `pg` y `@types/pg`.
- Documentación: README, ARCHITECTURE, DATABASE, SECURITY, ADR 0002 y 0005 si procede, y la hoja de ruta.

**Exclusiones.** Administración de accesos y auditoría (`add-access-administration`). Navegación completa por permisos y menú (`add-contextual-navigation`). Registro abierto, invitaciones, recuperación de contraseña, verificación de correo, MFA, inicio de sesión social y SSO. Entornos remotos y despliegue en Vercel. Playwright, que llegará con la navegación.

**Decisiones que requieren aprobación del propietario.** Ver alternativas en el [diseño](design.md).

1. Auth local con GoTrue en nuestro Compose y una pasarela mínima, en lugar del CLI de Supabase.
2. Toda la autenticación pasa por el servidor de Next.js: el navegador nunca llama a Auth ni a PostgreSQL.
3. Validar la identidad con `getUser()` contra Auth en cada petición protegida, y no solo verificando la firma del token.
4. Acceso a datos con `pg` directo desde el servidor mediante el rol `atlas_app`, sin PostgREST.
5. Sociedad activa en una cookie propuesta por el navegador y validada en cada petición, sin guardarla en el token.
6. Secretos de desarrollo generados en cada equipo en archivos no versionados separados por consumidor; la aplicación no recibe el secreto de firma. Contraseñas ficticias de desarrollo documentadas.
7. Pruebas HTTP con `node:test` y sin Playwright en este incremento.
8. Sesión de 12 horas como máximo y 1 hora de inactividad; el cierre de sesión solo afecta al navegador actual.
9. Límite de intentos que frena por cuenta sin rechazar (retroceso de hasta 30 s) y sin usar la dirección del cliente, en memoria en este incremento local. Antes de cualquier despliegue serán obligatorios un almacén compartido y un proxy de confianza, que habilitará el límite rígido por cuenta y cliente.
