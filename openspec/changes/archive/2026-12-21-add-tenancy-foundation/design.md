# Design

## Context

`main` contiene una aplicación Next.js sin datos ni sesión y el flujo `quality`. Los ADR [0003](../../../../docs/adr/0003-multi-company-architecture.md), [0004](../../../../docs/adr/0004-authorization-model.md), [0005](../../../../docs/adr/0005-row-level-security.md) y [0011](../../../../docs/adr/0011-audit-strategy.md) y la [guía de seguridad](../../../../docs/SECURITY.md) describen el modelo previsto: esquema compartido, membresías por sociedad, autorizaciones de delegación, RLS con denegación por defecto y contexto validado en servidor. El [cambio de clientes](../../add-customer-management/design.md) depende de esta plataforma.

## Goals / Non-Goals

**Objetivos.** Reproducir la base de datos en local con una orden. Fijar el modelo de pertenencia. Demostrar con pruebas automatizadas, sobre la misma conexión y con roles sin `BYPASSRLS`, que una sesión solo lee la sociedad activa en la que tiene membresía activa y las delegaciones autorizadas, y que no puede escribir.

**Fuera de alcance.** Roles y permisos, mutaciones de la aplicación, auditoría, Supabase Auth real, API de datos, sesión en Next.js e interfaz. Sin escritura desde la aplicación no hay eventos de negocio que auditar. La auditoría entrará con la primera operación que modifique membresías.

## Decisions

### Base de datos local

| Alternativa | Valoración |
|---|---|
| CLI de Supabase (`supabase db start`) | Estructura y comandos oficiales. Con Docker publica PostgreSQL en `0.0.0.0:54322` con la contraseña conocida `postgres`, y el propio CLI 3.7.0 advierte que solo su runtime nativo experimental escucha únicamente en 127.0.0.1. Añade unos 140 MB de dependencia, telemetría activa por defecto y descarga también Auth. |
| `postgres` oficial | Más ligera, pero sin los roles `anon`, `authenticated` y `service_role`, el esquema `auth` ni pgTAP. Las políticas no serían representativas de Supabase. |
| **`supabase/postgres` con Compose propio** | Misma imagen que usa el CLI, con roles, `auth.users`, `auth.uid()` y pgTAP 1.3.3. Permite publicar solo en 127.0.0.1 y fijar el digest. Exige un pequeño script para aplicar migraciones. |

Se propone la tercera. `supabase/compose.yaml` define el servicio `db` con `public.ecr.aws/supabase/postgres:17.12.0.009` fijada por digest (la versión que usa el CLI 3.7.0), publicada en `127.0.0.1:${ATLAS_DB_PORT:-54322}` y con un volumen con nombre. La estructura `supabase/migrations`, `supabase/seed.sql` y `supabase/tests` sigue la convención del CLI para poder adoptarlo cuando incorpore Auth. El índice publicado solo incluye `linux/amd64`: en equipos arm64 se ejecuta emulado o hay que elegir la etiqueta `_arm64` de Docker Hub.

La contraseña local es un valor de desarrollo documentado, no un secreto, y solo es alcanzable desde el propio equipo. Nunca se reutiliza fuera de local.

`scripts/local-database.mjs` ofrece `reset` (recrea el proyecto Compose con un volumen nuevo, aplica migraciones en orden y la semilla) y `stop`. Ejecuta `psql` dentro del contenedor con `ON_ERROR_STOP` y cada archivo en una transacción, sin dependencias npm. No se construye un gestor de migraciones: mientras no haya entornos compartidos, cada `reset` parte de cero. Las mismas lecciones del cambio de contenedor aplican: invocar Compose con `--file` y `--env-file /dev/null` y un nombre de proyecto explícito.

### Modelo

| Tabla | Columnas e integridad |
|---|---|
| `companies` | `id` UUID, `code` único, `name`, `country_code` (`ES` o `CL`), `currency_code` (`EUR` o `CLP`), `time_zone`, `created_at` |
| `branches` | `id`, `company_id`, `code` único por sociedad, `name`, `is_active`, `created_at`. Única `(company_id, id)` para claves compuestas |
| `memberships` | `id`, `company_id`, `user_id` → `auth.users` con borrado en cascada, `status` (`active` o `revoked`), `created_at`, `revoked_at`. Única `(company_id, user_id)` y `(company_id, id)`. `revoked_at` obligatorio si y solo si está revocada |
| `membership_branches` | `company_id`, `membership_id`, `branch_id`. Clave primaria `(membership_id, branch_id)`. Claves foráneas compuestas `(company_id, membership_id)` y `(company_id, branch_id)` |

Las claves compuestas hacen imposible, incluso para un rol con privilegios, autorizar a una membresía de Atlas ES una delegación de Atlas CL. Se indexan las columnas usadas por las políticas.

