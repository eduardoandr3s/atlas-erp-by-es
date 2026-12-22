# Tasks

## 1. Diseño y aprobación

- [x] 1.1 Revisión de diseño de security_reviewer (autenticación, sesión, base de datos, RLS y API). Registrar hallazgos y resolución en design.md. Primera ronda FAIL (3 Medium y 10 Low), segunda ronda FAIL (1 Medium y 7 Low) y tercera ronda PASS con 3 Low, todos incorporados.
- [x] 1.2 Aprobación del propietario de las decisiones señaladas en la propuesta. Aprobadas el 21 de diciembre de 2026, junto con el riesgo residual local SR-T-01.

## 2. Entorno local de Auth

- [x] 2.1 Servicio `auth` (GoTrue `v2.199.0` por digest) con las opciones fijadas del diseño y pasarela con lista blanca, solo en 127.0.0.1. Usuarios creados desde un contenedor efímero en la red interna, con el token por la entrada estándar. Verificar registro abierto, ruta no expuesta (incluida la administración tras un `db:reset` correcto o interrumpido) y las caducidades de sesión.
- [x] 2.2 Generación de `.atlas/auth.env` y `.atlas/app.env` con permisos `0600`, validación de formato y exclusión en `.gitignore`. Contraseña de `supabase_auth_admin` fijada como `supabase_admin` y verificador SCRAM para `atlas_app`. Verificar secretos locales y que los registros de la base no contienen contraseñas.
- [x] 2.3 Ampliar `db:reset` con el orden base, Auth, migraciones, usuarios y semilla, y la contraseña de `atlas_app`. Verificar el escenario de recreación con Auth.

## 3. Base de datos

- [x] 3.1 Migración con el rol `atlas_app` y `private.list_own_companies()`. Verificar con pgTAP atributos, pertenencia, ausencia de privilegios propios y la función para cada usuario ficticio.
- [x] 3.2 Semilla con usuarios ficticios `@atlas.test`, membresías, delegaciones, la asignación `ADMIN` de Bruno en Atlas ES y comprobación final de recuentos. Verificar el escenario de semilla incompleta.

## 4. Servidor y aplicación

