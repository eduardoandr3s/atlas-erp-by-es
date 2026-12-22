# Design

## Context

Las políticas de [pertenencia](../../../../supabase/migrations/20261220000000_tenancy_foundation.sql) y de [autorización](../../../../supabase/migrations/20261221000000_contextual_authorization.sql) leen el usuario de `request.jwt.claims` y la sociedad activa de `app.company_id`. Las pruebas pgTAP fijan esos valores a mano. El diseño de la base dejó escritos los [requisitos del adaptador](../2026-12-21-add-tenancy-foundation/design.md#requisitos-para-el-adaptador-del-servidor):

- un rol de conexión `NOINHERIT` sin `BYPASSRLS`;
- los tres ajustes fijados en cada transacción con `set_config(..., true)`;
- ningún SQL dinámico expuesto.

La [guía de seguridad](../../../../docs/SECURITY.md#fronteras-de-confianza) establece que el navegador propone un contexto y el servidor lo resuelve desde una sesión válida.

La base local usa un Compose propio porque el CLI de Supabase publica los puertos en todas las interfaces. No hay servicio de autenticación, PostgREST ni pasarela.

## Goals / Non-Goals

**Objetivos.** Una cadena verificable de extremo a extremo:

1. Petición HTTP.
2. Sesión validada por Supabase Auth.
3. Sociedad activa validada contra la membresía.
4. Transacción con el contexto correcto.
5. RLS y `private.has_permission`.

Probarla con usuarios ficticios, dos sociedades, revocación con la sesión abierta y conexiones reutilizadas.

**Fuera de alcance.**
- Escrituras de negocio y administración de accesos.
- Auditoría.
- Navegación por permisos.
- Registro, invitaciones, recuperación y verificación por correo.
- MFA, SSO y proveedores sociales.
- Entornos remotos y despliegue.

## Decisions

### Auth local: GoTrue en nuestro Compose

Se añade el servicio `auth` con `public.ecr.aws/supabase/gotrue:v2.199.0`, la versión que fija el CLI de Supabase 3.7.0, por el digest de su índice `sha256:85c8323c05854ba911a8b2968c513e7e1b4cf7ebf75a30124ae923e7127cf01f`. Su configuración:

- **Conexión a la base:** se conecta a la base del mismo proyecto como `supabase_auth_admin`, el rol que la imagen de PostgreSQL prepara para Auth, y gestiona sus propias migraciones del esquema `auth`. La imagen no le da contraseña y `postgres` no puede fijarla por ser un rol reservado. `db:reset` genera una contraseña aleatoria y la fija como `supabase_admin` (SR-D-06).
- **Registro y proveedores:** fijados explícitamente:
  - registro desactivado (`GOTRUE_DISABLE_SIGNUP=true`);
  - sin usuarios anónimos ni teléfono;
  - sin correo saliente ni proveedores externos;
  - sin MFA;
  - lista de URI de redirección vacía;
  - contraseña mínima de 12 caracteres (`GOTRUE_PASSWORD_MIN_LENGTH`).
- **Límite de frecuencia de GoTrue:** `GOTRUE_RATE_LIMIT_HEADER` vacío y documentado, para que nadie lo active con una cabecera falsificable. Sin esa cabecera, GoTrue no limita la concesión por contraseña. El límite real está en el servidor (ver «Límite de intentos»).
- **Duración de la sesión (SR-D-03):**
  - Tokens de acceso de 15 minutos (`GOTRUE_JWT_EXP=900`).
  - Caducidad absoluta de 12 horas (`GOTRUE_SESSIONS_TIMEBOX=12h`).
  - Caducidad por inactividad de 1 hora (`GOTRUE_SESSIONS_INACTIVITY_TIMEOUT=1h`).
  - Verificado en la revisión: `v2.199.0` aplica ambas variables al renovar, pero `/user` sigue aceptando un token de acceso vigente. La vida máxima real es, por tanto, la caducidad más `GOTRUE_JWT_EXP`: hasta 12 h 15 min, y entre 1 h y 1 h 15 min sin actividad (SR-R-02). Se documenta en SECURITY.md.
- **Publicación:** el contenedor no publica puertos; solo lo alcanza la pasarela.

`@supabase/supabase-js` construye la URL de Auth como `<SUPABASE_URL>/auth/v1/`, y GoTrue atiende en la raíz. Una pasarela mínima (nginx oficial, fijada por digest al implementar) publica `127.0.0.1:54321`. Así la URL tiene la misma forma que en Supabase alojado y el código no cambia entre entornos.

La pasarela solo reenvía una lista blanca de método y ruta (SR-D-05):
- `POST /auth/v1/token`
- `GET /auth/v1/user`
- `POST /auth/v1/logout`
- `GET /auth/v1/health`

Todo lo demás responde 404 sin reenviarse; por ejemplo `/recover`, `/magiclink`, `/otp`, `/verify`, `/settings` y `/admin/*`.

Además (SR-I-02): rechaza con 403 cualquier petición con cabecera `Origin`, porque el navegador nunca llama a Auth; oculta las cabeceras CORS de GoTrue; y limita `POST /auth/v1/token` a 5 por segundo con una ráfaga de 20, para que una llamada directa a la pasarela no permita adivinar contraseñas sin freno. El exceso responde 503 y no 429: `auth-js` trata 503 como un fallo reintentable y conserva la sesión, mientras que ante un 429 borraría las cookies del usuario al no poder renovar (SR-V-01). Todo llega desde la misma dirección local, así que es un tope global. Un despliegue no puede exponer Auth sin su propio límite de frecuencia.

**Acceso de administración (SR-R-05).** Nada publica la API de administración. `db:reset` crea los usuarios ficticios desde un contenedor efímero (`docker compose run --rm`) en la red interna del proyecto, que llama directamente al servicio `auth`. Usa la imagen `node:24.22.1-trixie-slim` ya fijada por digest en el repositorio, con `--no-deps`.

Recibe el token `service_role` firmado en memoria por el script (SR-T-03):
- por la entrada estándar, nunca como argumento ni como `-e TOKEN=valor`, para que no aparezca en `ps` ni en `docker inspect`;
- con una caducidad máxima de 60 s;
- el contenedor no lo escribe en su salida. Al terminar no queda nada en marcha. La administración exige además ese token, que la aplicación no puede firmar.

**Alternativas.**

| Opción | Motivo para descartarla |
|---|---|
| CLI de Supabase (`supabase start`) | Publica los puertos en `0.0.0.0` con Docker, como se descartó en la base, y arranca una docena de servicios que no usamos. |
| Kong como en el CLI | Configuración declarativa amplia para enrutar una sola ruta. |
| Reescrituras de Next.js hacia GoTrue | El servidor se llamaría a sí mismo y Auth quedaría expuesto a través del origen de la aplicación. |
| `GoTrueClient` de `@supabase/auth-js` apuntando a GoTrue sin pasarela | Obliga a reimplementar el almacenamiento de cookies y la renovación que ya resuelve `@supabase/ssr`, y diverge del uso alojado. |

### Autenticación solo a través del servidor

El navegador no llama a Auth ni a PostgreSQL. Los formularios de inicio y cierre de sesión envían a manejadores de ruta (`POST /auth/login` y `POST /auth/logout`). Esos manejadores usan `createServerClient` de `@supabase/ssr` y fijan en la respuesta las cookies de sesión: `HttpOnly`, `SameSite=Lax`, `Path=/` y `Secure` fuera de `127.0.0.1`.

No se publica ninguna clave de Supabase en el código del navegador. Se eligen manejadores de ruta y formularios HTML en lugar de Server Actions porque son verificables con `fetch` desde `node:test` sin un navegador.

**Cookies (SR-D-03).** `@supabase/ssr` 0.12.7 emite por defecto `httpOnly: false` y siempre impone una caducidad de 400 días. El servidor fuerza estos atributos:
- `HttpOnly`, `SameSite=Lax` y `Path=/`.
- `Secure` según el esquema de `ATLAS_APP_ORIGIN`. Se admite `http` solo en el bucle local.
- En `setAll`, se eliminan `Max-Age` y `Expires`, de modo que son cookies de sesión del navegador. La vida real la limitan las caducidades de GoTrue.

Antes de un despliegue se valorará el prefijo `__Host-`.

**Errores de inicio de sesión (SR-D-04).** Cualquier error de GoTrue produce el mismo estado HTTP y el mismo cuerpo: `invalid_credentials`, `user_banned`, `email_not_confirmed`, un error de red o una limitación del servidor. GoTrue revela `user_banned` incluso con una contraseña errónea, así que el código real solo se registra en el servidor. Todas las respuestas de fallo esperan hasta una duración mínima fija más una pequeña variación aleatoria, para igualar el coste de bcrypt de las cuentas existentes.

**Destino tras el inicio de sesión.** Es fijo (`/`). No se acepta ningún parámetro de redirección, para evitar redirecciones abiertas. Las redirecciones son 303 relativas o construidas desde `ATLAS_APP_ORIGIN`, nunca desde la cabecera `Host` (SR-D-08).

**Inicio y cierre de sesión (SR-D-09).**
- `POST /auth/login` borra la cookie `atlas_company` anterior.
- `POST /auth/logout` cierra con `scope: "local"`: solo la sesión de ese navegador, de modo que otras sesiones del mismo usuario siguen abiertas. Siempre borra las cookies `sb-*` y `atlas_company`, aunque GoTrue falle, y en ese caso registra el error.
- `GET` en ambas rutas responde 405.

### Límite de intentos (SR-D-01, SR-R-01)

El límite frena la adivinación de contraseñas sin permitir que un tercero impida indefinidamente el acceso del titular.

**Dirección del cliente.** No se usa en este incremento: Next.js 16.5.2 con `next start` solo expone `x-forwarded-for`, y lo conserva tal cual si lo envía el cliente (`base-server.js`). Ninguna decisión se basa en esa cabecera. Un despliegue requiere un proxy de confianza que la sobrescriba con la dirección real (por ejemplo, `proxy_set_header X-Forwarded-For $remote_addr`) y leer solo ese salto.

**Clave de la cuenta.** HMAC-SHA-256 del correo normalizado (en minúsculas y sin espacios) con la clave `ATLAS_HMAC_KEY` de `app.env`, distinta del secreto JWT. Un hash sin clave se revertiría probando listas de correos (SR-R-07). La misma clave identifica la cuenta en los registros.

**Contadores.** Solo cuentan los fallos que GoTrue llegó a evaluar. La ventana es de 15 minutos desde el último fallo. Un inicio de sesión correcto reinicia el contador de la cuenta.

**Retroceso por cuenta (frena sin rechazar).**
- A partir del cuarto fallo evaluado en la ventana, cada intento sobre esa cuenta espera antes de llamar a GoTrue: 2 s, 4 s, 8 s… hasta un máximo de 30 s.
- Los intentos de una misma cuenta se evalúan de uno en uno.
- La contraseña correcta siempre se evalúa tras como máximo 30 s de espera por intento pendiente.
- Con un intento evaluado cada 30 s, la adivinación queda en unos 2 intentos por minuto y cuenta.

**Protección de recursos.**
- Como máximo 3 intentos en espera por cuenta y 100 en todo el servidor.
- Por encima de esos límites, la respuesta es el fallo genérico inmediato sin llamar a GoTrue, no cuenta como fallo y se registra.
- Es el único rechazo sin evaluar y se registra como `limited`.
- Riesgo residual aceptado en local (SR-T-01): mientras dure el ataque y deje de bloquear en cuanto termina,
  - quien mantenga ocupada la cola de una cuenta (bastan 3 conexiones) impide iniciar sesión a su titular;
  - quien llene la cola global de 100 sobre correos inventados se lo impide a todos.

**En un despliegue con proxy de confianza:**
- Se añade un límite rígido por par cuenta-cliente (5 fallos evaluados en 15 minutos) y un frenado por cliente. El límite por cuenta sigue frenando sin rechazar.
- Las colas y sus límites se cuentan por par cuenta-cliente y por cliente, de modo que un desbordamiento solo afecta al cliente que lo provoca (SR-T-01).
- El límite global queda como protección del proceso, con alerta, y dimensionado por encima de la suma de los límites por cliente.

**Claves desbordadas (SR-I-01).** Si el almacén está lleno de cuentas frenadas, las claves nuevas comparten una entrada de desbordamiento: se evalúan en serie, con la misma cola máxima de 3 y siempre con el retroceso máximo. Así un almacén lleno nunca abre el paso a intentos simultáneos.

**Almacén (SR-R-06).**
- Detrás de una interfaz y en memoria en este incremento.
- Las entradas caducan con su ventana y hay un máximo de 10 000.
- Al llenarse, se eliminan primero las entradas caducadas y después, por antigüedad, las que están por debajo del umbral de retroceso (menos de 4 fallos, que no frenan nada) (SR-T-02).
- Solo si todas las entradas superan el umbral, una clave nueva recibe el retroceso máximo en lugar de expulsar contadores activos: el limitador frena, nunca abre el paso.
- El llenado se registra.

**Condiciones previas al despliegue (SR-R-08).** Son obligatorias y figuran en la especificación, en SECURITY.md y en la hoja de ruta:
- almacén compartido del limitador, con alerta de llenado;
- Auth accesible solo con su propio límite de frecuencia (el de Supabase alojado o uno equivalente);
- proxy de confianza que sobrescriba `X-Forwarded-For`, y colas y límites contados por cliente;
- cookies con prefijo `__Host-`;
- revisión de `getUser()` frente a `getClaims()`.

Fuera del bucle local, la aplicación no arranca sin almacén compartido configurado.

### Registro de eventos de seguridad (SR-D-13)

El servidor emite registros estructurados para estos eventos:
- inicio de sesión correcto, fallido o limitado;
- cierre de sesión y sus errores;
- rechazo por `Origin`;
- sociedad rechazada;
- error de Auth.

Cada registro incluye el evento, el HMAC del correo, el resultado, el código real de GoTrue, el identificador interno del usuario y de la sociedad cuando procede, y un identificador de correlación por petición (el de `x-request-id` si es un UUID). No incluye la dirección del cliente, que no es fiable sin un proxy de confianza. Nunca contiene contraseñas, tokens, cookies ni el correo en claro. No sustituye a la auditoría del ADR 0011.

**CSRF.** Cada `POST` exige que la cabecera `Origin` coincida con el origen configurado de la aplicación (`ATLAS_APP_ORIGIN`). Si falta o difiere, responde 403 sin efectos. Si `ATLAS_APP_ORIGIN` no está configurado, todos los `POST` responden 403 (SR-D-08). Junto con `SameSite=Lax`, cubre también el CSRF de inicio de sesión.

**Cabeceras (SR-D-08).** `next.config.ts` añade a todas las respuestas:
- `Content-Security-Policy` con `frame-ancestors 'none'` y una política mínima;
- `X-Frame-Options: DENY`;
- `X-Content-Type-Options: nosniff`;
- `Referrer-Policy: same-origin`.

Así un marco ajeno no puede provocar un cierre de sesión ni un cambio de sociedad con un clic.

### Validación de la identidad

Cada página o manejador protegido llama a `requireSession()`, que obtiene el usuario con `supabase.auth.getUser()`. Esa llamada consulta a Auth, que rechaza un token caducado, el de una sesión cerrada o el de un usuario eliminado.

`requireSession()` falla cerrado (SR-D-11):
- Cualquier error de `getUser()` equivale a no autenticado, sin datos: 4xx, 5xx, error de red o el tiempo máximo de 3 segundos agotado.
- Nunca recurre a `getSession()` ni usa `session.user`; solo el usuario devuelto por `/user`.
- Devuelve un tipo de marca `ValidatedSession` que solo esa función puede construir y que el adaptador exige.

Comprobado en la revisión con GoTrue `v2.199.0`: `/user` rechaza el token tras el cierre de sesión (`session_not_found`), del usuario bloqueado (`user_banned`) y del usuario borrado (`user_not_found`).

`proxy.ts`, el antiguo middleware de Next.js 16, solo renueva la sesión y reescribe las cookies, como indica `@supabase/ssr`. Su `matcher` cubre todas las rutas salvo los recursos estáticos. Así ninguna renovación ocurre dentro de un Server Component, que no puede escribir cookies; si ocurriera, el navegador conservaría un token de refresco ya rotado. `proxy.ts` no toma decisiones de autorización: cada punto de entrada valida por sí mismo. Una prueba estática impide `getSession()` y `"use cache"` en los módulos de sesión y de datos.

**Alternativa: verificar solo la firma del JWT con `getClaims()`.** Evita una llamada por petición, pero un token seguiría siendo válido hasta 15 minutos tras cerrar la sesión. En este incremento el coste de la llamada local es despreciable. Se revisará con métricas antes de producción.

El servidor construye las reclamaciones de la transacción a partir del usuario validado: `{"sub": <id>, "role": "authenticated"}`. No reenvía el token ni nada que proceda de una cookie sin validar.

### Adaptador transaccional

Módulo de solo servidor (`import "server-only"`) con un `Pool` de `pg` que se conecta como `atlas_app`. Su única operación es `withContext(session, companyId, work)`:

1. `BEGIN ISOLATION LEVEL READ COMMITTED`.
2. `SET LOCAL ROLE authenticated`.
3. Fijar `request.jwt.claims` con las reclamaciones construidas, `request.jwt.claim.sub` vacío y `app.company_id`, este último vacío si no hay sociedad, en una sola sentencia parametrizada y siempre con `set_config(..., true)`.
4. `SET LOCAL statement_timeout` con un límite corto.
5. Ejecutar `work` con consultas parametrizadas.
6. `COMMIT`. Ante cualquier error, `ROLLBACK`. Si la reversión falla, la conexión se destruye y no vuelve al pool.

Endurecimiento (SR-D-07):
- `work` no recibe la conexión de `pg`, sino un envoltorio que solo expone `query(text, params)`. Ese envoltorio rechaza sentencias de control de transacción y de sesión: `BEGIN`, `COMMIT`, `ROLLBACK`, `SAVEPOINT`, `SET`, `RESET` y `set_config`.
- `query` exige siempre un array de parámetros, aunque esté vacío. Así `pg` usa el protocolo extendido, que admite una sola sentencia, y `select 1; commit` se rechaza (SR-R-03). El filtro de texto es una ayuda, no la frontera.
- Antes de `COMMIT`, el adaptador comprueba que `current_user` sigue siendo `authenticated`. Si no, revierte.
- Tras `COMMIT` o `ROLLBACK`, ejecuta `RESET ALL` y `RESET ROLE` antes de devolver la conexión al pool, porque `RESET ALL` no restablece un rol de sesión (verificado en la revisión). Si falla, destruye la conexión.
- El pool define `pool.on("error")` y cancela la consulta en curso si se aborta la petición.
- `withContext` exige una `ValidatedSession`. Nunca recibe nombres de ajustes ni roles, y el adaptador no ofrece SQL arbitrario hacia el navegador.

El rol `atlas_app` se crea en una migración:
- `LOGIN`, `NOINHERIT` y `NOBYPASSRLS`;
- miembro solo de `authenticated`;
- sin privilegios propios sobre tablas ni funciones.

La pertenencia se concede con `GRANT authenticated TO atlas_app WITH INHERIT FALSE, SET TRUE`. Desde PostgreSQL 16, `NOINHERIT` solo es el valor por defecto de cada `GRANT`, así que la opción se fija explícitamente y pgTAP la comprueba en `pg_auth_members`. El rol fija además `idle_in_transaction_session_timeout` y `lock_timeout`.

Si se olvida `SET LOCAL ROLE`, las consultas fallan por falta de privilegios en lugar de leer de más; la revisión lo verificó en un prototipo. Un `RESET ROLE` dentro de la transacción también falla cerrado, y no es posible cambiar a `service_role` ni a `anon`.

La contraseña no está en la migración. `db:reset` envía un verificador SCRAM-SHA-256 calculado en Node, nunca la contraseña en claro: con `log_statement=ddl`, un `ALTER ROLE … PASSWORD '…'` aparecería en los registros de Docker (SR-D-06).

**Alternativas.**

| Opción | Motivo para descartarla |
|---|---|
| PostgREST con `supabase-js` y RLS | Añade otro servicio y expone la API de datos al navegador, que habría que cerrar. El ERP necesita transacciones de varias sentencias en servidor. |
| `postgres` (porsager) | API más moderna, pero cambia el modelo de transacción; `pg` es el controlador de referencia y el más auditado. |
| Conectar como `authenticated` directamente | Rol sin `LOGIN` en Supabase. Además, un contexto olvidado no fallaría cerrado. |

### Sociedad activa

La cookie `atlas_company` guarda el UUID de la sociedad elegida (`HttpOnly`, `SameSite=Lax`). Es una propuesta del navegador.

**Validación en cada petición protegida:**
1. El adaptador fija el UUID como `app.company_id`.
2. Comprueba `private.active_membership_id()`.
3. Si es nula, la sociedad se descarta: se borra la cookie y se redirige a la elección de sociedad.

**Lista de sociedades.** Para elegir hace falta conocerlas antes de tener una sociedad activa. La nueva función `private.list_own_companies()` (`SECURITY DEFINER`, `STABLE`, `search_path=''`, ejecutable solo por `authenticated`) devuelve `id`, `code` y `name` de las sociedades con membresía activa del usuario de la transacción, y nada sin usuario válido.

**Cambio de sociedad.** `POST /company` aplica la comprobación de `Origin` y acepta el identificador solo si figura en esa lista.

**Alternativa: sociedad en las reclamaciones del JWT** (hook de token personalizado). Cambiar de sociedad obligaría a reemitir el token. Además, la membresía ya se revalida en cada sentencia, así que el JWT no aportaría autoridad y sí una copia que puede quedar obsoleta.

### Secretos y usuarios de desarrollo

`db:reset` genera en cada recreación dos archivos no versionados con permisos `0600` en `.atlas/`, separados por consumidor (SR-D-02):

| Archivo | Contenido | Consumidores |
|---|---|---|
| `auth.env` | Secreto de firma JWT y contraseña de `supabase_auth_admin`. | Auth y el script de recreación. |
| `app.env` | URL de la pasarela, clave `anon` (firmada una vez por el script y guardada como valor), URL de conexión de `atlas_app` con su contraseña, `ATLAS_APP_ORIGIN` y la clave `ATLAS_HMAC_KEY` del limitador y los registros. | Solo la aplicación. |

Reglas:
- La aplicación rechaza arrancar si su entorno contiene el secreto JWT o la contraseña de `postgres`.
- Los valores se pasan a Compose por el entorno del proceso, sin un `env_file` común. Se mantienen `--env-file /dev/null` y el filtro de `COMPOSE_*`.
- El script valida el formato de cada valor leído antes de usarlo.
- Ninguna variable `NEXT_PUBLIC_*` contiene secretos.
- `.gitignore` excluye `.atlas/`; `.dockerignore` ya funciona como lista blanca.
- CI genera archivos efímeros en cada ejecución y enmascara sus valores con `::add-mask::`.

Para crear los usuarios ficticios, el script firma en memoria un token `service_role` de corta duración, llama a la API de administración de Auth local y lo descarta. La aplicación nunca usa `service_role`.

Usuarios y membresías de la semilla:

| Usuario | Membresías |
|---|---|
| `ana@atlas.test` | Atlas ES, en Madrid. |
| `bruno@atlas.test` | Atlas ES, en Madrid y Barcelona, con el rol `ADMIN`. Atlas CL, en Santiago. |
| `carla@atlas.test` | Membresía revocada en Atlas ES. |
| `diego@atlas.test` | Sin membresías. |

- **Dominio `.test`:** está reservado por el RFC 2606, así que nunca será un correo real.
- **Contraseñas:** una contraseña de desarrollo común, documentada en el README como valor sin valor de secreto, igual que la de PostgreSQL local.
- **Rol `ADMIN` de Bruno:** existe solo para demostrar permisos en la página protegida. El aprovisionamiento del primer administrador real se diseñará en `add-access-administration`.

La semilla vincula las membresías buscando a los usuarios por `lower(email)` en `auth.users`, con `is_sso_user = false`. Termina con un bloque `DO` que exige exactamente cuatro usuarios `@atlas.test` y el número esperado de membresías, delegaciones y asignaciones. Si falta alguno, `db:reset` falla en lugar de dejar pruebas que pasan por la razón equivocada (SR-D-12). La semilla solo se aplica a la base local del proyecto Compose de `db:reset`. Orden de `db:reset`:
1. Base de datos.
2. Auth y sus migraciones.
3. Migraciones propias.
4. Usuarios.
5. Semilla.

### Pantallas mínimas

Las pantallas usan componentes de servidor sin JavaScript de cliente y respuestas `Cache-Control: private, no-store`.

| Ruta | Contenido |
|---|---|
| `/login` | Formulario de correo y contraseña. |
| `/company` | Lista de sociedades propias y botón de elección. |
| `/` | Requiere sesión y sociedad. Muestra la sociedad activa, las delegaciones autorizadas y los permisos efectivos evaluados con `private.has_permission`, y el botón de cierre de sesión. |

`add-contextual-navigation` sustituirá estas pantallas.

### Dependencias

| Paquete | Motivo | Comprobación |
|---|---|---|
| `@supabase/ssr` 0.12.7 | Cookies de sesión y renovación en Next.js según la guía oficial de autenticación en servidor. | MIT. Depende de `cookie`. Requiere `@supabase/supabase-js` ^2.114.0. |
| `@supabase/supabase-js` 2.120.0 | Cliente de Auth que usa `@supabase/ssr`. Incluye clientes de PostgREST, Storage y Realtime que no usaremos. | MIT. Node 22 o posterior. Procedencia SLSA. Se instaló la 2.120.0 (2026-11-30, procedencia SLSA), la alternativa que propuso la revisión para no esperar a que la 2.120.1 cumpliera los 7 días (SR-R-04). Se descarta la 2.121.0, publicada el mismo día de la revisión (SR-D-10). |
| `pg` 8.23.1 y `@types/pg` 8.23.1 | Controlador PostgreSQL con pool y consultas parametrizadas. | MIT. `pg-native` es opcional y no se instala. |

**Política de espera (SR-D-10).** No se instala ninguna versión publicada hace menos de 7 días, salvo un parche de seguridad justificado. Antes de instalar hay que comprobar la fecha de publicación y que ninguno declara scripts de instalación, porque el contenedor usa `npm ci --ignore-scripts`, y revisar los cambios del bloqueo. Cada paquete entra con la versión exacta y npm 11.19.1. No se añade Zod: los formularios de este incremento tienen dos campos y se validan con comprobaciones explícitas. Zod llegará con los formularios de negocio.

### Pruebas

**pgTAP (`supabase/tests/session.test.sql`).**
- Atributos de `atlas_app`: `LOGIN`, `NOINHERIT`, sin `BYPASSRLS` ni `SUPERUSER`, sin privilegios propios. Una única pertenencia en `pg_auth_members`, a `authenticated`, con `inherit_option` falso, `set_option` verdadero y `admin_option` falso, y ningún rol miembro de `atlas_app`.
- Que `atlas_app` sin `SET ROLE` no lee ninguna tabla.
- `private.list_own_companies()` para Ana, Bruno, Carla, Diego, sin usuario y con un `sub` no válido. Que no depende de `app.company_id` y que `anon` no puede ejecutarla.
- Catálogo de la función: `SECURITY DEFINER`, `search_path` vacío y sin `EXECUTE` público.

**Integración HTTP (`tests/session.test.mjs`, `npm run test:session`).** La prueba:
1. Arranca un proyecto Compose propio (base, Auth y pasarela) en puertos libres de 127.0.0.1.
2. Ejecuta el reset completo.
3. Compila y arranca la aplicación con `next start`.
4. Recorre los escenarios con `fetch` y un almacén de cookies propio.
5. Retira siempre contenedores y volúmenes.

Escenarios:

| Caso | Resultado esperado |
|---|---|
| Página protegida sin sesión | Redirección a `/login` sin datos. |
| Credenciales correctas, erróneas o de usuario desconocido | Sesión y cookies `HttpOnly` en el primer caso; mismo mensaje genérico en los otros. |
| `POST` sin `Origin` o con otro origen | 403 sin sesión ni cambio de sociedad. |
| Ana elige Atlas ES | Ve Madrid y ningún dato de Barcelona ni de Atlas CL. |
| Ana fuerza en la cookie o el formulario el UUID de Atlas CL | Rechazo, cookie descartada y ningún dato de Atlas CL. |
| Bruno alterna Atlas ES y Atlas CL | Cada vista muestra solo la sociedad activa, y `access.manage` solo en Atlas ES. |
| Carla y Diego | Inicio de sesión válido y lista de sociedades vacía. |
| Se revoca la membresía de Ana con la sesión abierta | La siguiente petición ya no muestra datos de Atlas ES. |
| Cierre de sesión y reutilización de las cookies antiguas | Rechazo y redirección a `/login`. |
| Cookie de sesión manipulada o de otro firmante | Rechazo. |
| Pool limitado a una conexión con peticiones alternas de Ana y Bruno | Ningún contexto heredado: cada petición ve solo lo suyo. |
| Error forzado dentro de `work` seguido de otra petición en la misma conexión | El ajuste local desaparece y la conexión sigue limpia. |
| `work` intenta `COMMIT`, `SET` o `set_config` | El envoltorio lo rechaza. |
| Fallos de inicio de sesión: usuario desconocido, contraseña errónea, usuario bloqueado con la contraseña buena o errónea | Misma respuesta, salvo las cabeceras de fecha, y diferencia de tiempos por debajo del umbral. |
| Fallos repetidos sobre una cuenta | A partir del cuarto, retroceso creciente con un máximo de 30 s. Los intentos que no evaluó GoTrue no alargan el retroceso. |
| Fallos ajenos sobre la cuenta de Ana | Ana entra con su contraseña tras, como máximo, el retroceso máximo. |
| 50 fallos con distintos `X-Forwarded-For` | Mismo trato que sin la cabecera. |
| Más intentos en espera que el máximo | Fallo genérico inmediato, sin contar. |
| Almacén lleno | No crece por encima del máximo. Se expulsan primero las entradas por debajo del umbral, y una clave nueva solo recibe el retroceso máximo si todas lo superan. |
| Cola de Ana llena con 3 intentos ajenos en espera | El intento de Ana recibe el fallo genérico, registrado como `limited`. Al liberarse la cola, Ana entra. |
| Paso del token `service_role` | Prueba estática: el servicio `users` no recibe variables de entorno, el token se envía por la entrada estándar y caduca en 60 s. Observar `ps` y `docker inspect` durante un `db:reset` sería una prueba con carreras; se sustituyó por esta comprobación del código. |
| Registro de un fallo | Contiene el HMAC estable del correo, que no coincide con su SHA-256 sin clave. |
| `query` con varias sentencias o sin array de parámetros | Rechazo. |
| Conexión con un rol de sesión forzado | Vuelve al pool como `atlas_app`. |
| Tras `db:reset` | El trabajo efímero no queda en marcha y la pasarela responde 404 en `/auth/v1/admin/users`. Un `db:reset` interrumpido no puede dejar administración publicada porque ningún servicio la publica: el trabajo usa `--rm`, no publica puertos y la pasarela no la reenvía. |
| Cookies del inicio de sesión | `HttpOnly`, sin `Max-Age` ni `Expires`. |
| Caducidades cortas en la prueba (`JWT_EXP` de 5 s, caducidad absoluta de 45 s e inactividad de 12 s) | Una sesión con actividad sigue tras la renovación y caduca tras la absoluta; una sesión inactiva deja de servir tras la inactividad y la duración del token; reutilizar el token de refresco anterior se rechaza y se registra. |
| Token de acceso caducado con un token de refresco válido | La renovación persiste y la segunda petición funciona. |
| Auth detenido | `/` no devuelve datos, y el cierre de sesión borra igualmente las cookies. |
| Cierre de sesión de Bruno e inicio de sesión de Ana | No se envía la sociedad anterior. |
| Rutas de la pasarela fuera de la lista blanca, incluidas las de administración | 404. |
| Cabeceras de `/login`, `/company` y `/`; `Host` falso; falta de `ATLAS_APP_ORIGIN` | Cabeceras presentes; la redirección no cambia; `POST` responde 403. |
| Entorno del proceso de Next, `.next/` y la imagen | Sin el secreto JWT, la contraseña de `postgres` ni los valores de `auth.env`. |
| Registros de la base tras `db:reset` y salida de las pruebas | Sin contraseñas ni tokens. |

El adaptador se prueba también en unidad con `node:test` y la eliminación de tipos integrada en Node 24, sin dependencias de prueba nuevas.

Para verificar que las pruebas pueden fallar, se repetirá la técnica de mutaciones en copias desechables, entre otras:
- quitar `SET LOCAL ROLE`;
- usar `set_config(..., false)`;
- saltarse la validación de la sociedad;
- aceptar un `Origin` distinto;
- validar la sesión solo leyendo la cookie;
- quitar el limitador de intentos;
- usar `x-forwarded-for` como clave;
- quitar `RESET ROLE`;
- conceder la pertenencia con `WITH INHERIT TRUE`;
- quitar `RESET ALL`;
- abrir la lista blanca de la pasarela.

## Implementación · desviaciones respecto al diseño

Ajustes descubiertos al implementar. No cambian las decisiones aprobadas.

- **Página protegida en `/workspace`.** La portada `/` sigue siendo pública porque la prueba de humo y la del contenedor la verifican sin configuración. Tras iniciar sesión se va a `/company`. La elección de sociedad es `POST /company/select`, porque una página y un manejador no pueden compartir ruta, y `GET /company/reset` borra una sociedad que ya no es válida, porque los componentes de servidor no pueden borrar cookies.
- **Protocolo extendido explícito.** `pg` usa el protocolo simple, que admite varias sentencias, cuando el array de parámetros está vacío. El adaptador envía las consultas de las operaciones con `queryMode: "extended"`. Una prueba de integración comprueba que `select 1; commit` se rechaza así.
- **Límites de tiempo en el rol.** `statement_timeout`, `lock_timeout` e `idle_in_transaction_session_timeout` se fijan en `atlas_app` en lugar de con `SET LOCAL`; `RESET ALL` los devuelve a esos valores.
- **Sin cancelación al abortar la petición.** `pg` no ofrece cancelar una consulta en curso desde el cliente del pool. El límite de 15 s por sentencia acota la espera.
- **Administración implícita de `atlas_app`.** En PostgreSQL 16 o posterior, quien crea un rol con `CREATEROLE` lo administra. `postgres` es, por tanto, miembro de `atlas_app` con `ADMIN` y sin `INHERIT` ni `SET`. pgTAP comprueba que ningún rol hereda ni puede asumir `atlas_app` y que solo `postgres` lo administra.
- **`SET ROLE` en pgTAP.** PostgreSQL autoriza `SET ROLE` contra el usuario de la sesión, así que una prueba que actúa como `postgres` no puede demostrar que `atlas_app` no asume otros roles. Esos casos se prueban con una conexión real de `atlas_app` en `tests/session.test.mjs`.
- **Comprobación de arranque.** `instrumentation.ts` se ejecuta al inicializar el servidor, justo después de anunciar que está listo; termina el proceso antes de servir ninguna página.
- **Puertos en las pruebas.** Con el puerto 0, Docker asigna otro al recrear un servicio. `reset` devuelve los puertos asignados para conservar la publicación.
- **Semilla incompleta.** `reset` admite una lista de correos para que `test:db` compruebe que la recreación falla si falta un usuario ficticio.
- **Correlación fijada por `proxy.ts`.** `proxy.ts` genera el identificador de cada petición y lo pasa a la página o al manejador en la cabecera interna `x-atlas-correlation-id`, sustituyendo cualquier valor del cliente. Así los eventos de la renovación y de la página comparten identificador y un cliente no puede elegirlo.
- **Pool de pruebas.** `ATLAS_DATABASE_POOL_MAX` fija el tamaño del pool; la prueba de integración usa 1 para que todas las peticiones compartan conexión.

## Risks / Trade-offs

- **Llamada a Auth en cada petición.** Añade latencia y hace de Auth una dependencia en tiempo real. Medir antes de producción y valorar `getClaims()` con claves asimétricas y un token más corto.
- **Límite de intentos en memoria y sin dirección del cliente.** Se pierde al reiniciar y no se comparte entre instancias. Solo frena por cuenta. Es aceptable solo en local; las condiciones previas al despliegue lo resuelven.
- **Retraso del titular por terceros.** Quien llene la cola de espera de una cuenta puede retrasar a su titular mientras dure el ataque, sin bloquearlo después. Riesgo residual aceptado en local.
- **Saturación de la pasarela (QA-V-01, SR-V-01).** La aplicación y cualquier proceso del equipo comparten el cubo del límite de la pasarela. Mientras alguien lo sature, las renovaciones y los inicios de sesión pueden fallar con la respuesta genérica; nunca se borran las cookies ni cuenta como fallo, y todo vuelve a funcionar al cesar. Riesgo residual aceptado en local, como SR-T-01.
- **Ventana tras la caducidad.** Hasta 15 minutos de token de acceso válido tras caducar la sesión (SR-R-02). Documentada; se revisará con `getClaims()` antes de desplegar.
- **Secretos locales.** Si alguien versionara `.atlas/` por error, solo afectaría al entorno local. `.gitignore` lo excluye y los archivos no se copian a la imagen.
- **CI más lenta y otra descarga desde ECR.** Se añaden la imagen de Auth, unos 50 MB, y la de nginx. El límite de frecuencia de `public.ecr.aws` ya hizo fallar una ejecución. Si se repite, valorar caché de imágenes en CI.
- **Divergencia con Supabase alojado.** La pasarela solo imita la ruta de Auth. Al desplegar habrá que validar cookies, dominio y renovación con el proyecto real.
- **Contenedor de la aplicación.** La imagen necesitará en ejecución las variables de Auth y de la base. `test:container` debe seguir pasando sin ellas: la página pública responde y las protegidas fallan cerradas.

## Migration Plan

Migración aditiva: el rol `atlas_app` y la función `private.list_own_companies()`. No modifica tablas existentes. La semilla añade usuarios y membresías ficticios. Revertir consiste en descartar la rama; en local, `db:reset` recrea la base completa.

## Revisión previa de seguridad

### Primera ronda · 21 de diciembre de 2026

`security_reviewer` revisó la primera versión de este diseño.
- **Veredicto:** FAIL. Ningún Critical ni High, 3 Medium y 10 Low.
- **Prototipo desechable:** levantó GoTrue `v2.199.0` y la base del repositorio para verificar empíricamente el registro, el cierre de sesión, el bloqueo, el borrado, el límite de intentos, el cambio de rol y los registros.
- **Código de los paquetes:** inspeccionó el código publicado de `@supabase/ssr` y `@supabase/auth-js`.

Cada hallazgo se incorporó a este diseño, a la especificación y a las tareas:

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-D-01 Sin límite de intentos: GoTrue no limita la contraseña sin `GOTRUE_RATE_LIMIT_HEADER` | Medium | Corregida la premisa. Límite por cuenta y por IP en el servidor, con un almacén compartido obligatorio antes de desplegar. Cabecera de GoTrue vacía y documentada. |
| SR-D-02 La aplicación recibiría el secreto de firma JWT | Medium | Secretos separados por consumidor. La aplicación usa la clave `anon` y rechaza arrancar con el secreto. |
| SR-D-03 Sesión sin caducidad absoluta y cookies de 400 días sin `HttpOnly` | Medium | Caducidad absoluta de 12 h y por inactividad de 1 h en GoTrue. Cookies de sesión `HttpOnly` sin `Max-Age`. |
| SR-D-04 Enumeración por tiempo y por `user_banned` | Low | Respuesta idéntica y tiempo mínimo igualado. Código real solo en los registros. |
| SR-D-05 Pasarela con toda la API de GoTrue | Low | Lista blanca de cuatro rutas. Administración solo en una pasarela temporal de `db:reset`. Opciones de GoTrue fijadas. |
| SR-D-06 Contraseña de `supabase_auth_admin` sin resolver y la de `atlas_app` en los registros | Low | Contraseña generada fijada como `supabase_admin`. Verificador SCRAM para `atlas_app`. Máscara en CI. |
| SR-D-07 Endurecimiento del rol y del adaptador | Low | `WITH INHERIT FALSE` comprobado en el catálogo, envoltorio de consultas, `RESET ALL`, tiempos máximos y manejo de errores del pool. |
| SR-D-08 Cabeceras, `Secure` y redirecciones | Low | Cabeceras contra marcos ajenos. `Secure` y redirecciones desde `ATLAS_APP_ORIGIN`. 403 sin origen configurado. |
| SR-D-09 Cierre de sesión y sociedad residual | Low | Ámbito `local` documentado. Cookies borradas aunque GoTrue falle. Sociedad borrada al iniciar sesión. |
| SR-D-10 `supabase-js` 2.121.0 publicado el mismo día | Low | Se fija la 2.120.1 con una política de espera de 7 días. |
| SR-D-11 Fallos de Auth y renovación fuera de `proxy.ts` | Low | `requireSession()` falla cerrado con un tiempo máximo. El `matcher` cubre todas las rutas. Prueba estática contra `getSession()`. |
| SR-D-12 Semilla vinculada por correo sin verificar | Low | Comprobación final de recuentos en la semilla. Búsqueda por `lower(email)`. Semilla solo local. |
| SR-D-13 Sin registro de eventos de seguridad de la sesión | Low | Registros estructurados sin secretos. |

Quedan por verificar durante la implementación:
- que GoTrue `v2.199.0` aplica las dos caducidades de sesión;
- la revocación por reutilización del token de refresco;
- cómo obtener la dirección del cliente en Next.js 16.

### Segunda ronda · 21 de diciembre de 2026

`security_reviewer` volvió a revisar el diseño corregido.
- **Veredicto:** FAIL.
- **Primera ronda:** cerrados los hallazgos SR-D-02 a SR-D-13. SR-D-01 sigue abierto por un riesgo nuevo.
- **Comprobaciones empíricas:** las caducidades de sesión de GoTrue, el efecto de `RESET ALL` sobre el rol y la cabecera `x-forwarded-for` en el código de Next.js 16.5.2.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-R-01 Dirección del cliente falsificable en Next.js y bloqueo de cuentas por terceros | Medium | Sin dirección en local. Retroceso por cuenta que frena sin rechazar, con un máximo de 30 s y evaluación en serie. Solo cuentan los fallos evaluados. Límite rígido por cuenta y cliente solo tras un proxy de confianza obligatorio para desplegar. Escenarios contra el bloqueo y contra la cabecera falsificada. |
| SR-R-02 La caducidad no invalida el token de acceso vigente | Low | Ventana documentada. Escenario redactado como «a más tardar `JWT_EXP` después». Prueba con ambos valores cortos. |
| SR-R-03 `RESET ALL` no restablece el rol y el filtro de texto se elude | Low | `RESET ROLE`, array de parámetros obligatorio y comprobación de `current_user` antes de `COMMIT`. |
| SR-R-04 2.120.1 tiene 6 días | Low | Instalación a partir del 2026-12-22 a las 12:46 UTC, con la fecha registrada en la tarea 4.1. |
| SR-R-05 La pasarela de administración temporal puede quedar publicada | Low | Se elimina. Los usuarios se crean desde un contenedor efímero en la red interna. |
| SR-R-06 Almacén sin límite | Low | Caducidad por ventana y máximo de 10 000 entradas que frena al llenarse. |
| SR-R-07 Hash del correo reversible | Low | HMAC con `ATLAS_HMAC_KEY`. |
| SR-R-08 Requisito de despliegue solo en el diseño | Low | Requisito en la especificación y tarea de reflejarlo en SECURITY.md y en la hoja de ruta. |

### Tercera ronda · 21 de diciembre de 2026

`security_reviewer` revisó solo los documentos. **Veredicto: PASS del diseño.** Los 21 hallazgos anteriores quedan cerrados y no hay nada Critical, High ni Medium. Se incorporaron sus tres Low:

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-T-01 Las colas acotadas niegan el inicio de sesión mientras dura el ataque, también de forma global | Low | Riesgo residual local ampliado al efecto global. Con proxy de confianza, colas contadas por cliente. Escenario de cola llena. |
| SR-T-02 Llenar el almacén frena a todos los usuarios nuevos | Low | Expulsión previa de las entradas por debajo del umbral y registro del llenado. |
| SR-T-03 Paso del token `service_role` al contenedor efímero | Low | Por la entrada estándar, con caducidad de 60 s y `--no-deps`. |

El PASS no cubre la implementación. La revisión de la implementación tendrá que verificar en ejecución:
- el aislamiento multiempresa;
- la renovación con rotación del token de refresco;
- el limitador;
- las mutaciones de la tarea 5.3.

## Revisión de la implementación

### Primera ronda · 21 de diciembre de 2026

Revisiones en paralelo de `qa_engineer` y `security_reviewer` sobre el árbol de trabajo, con stacks propios y peticiones reales.

- **QA:** FAIL. Un defecto Medium (QA-I-03) y escenarios sin una prueba que pudiera fallar.
- **Seguridad:** BLOCKED. Ningún Critical, High ni Medium, 3 Low. Las mutaciones aún no habían terminado.
- **Verificado por seguridad en ejecución:**
  - aislamiento entre sociedades con una sola conexión;
  - IDOR de la sociedad por cookie y por formulario;
  - renovación y rotación del token de refresco, incluida la revocación de la familia al reutilizarlo;
  - ambas caducidades;
  - origen y CSRF, cabeceras y caché;
  - secretos y permisos de sus archivos;
  - cadena de suministro.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| QA-I-03 y SR-I-03 (1) `/workspace` no registra la sociedad rechazada por la cookie | Medium y Low | Evento `company.rejected` con motivo `cookie` antes de redirigir. Comprobado en las pruebas de Ana y de la revocación. |
| SR-I-03 (2 y 3) Sin evento de reutilización del token de refresco ni identificador de correlación | Low | `proxy.ts` registra `session.refresh_rejected` con el código de Auth. Cada evento lleva un identificador de correlación por petición y, cuando procede, los identificadores internos de usuario y sociedad. La prueba comprueba la reutilización y que todos los eventos tienen correlación. |
| QA-I-04 Eventos casi sin comprobar | Medium | Comprobaciones de `origin.rejected`, `login.failure` (credenciales y usuario bloqueado), `login.success`, `company.selected`, `company.rejected`, `logout.error`, `login.limited` y `session.refresh_rejected`. La salida no contiene tokens (`eyJ…`) ni valores de cookies de sesión. |
| SR-I-01 Con el almacén lleno, una clave nueva no se evalúa en serie | Low | Entrada de desbordamiento compartida, en serie y con la cola máxima. Prueba unitaria con 20 intentos simultáneos. |
| SR-I-02 La pasarela permite adivinar contraseñas sin limitador, también desde páginas web | Low | La pasarela rechaza con 403 las peticiones con `Origin`, oculta las cabeceras CORS y limita las concesiones de token a 5 por segundo. Nueva condición previa al despliegue: Auth con su propio límite. Comprobado en la prueba de la pasarela. |
| QA-I-01 El registro abierto solo se probaba en la pasarela | Medium | La prueba llama a Auth por la red interna con el contenedor efímero y exige `422 signup_disabled`, también para el alta anónima. |
| QA-I-02 Sin prueba de la caducidad por inactividad | Medium | Fase con tiempos cortos (token de 5 s, absoluta de 45 s, inactividad de 12 s): sesión activa que sobrevive a la renovación y caduca tras la absoluta, y sesión inactiva que deja de servir. |
| QA-I-05 Secretos locales a medias | Low | Permisos `0700` y `0600` comprobados tras el `reset`. Prueba estática de `.gitignore` y de la lista blanca de `.dockerignore`. `test:container` comprueba que la imagen no contiene `.atlas/`. |
| QA-I-06 Filas del diseño sin prueba | Low | El paso del token se comprueba con una prueba estática del código, porque observar `ps` durante un `reset` daría una prueba con carreras. El `reset` interrumpido se justifica en la tabla de pruebas. |
| QA-I-07 Origen ajeno sin sesión | Low | Con la sesión y la sociedad de Bruno, un cierre de sesión y un cambio de sociedad con otro origen o sin origen responden 403 y `/workspace` sigue en Atlas ES. |
| QA-I-08 «Auth no disponible» solo con conexión rechazada | Low | `auth-core.ts` separa el cliente y la validación de Next.js. Pruebas unitarias con un Auth que responde 500, uno que no responde (tiempo máximo de 3 s) y uno inaccesible. |
| QA-I-09 Caché y páginas sin configuración | Low | Cabeceras y `Cache-Control` comprobados también en `/company` y `/workspace`. La cabecera de `next.config.ts` sí se aplica (`private, no-store`). Sin configuración, `/workspace` y `/company` redirigen a `/login`. |
| QA-I-10 Cookie manipulada por un motivo débil | Low | Se cambia el `sub` del token manteniendo el JSON válido y la firma original; Auth lo rechaza. |
| QA-I-11 Incoherencias de documentación | Low | Corregidas en la tarea 4.1, el diseño, la propuesta y la arquitectura. |

La segunda ronda de mutaciones detectó todos los mutantes salvo uno equivalente; ver la [evidencia](tasks.md#evidencia-local--21-de-diciembre-de-2026).

### Segunda ronda · 21 de diciembre de 2026

- **Seguridad:** FAIL por un Low nuevo; SR-I-01, SR-I-02 y SR-I-03 cerrados y verificados en ejecución.
- **QA:** BLOCKED; QA-I-01 a QA-I-11 cerrados, pero el árbol cambió durante su revisión.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-V-01 El límite de la pasarela respondía 429 y `auth-js` borraba las cookies al no poder renovar, sin registrar nada | Low | `limit_req_status 503`, que `auth-js` trata como reintentable. `proxy.ts` registra también los errores sin código (`AuthRetryableFetchError:503`). Prueba: con el token caducado y la pasarela saturada no se borran las cookies, y la sesión funciona al terminar. |
| Observaciones de correlación | — | `proxy.ts` genera el identificador y sustituye el del cliente. Prueba: un identificador enviado por el cliente no aparece en los registros. |
| QA-V-01 Una saturación también puede rechazar inicios de sesión legítimos | Low | Riesgo residual local documentado junto a SR-T-01. Prueba: durante la saturación, un inicio de sesión correcto entra o recibe la respuesta genérica registrada como error de Auth, y entra al terminar. |
| QA-V-02 Cambios no verificados tras la ejecución de QA | Proceso | `build` y `test:session` repetidos sobre el estado final (26 de 26) y mutaciones de los cambios. |

### Tercera ronda · 21 de diciembre de 2026

**Veredicto: PASS de seguridad y de QA**, sin hallazgos Critical, High ni Medium.
- **Seguridad:** verificó en ejecución que, con unas 561 000 peticiones de saturación, la sesión falla cerrada, no se borra ninguna cookie y se registran los eventos con la misma correlación; al terminar, la sesión vuelve a funcionar. Comprobó también que un identificador de correlación elegido por el cliente no llega a los registros.
- **QA:** repitió `test:session` sobre el árbol final (26 de 26) y anotó un Low no bloqueante, QA-W-01: la prueba de saturación no exigía que la saturación hubiera ocurrido. Se corrigió exigiendo al menos un 503 en la ráfaga, y `test:session` volvió a pasar (26 de 26).

Riesgos residuales aceptados en local: SR-T-01, SR-T-02, QA-V-01 y la ventana tras la caducidad (SR-R-02). El PASS se limita al uso local: antes de desplegar siguen siendo obligatorias las condiciones previas al despliegue.