### Contexto y RLS

El servidor, en un incremento posterior, abrirá una transacción, validará la sesión y la membresía y fijará con `set_config(..., true)` el rol `authenticated`, `request.jwt.claims` (como hace Supabase) y `app.company_id`. Los ajustes locales a la transacción se descartan al confirmar o revertir, así que una conexión reutilizada no hereda el contexto anterior.

Alternativas para la sociedad activa:

- **Ajuste de transacción `app.company_id`** (propuesta). Lo fija el servidor tras validar. Si un cliente pudiera fijarlo, solo restringiría su propia vista, porque las políticas exigen además la membresía activa.
- Reclamación en el JWT. Requiere reemitir el token al cambiar de sociedad y acoplarse a Supabase Auth, que aún no existe.
- Sin sociedad activa, unión de todas las membresías. Contradice la regla de no combinar ámbitos de [seguridad](../../../../docs/SECURITY.md#fronteras-de-confianza).

Funciones en un esquema `private` no expuesto, `STABLE` y `search_path` vacío, con `EXECUTE` solo para `authenticated`:

- `private.current_user_id()`: `sub` de `request.jwt.claims` si las reclamaciones son un objeto JSON y el valor es un UUID, o `NULL`. No se usa `auth.uid()`: la de esta imagen solo lee el ajuste heredado `request.jwt.claim.sub`, y la que instala Supabase Auth le da prioridad, así que un valor heredado residual suplantaría al usuario. PostgREST y el servidor fijan `request.jwt.claims`.
- `private.active_company_id()`: devuelve el UUID de `app.company_id` si tiene forma válida o `NULL`.
- `private.active_membership_id()` (`SECURITY DEFINER`): membresía activa del usuario en la sociedad activa o `NULL`.

Un valor no válido equivale a ninguno, sin abortar la consulta.

En `active_membership_id`, `SECURITY DEFINER` evita que la política de `memberships` se evalúe recursivamente al consultarla desde otras políticas. Las funciones solo devuelven datos del propio usuario.

Políticas `SELECT` para `authenticated`:

- `companies`: `id = private.active_company_id()` y existe membresía activa.
- `memberships`: la propia membresía activa en la sociedad activa.
- `branches` y `membership_branches`: filas de la sociedad activa vinculadas a la membresía activa. Una delegación inactiva autorizada sigue visible para conservar su historial. Decidir si restringe nuevas operaciones corresponde a los módulos que operen sobre ella.

Privilegios: se revocan todos los privilegios de las cuatro tablas a `anon` y `authenticated` y se concede solo `SELECT` a `authenticated`. Supabase concede por defecto todos los privilegios del esquema `public` a esos roles, así que la revocación explícita es necesaria. Sin políticas de escritura, RLS rechazaría las mutaciones aunque se concediera el privilegio. `service_role` y `postgres` conservan `BYPASSRLS` y quedan fuera del flujo ordinario, como establece la guía.

La migración también retira los privilegios por defecto que Supabase concede a `anon` y `authenticated` sobre tablas, secuencias y funciones nuevas de `public`, y el `EXECUTE` a `PUBLIC` de las funciones nuevas. Cada módulo futuro concede explícitamente lo que necesite.

### Borrado y reactivación

`memberships.user_id` y `membership_branches.membership_id` no usan cascada: borrar un usuario con membresías o una membresía con delegaciones falla y conserva la evidencia que necesitará la auditoría ([ADR 0011](../../../../docs/adr/0011-audit-strategy.md)). La revocación se expresa con el estado. La unicidad `(company_id, user_id)` hace que reactivar una membresía conserve sus delegaciones anteriores. El incremento de escritura deberá exigir que se reconfirmen al reactivar.

### Requisitos para el adaptador del servidor

El incremento que conecte Next.js deberá cumplir, y probar con conexiones reutilizadas:

- Conectarse con un rol de inicio de sesión dedicado, `NOINHERIT`, sin `BYPASSRLS` y miembro solo de `authenticated`, para que un contexto olvidado falle cerrado. Nunca como `postgres` ni `service_role` en el flujo ordinario.
- Fijar al inicio de cada transacción los tres valores (`request.jwt.claims`, `request.jwt.claim.sub` vacío y `app.company_id`), incluso vacíos, siempre con `set_config(..., true)`. Un ajuste de sesión sobrevive a la transacción, como documenta la prueba de reutilización.
- No exponer RPC ni SQL dinámico que acepte nombres de ajustes o roles. El límite de confianza es que solo el servidor ejecuta SQL: `set_config` es invocable por `authenticated`, así que quien ejecutara SQL arbitrario podría declarar otra identidad.

### Pruebas

Cada archivo de `supabase/tests/*.test.sql` usa pgTAP dentro de una transacción que se revierte. Crea usuarios ficticios en `auth.users` y datos propios, cambia a `authenticated` con `set local role` y fija las reclamaciones y la sociedad con `set_config`. Termina con `finish(true)`, que lanza una excepción si alguna aserción falla, pero no si el número ejecutado difiere del plan. Por eso el arnés analiza además la salida TAP: exige que cada archivo llame a `finish(true)`, un único plan positivo declarado antes de la primera aserción (rechaza `no_plan()`), exactamente las líneas `ok 1` a `ok N`, ninguna omitida con `# SKIP` o `# TODO` y ninguna línea `not ok` ni diagnóstico `# Looks like`.

`tests/database.test.mjs` (`npm run test:db`) arranca un proyecto Compose propio publicado en un puerto libre de 127.0.0.1, aplica migraciones y semilla, ejecuta cada archivo con `psql` dentro del contenedor y retira siempre el proyecto con su volumen.

Escenarios cubiertos, con los usuarios ficticios Ana (Atlas ES, Madrid), Bruno (Atlas ES con Madrid y Barcelona y Atlas CL con Santiago), Carla (revocada en Atlas ES) y Diego (sin membresías):

| Caso | Resultado |
|---|---|
| Ana en Atlas ES | Una sociedad, su membresía, Madrid y la delegación inactiva Zaragoza, sin la membresía de Bruno |
| Ana con Atlas CL activa | Nada |
| Bruno en Atlas ES o en Atlas CL | Solo la sociedad activa y sus delegaciones autorizadas |
| Bruno sin sociedad activa o con un valor no válido | Nada |
| Carla revocada | Nada |
| Diego | Nada |
| Rol `anon` | Permiso denegado |
| `INSERT`, `UPDATE` o `DELETE` como `authenticated` | Permiso denegado |
| Membresía de Atlas ES con delegación de Atlas CL | Rechazo por clave foránea |
| Código de delegación repetido en la sociedad | Rechazo por unicidad |
| Reclamaciones ausentes, no JSON, no objeto o `sub` no UUID | Nada |
| Ajuste heredado `request.jwt.claim.sub` de otro usuario o solo ese ajuste | No suplanta ni concede acceso |
| Delegación inactiva autorizada | Visible para la membresía |
| `TRUNCATE` y `SELECT ... FOR UPDATE` como `authenticated` | Permiso denegado |
| Autorización con `company_id` nulo | Rechazo |
| Borrar usuario con membresías o membresía con delegaciones | Rechazo |
| Catálogo de `public` y `private` | RLS en todas las tablas, sin privilegios de `anon`, solo lectura de `authenticated`, funciones sin `EXECUTE` público y tablas y funciones nuevas sin privilegios por defecto |
| Contexto tras `COMMIT` en la misma conexión | No se hereda |
| Ajuste de sesión | Sí persiste: límite documentado para el adaptador |

## Risks / Trade-offs

- **Sin Supabase Auth.** Las pruebas reproducen cómo Supabase fija el rol y las reclamaciones, no el servicio. La integración real se verificará al incorporar Auth.
- **Contexto mal fijado por el servidor.** Las políticas siguen exigiendo membresía activa. El adaptador del incremento siguiente deberá fijar el contexto solo dentro de transacciones y probarlo con conexiones reutilizadas.
- **Sin gestor de migraciones.** Adecuado mientras solo exista la base local. Antes de cualquier entorno compartido, adoptar el seguimiento del CLI de Supabase u otro.
- **Imagen grande y solo amd64.** Unos 700 MB en disco. arm64 queda fuera de este incremento: exigiría fijar por digest la etiqueta `_arm64` de Docker Hub.
- **Rendimiento de las políticas.** Las funciones `STABLE` se evalúan por consulta. Medir cuando haya volumen.
- **Revisión manual.** `supabase/` y `scripts/` alteran los controles. Añadirlos a la lista de revisión de cada PR.
- **Reset interrumpido.** Si una migración falla, `db:reset` termina con error y deja la base con las migraciones anteriores, sin semilla. Repetir `db:reset` tras corregirla.
- **Entorno de Docker.** Los scripts descartan las variables `COMPOSE_*` pero respetan `DOCKER_HOST` y `DOCKER_CONTEXT`, que pertenecen al entorno de confianza de quien los ejecuta. `db:reset` borra el volumen del proyecto en el daemon al que apunten.
- **Datos de referencia.** No se valida la coherencia entre país y moneda base ni que `time_zone` sea una zona de PostgreSQL. Decidirlo con el incremento que permita crear sociedades.

## Migration Plan

Cambio aditivo en una base local sin datos. Para revertir, retirar los archivos y ejecutar `docker compose ... down --volumes` del proyecto local. Ninguna operación remota.

## Revisión previa de seguridad

La revisión de diseño de security_reviewer, con la imagen real, emitió FAIL sin hallazgos Critical ni High por cinco riesgos Medium que afectaban a controles obligatorios. Todos se incorporaron antes de cerrar la implementación, con regresiones en las pruebas pgTAP:

- SR-D-01, Medium. La `auth.uid()` de la imagen no lee `request.jwt.claims`. Detectado también al prototipar. Se usa `private.current_user_id()`, que ignora el ajuste heredado.
- SR-D-02, Medium, requisito del siguiente incremento. El contexto lo declara quien ejecuta SQL y `postgres` omite RLS. Se registran los requisitos del adaptador y se prueba que `anon` y `authenticated` no omiten RLS ni son propietarios.
- SR-D-03, Medium. Una clave compuesta con `company_id` nulo no se comprueba. Todas las columnas `company_id` son `NOT NULL` y se prueba el rechazo.
- SR-D-04, Medium. Privilegios por defecto amplios en `public` y `EXECUTE` público de funciones nuevas. Se revocan explícitamente, también los futuros, y una prueba de catálogo lo verifica.
- SR-D-05, Medium. Un ajuste de sesión persiste. Las funciones tratan `''` como nulo, el adaptador fija los tres valores en cada transacción y la prueba documenta el límite.
- SR-D-06, Low. Valores no válidos abortaban la consulta. Se validan antes de convertir.
- SR-D-07, Low. Faltaban casos negativos. Se añaden los de la tabla anterior.
- SR-D-08, Low. La cascada desde `auth.users` borraba la evidencia. Se elimina y se documenta la reactivación.
- SR-D-09, Low. Se valida `ATLAS_DB_PORT`, Compose y `psql` se invocan sin shell, la prueba comprueba la publicación en 127.0.0.1 y arm64 queda fuera de este incremento.

## Revisión de la implementación

qa_engineer y security_reviewer revisaron en paralelo. Seguridad dio por resueltos SR-D-01 a SR-D-09 con regresiones reproducidas. Ambos emitieron FAIL por el mismo defecto, ya corregido:

- QA-01 (High para QA) y SR-I-01 (Medium para seguridad); prevalece High. `tenancy.test.sql` planificaba 52 aserciones y ejecutaba 51. `finish(true)` no lanza excepción ante un plan incumplido y el arnés solo buscaba `not ok`, así que la prueba pasaba. Un archivo con `plan(3)` y una sola aserción también pasaba. Ahora el arnés exige la numeración completa del plan, una prueba unitaria cubre el analizador y, en copias, un plan inflado y una aserción eliminada hacen fallar `test:db`.

Hallazgos Low corregidos:

- SR-I-02. Las políticas evaluaban las funciones por fila. Se envuelven en `(select ...)`.
- SR-I-03. Los privilegios por defecto de `supabase_admin` siguen concediendo acceso a objetos que cree ese rol. Las migraciones se ejecutan como `postgres` y la prueba de catálogo se amplía a vistas, vistas materializadas, tablas foráneas, vistas sin `security_invoker` y funciones de `public` ejecutables por `anon`.
- QA-02. Textos desalineados sobre Ana, el número de riesgos Medium y arm64.
- QA-04. El puerto se limita a 0–65535, solo se valida al recrear la base y se documenta el estado tras una migración fallida.

Quedan documentados sin cambio de código QA-03 (coherencia de país, moneda y zona horaria, en [riesgos](#risks--trade-offs)) y SR-I-04 (contraseña de desarrollo y variables `DOCKER_*`).

En la verificación de las correcciones, seguridad emitió PASS: comprobó con `EXPLAIN` que las funciones se evalúan como InitPlan, que las mutaciones de vistas, funciones y privilegios por defecto de `supabase_admin` hacen fallar el catálogo y que la semántica de aislamiento no cambia. QA dio por resueltos QA-01 a QA-04 y emitió FAIL por un hallazgo nuevo, ya corregido junto con los demás:

- QA-R-01, Medium. Un archivo con `no_plan()` pasaba porque pgTAP imprime el plan al final. Ahora el plan debe preceder a la primera aserción.
- QA-R-02, Low. Una aserción con `skip()` contaba como superada. Se rechazan `# SKIP` y `# TODO`.
- SR-R-01, informativo. Sin `finish()`, una línea `ok` impresa por una consulta podía completar el plan. Cada archivo debe contener `select * from finish(true);`.

En la confirmación final, qa_engineer y security_reviewer emitieron PASS sin hallazgos Critical, High ni Medium. Ambos señalan el mismo límite conocido, SR-F-01 (Low): la exigencia de `finish(true)` es textual, así que una línea comentada o dentro de una cadena la satisfaría sin ejecutarse. Requiere modificar a propósito un archivo de prueba y lo cubre la revisión manual de `supabase/` en cada PR.