- [x] 4.1 Instalar `@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.120.0, `pg` y `@types/pg` con npm 11.19.1. Verificar y registrar la fecha de publicación (al menos 7 días: `@supabase/supabase-js` 2.120.0 y sus subpaquetes, 2026-11-30; `@supabase/ssr` 0.12.7, 2026-09-08; `pg` 8.23.1, 2026-09-30; `@types/pg` 8.23.1, 2026-08-17), la ausencia de scripts de instalación, `npm audit` y la comprobación de orígenes del bloqueo.
- [x] 4.2 Adaptador `withContext` de solo servidor con `ValidatedSession`, envoltorio de consultas con parámetros obligatorios, comprobación de `current_user`, `RESET ALL` y `RESET ROLE`, tiempos máximos y manejo de errores del pool. Pruebas unitarias del orden de sentencias, el rechazo de control de transacción, la reversión y la destrucción de conexiones.
- [x] 4.3 Cliente de Auth de servidor con cookies forzadas, `requireSession()` con fallo cerrado, `proxy.ts` de renovación con `matcher` completo, comprobación de `Origin`, cabeceras de seguridad y rechazo de arranque con secretos ajenos. Verificar inicio, cierre (también con Auth caído), origen ajeno o sin configurar, marco ajeno, sesión manipulada, Auth no disponible, renovación y caducidad.
- [x] 4.4 Retroceso por cuenta con evaluación en serie, colas acotadas, almacén acotado, HMAC del correo, respuesta indistinguible con tiempo mínimo, registro de eventos y rechazo de arranque fuera del bucle local sin almacén compartido. Verificar intentos repetidos, bloqueo por terceros, cola llena, almacén lleno, dirección falsificada, credenciales no válidas, eventos sin secretos y almacén ausente fuera del entorno local.
- [x] 4.5 Sociedad activa: cookie, `POST /company/select`, `GET /company/reset` y validación por petición. Verificar sociedad ajena, cambio de sociedad y revocación con sesión abierta.
- [x] 4.6 Pantallas `/login`, `/company` y `/workspace` con permisos efectivos, sin JavaScript de cliente y con `Cache-Control: private, no-store`.
- [x] 4.7 Mantener `test:container` en verde sin variables de Auth: la página pública responde y las protegidas fallan cerradas.

## 5. Verificación automatizada

- [x] 5.1 `tests/session.test.mjs` (`npm run test:session`) con los escenarios del diseño, puertos libres y retirada de contenedores y volúmenes.
- [x] 5.2 Paso «Verificar la sesión» en `quality.yml` con secretos efímeros, después de la base de datos.
- [x] 5.3 Mutaciones en copias desechables: sin `SET LOCAL ROLE`, `set_config(..., false)`, sin validar la sociedad, `Origin` aceptado, sesión validada solo por cookie, sin limitador, `x-forwarded-for` como clave, `WITH INHERIT TRUE`, sin `RESET ALL` o `RESET ROLE` y pasarela abierta. Cada una debe hacer fallar las pruebas.

## 6. Documentación y revisión

- [x] 6.1 Actualizar README (usuarios ficticios y arranque), ARCHITECTURE, DATABASE, SECURITY, ADR afectados y la hoja de ruta, incluidas las condiciones previas al despliegue y la ventana tras la caducidad de la sesión. Verificar enlaces.
- [x] 6.2 Ejecutar la secuencia completa de controles y registrar resultados por escenario.
- [x] 6.3 Solicitar en paralelo revisión de qa_engineer y security_reviewer, consolidar, corregir, añadir regresiones y solicitar nueva revisión.
- [x] 6.4 Con autorización, publicar la rama, abrir la PR y registrar la ejecución remota.
- [x] 6.5 Con autorización, integrar, verificar en main y solicitar aprobación para archivar.

## Evidencia local · 21 de diciembre de 2026

Docker 29.10.1, Compose 5.8.1, Node 24.22.1, npm 11.19.1. PostgreSQL 17.12 de `supabase/postgres:17.12.0.009`, GoTrue `v2.199.0` y nginx 1.30.9, todos fijados por digest.

| Comprobación | Resultado |
|---|---|
| Origen del bloqueo, `npm audit` y `npm ls --all` | Correctos, sin vulnerabilidades. Ningún paquete declara scripts de instalación. |
| `validate:specs`, `lint`, `typecheck` y `build` | Correctos. |
| `npm test` y `test:container` | Correctos: la portada pública no cambia y la imagen no contiene `.atlas/`. |
| `test:unit` | 35 pruebas: reglas de configuración, HMAC y eventos, filtro de sentencias, núcleo transaccional con cliente simulado, limitador (retroceso, ventana, serie, colas, almacén y desbordamiento), validación de la sesión ante un 500, un tiempo agotado o un Auth inaccesible, cookies, y comprobaciones estáticas. |
| `test:db` | 3 pruebas. Los cuatro archivos pgTAP pasan, `session.test.sql` con 21 aserciones. La recreación falla si falta un usuario ficticio. |
| `test:session` | 26 pruebas con Auth, base y aplicación reales, una sola conexión de base y todos los escenarios de la especificación, incluida la pasarela saturada. Duración unos 200 s. |
| Mutaciones | 31 mutantes válidos en copias desechables (detalle abajo): 30 detectados y 1 equivalente. |
| Revisión de la implementación | Primera ronda: QA FAIL (1 defecto Medium y huecos de cobertura) y seguridad BLOCKED (3 Low y mutaciones pendientes). Segunda ronda: seguridad FAIL (1 Low nuevo, SR-V-01) y QA BLOCKED (cambios durante su revisión y 1 Low, QA-V-01). Tercera ronda: PASS de ambos, con un Low de QA (QA-W-01) corregido. Todo corregido o documentado; ver el [diseño](design.md#revisión-de-la-implementación). |

**Mutaciones.** Cada una de estas mutaciones hace fallar la prueba indicada:

- **Prueba unitaria:**
  - quitar `SET LOCAL ROLE`;
  - `set_config(..., false)`;
  - quitar `RESET ALL` o `RESET ROLE`;
  - no comprobar `current_user` antes de confirmar;
  - enviar las consultas en protocolo simple;
  - quitar la serie de las claves desbordadas;
  - aceptar secretos en el arranque;
  - leer la sesión sin validarla (también la detecta la prueba estática).
- **`test:db`:**
  - `WITH INHERIT TRUE`;
  - `list_own_companies` sin exigir membresía activa;
  - semilla sin el recuento de usuarios.
- **`test:session`:**
  - no validar la sociedad elegida;
  - aceptar cualquier origen;
  - validar la sesión solo con la cookie, eludiendo la prueba estática;
  - quitar el limitador;
  - usar `x-forwarded-for` como clave;
  - abrir la pasarela;
  - cookies persistentes;
  - no igualar el tiempo de los fallos;
  - registro abierto en Auth;
  - sin caducidad por inactividad;
  - no registrar la sociedad rechazada;
  - pasarela sin rechazo de navegadores;
  - pasarela sin límite de frecuencia;
  - no registrar la renovación rechazada;
  - eventos sin correlación;
  - pasarela que responde 429 en lugar de 503;
  - no registrar los errores de Auth sin código;
  - aceptar la correlación enviada por el cliente.

Cuatro mutantes de la primera tanda se descartaron y se repitieron bien escritos:
- dos se «detectaban» porque no compilaban;
- uno tocaba una rama que no se ejecuta;
- uno colgaba la prueba, que ahora tiene un tiempo máximo.

El único superviviente es equivalente: quitar el borrado explícito de las cookies `sb-` al cerrar la sesión. `signOut({ scope: "local" })` de `auth-js` 2.120.0 ya borra la sesión local antes de llamar a Auth, también con Auth caído. El borrado explícito se mantiene como defensa por si la biblioteca cambia.

## Evidencia remota, integración y archivo · 21 de diciembre de 2026

El propietario autorizó el commit, la publicación de la rama y la PR, y después la integración y el archivo del cambio.

| Escenario | Ejecución y resultado |
|---|---|
| PR abierta | [PR #8](https://github.com/eduardoandr3s/atlas-erp-by-es/pull/8), run [50901093267](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50901093267) sobre `b625ae4`. Los 25 pasos (21 del flujo y 4 del sistema) terminaron con éxito en 5 min 19 s, incluidos «Pruebas unitarias» y «Verificar la sesión». |
| Push a main | Tras integrar por squash, la run [50902224911](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50902224911) probó `9bd6e25`. Los 25 pasos terminaron con éxito en 5 min 8 s. |

