# Atlas ERP

Proyecto formativo de un grupo industrial ficticio que vende, alquila, instala y mantiene maquinaria y ascensores en España y Chile.

**Estado actual · Primera aplicación local.** La página inicial en español muestra el estado del proyecto. Funciona sin credenciales ni servicios de negocio. También puede [arrancarse con Docker](#arranque-con-docker). La [integración continua](#integración-continua) comprueba cada PR hacia `main` y cada push a `main`. Hay una [base de datos y un Supabase Auth locales](#base-de-datos-y-auth-locales) con sociedades, delegaciones, membresías y roles por delegación aislados por RLS. Con ellos la aplicación permite iniciar sesión con usuarios ficticios, elegir sociedad, ver las delegaciones y permisos efectivos y [administrar los accesos](#administración-de-accesos) de la sociedad, con un menú que solo ofrece las pantallas permitidas. Los módulos empresariales siguen pendientes. Ver también la [plataforma multiempresa](openspec/specs/tenancy-foundation/spec.md), la [autorización contextual](openspec/specs/contextual-authorization/spec.md), la [sesión autenticada](openspec/specs/authenticated-session/spec.md), la [administración de accesos](openspec/specs/access-administration/spec.md), la [navegación según permisos](openspec/specs/contextual-navigation/spec.md) y el [contenedor](openspec/specs/container-environment/spec.md). Ver [fundamentos](openspec/specs/project-foundation/spec.md) y [criterios de arranque](openspec/specs/local-web-app/spec.md).

## Arranque desde una copia limpia

Usa Node.js 24.22.1 (indicado en `.nvmrc`) y npm 11.19.1. Comprueba con `node -v` y `npm -v`. Desde la raíz, con acceso al registro de npm para la instalación inicial, ejecuta

```sh
npm ci
npm run dev
```

Abre <http://127.0.0.1:3100> y comprueba que aparece Atlas ERP. Ambos servidores escuchan solo en la interfaz local. Para probar otro puerto añade `-- -p 3101`. Detén el servidor con Ctrl+C antes de seguir.

## Validación local

```sh
npm run lint
npm run typecheck
npm run build
npm test
npm run test:unit
```

`test:unit` ejecuta con `node:test` las pruebas de `tests/unit`, que importan directamente el TypeScript del servidor. La comprobación de tipos genera primero los tipos de rutas de Next.js. La prueba de humo requiere una compilación actualizada. Arranca el servidor de producción en un puerto efímero, comprueba la respuesta HTTP y lo cierra. Para revisar manualmente la compilación, ejecuta `npm run start` y abre la misma dirección local. No se publica nada.

## Arranque con Docker

Alternativa que no depende de las versiones de Node y npm del equipo. Requiere Docker Engine y Docker Compose con `up --wait-timeout` (probado con Docker 29.10.1 y Compose 5.8.1) y acceso a Docker Hub y al registro de npm. Desde la raíz, ejecuta

```sh
docker compose up --build
```

Abre <http://127.0.0.1:3100>. Para usar otro puerto local, antepón `ATLAS_WEB_PORT=3101`. Detén el servicio con Ctrl+C y retíralo con `docker compose down`. La imagen compila la aplicación de producción con la versión de Node de `.nvmrc` y la de npm de `packageManager`, sin servidor de desarrollo ni recarga en caliente. Se ejecuta con un usuario sin privilegios, sistema de archivos de solo lectura y sin capacidades del kernel, y solo se publica en la interfaz local.

- La compilación instala desde el bloqueo sin la comprobación de origen ni la auditoría. Si cambiaste el manifiesto o el bloqueo, ejecuta antes los dos primeros comandos de la [secuencia de integración continua](#integración-continua).
- No crees `compose.override.yaml` ni un `.env` junto a `compose.yaml`. Compose los aplica automáticamente y pueden anular el endurecimiento o publicar el puerto en otras interfaces.
- `npm run test:container` construye y arranca la imagen con una etiqueta propia en un puerto libre e ignora esos archivos. Comprueba la respuesta, las versiones, el usuario, el solo lectura, las capacidades, los montajes, los espacios de nombres compartidos, la interfaz publicada y que el `Dockerfile` solo use la base fijada por digest. Al terminar retira su contenedor, su red y su imagen y conserva `atlas-erp-web:local`. Si se interrumpe a la fuerza, retira los restos con `docker compose -p <proyecto> down --rmi all`, donde el proyecto empieza por `atlas-erp-test-` y aparece en `docker compose ls --all`. Si se interrumpió antes de crear el contenedor, el proyecto no aparece: lista las imágenes con `docker image ls 'atlas-erp-web:atlas-erp-test-*'` y retíralas con `docker image rm`.

Las decisiones y sus límites están en el [diseño del cambio](openspec/changes/archive/2026-12-21-add-container-environment/design.md).

## Base de datos y Auth locales

Requiere Docker con Compose (probado con Docker 29.10.1 y Compose 5.8.1) y acceso a `ghcr.io` y Docker Hub. Las imágenes están publicadas para `linux/amd64` y `linux/arm64`; solo se ha probado la primera.

Las imágenes que falten se descargan antes de arrancar, con reintentos si el registro falla de forma temporal. Si no se consiguen, `db:reset` termina sin tocar la base anterior. La de PostgreSQL ocupa unos 735 MB comprimida y cada intento se corta a los 5 minutos: con una conexión de menos de unos 20 Mbit/s, descárgala antes con `docker pull` y la referencia completa de `supabase/compose.yaml`.

```sh
npm run db:reset      # recrea base y Auth con secretos nuevos, migraciones, usuarios ficticios y semilla
npm run dev           # aplicación en http://127.0.0.1:3100 con .atlas/app.env
npm run test:db       # base desechable con las pruebas pgTAP de supabase/tests
npm run test:session  # Auth, base y aplicación compilada desechables (requiere npm run build)
npm run db:stop       # detiene base y Auth y conserva el volumen
```

`db:reset` borra los datos anteriores. La base escucha solo en `127.0.0.1:54322` (cambia el puerto con `ATLAS_DB_PORT`) y la pasarela de Auth en `127.0.0.1:54321` (`ATLAS_AUTH_PORT`). La pasarela solo deja pasar la obtención de tokens, la consulta del usuario, el cierre de sesión y el estado; el resto de la API de Auth, incluida la administración, responde 404. Rechaza con 403 cualquier petición de un navegador (con cabecera `Origin`) y limita las concesiones de token a 5 por segundo. Conéctate a la base con el usuario `postgres` y la contraseña de desarrollo `atlas-local-only`, que no es un secreto y no debe reutilizarse fuera del equipo. Ese usuario omite RLS: para comprobar el aislamiento usa las pruebas o la aplicación, que trabajan como `authenticated`.

Cada `db:reset` regenera en `.atlas/` (no versionado, permisos `0600`) dos archivos separados por consumidor: `auth.env`, con el secreto de firma de Auth, solo para Auth y el script, y `app.env`, con la URL de Auth, la clave `anon`, la conexión del rol `atlas_app`, el origen y la clave HMAC de los registros, solo para la aplicación. `npm run dev` y `npm run start` cargan `app.env`. La aplicación se niega a arrancar si recibe el secreto de firma o la contraseña de `postgres`, y también fuera del bucle local, porque el límite de intentos aún no tiene almacén compartido. Tras cada `db:reset` las sesiones anteriores dejan de valer.

La semilla contiene Atlas ES y Atlas CL con sus delegaciones, un rol de administración en cada una, un rol sin permisos (`Consulta`) en Atlas ES y cuatro usuarios ficticios con la contraseña de desarrollo `atlas-local-password`, que no es un secreto:

| Usuario | Acceso |
|---|---|
| `ana@atlas.test` | Atlas ES, delegación Madrid. |
| `bruno@atlas.test` | Atlas ES (Madrid y Barcelona, con el rol de administración) y Atlas CL (Santiago). |
| `carla@atlas.test` | Membresía revocada: inicia sesión pero no ve ninguna sociedad. |
| `diego@atlas.test` | Sin membresías. |

El inicio de sesión frena los fallos repetidos por cuenta (a partir del cuarto, de 2 a 30 s de espera). Las sesiones caducan a las 12 h o tras 1 h sin actividad; el último token sigue valiendo hasta 15 min más.

### Administración de accesos

Para probarla, inicia sesión como `bruno@atlas.test`, elige Atlas ES y abre «Accesos» en el menú (`/access`):

1. Añade a `diego@atlas.test`, autorízale Madrid y asígnale el rol Consulta en Madrid.
2. Inicia sesión como Diego en otro navegador: ve Atlas ES y Madrid.
3. Con Bruno, revoca la membresía de Diego. En su siguiente petición, Diego pierde el acceso.
4. «Cambios recientes» muestra un evento por cada cambio.
5. Con `/access` abierto en Atlas ES, elige Atlas CL en otra pestaña y envía un formulario de la primera. No se aplica: la aplicación avisa de que estás en Atlas CL y te deja elegir sociedad.

Nadie puede cambiar sus propios accesos, y solo se conceden permisos que ya se tienen en el mismo ámbito. Con Atlas CL activa, o como Ana, el menú no ofrece «Accesos» y `/access` responde 404 con la misma página que una dirección inexistente. El alta exige que la cuenta ya exista: la aplicación no crea usuarios ni envía correos. Los intentos rechazados aparecen en la salida de la aplicación como eventos `access.denied`, `access.rejected` o `access.error`. Ver la [guía de seguridad](docs/SECURITY.md#administración-de-accesos).

### Problemas al recrear la base

Si una migración falla, `db:reset` termina con error y deja la base sin semilla: corrígela y repítelo. Los scripts ignoran a propósito un `compose.override.yaml` o un `.env` en `supabase/`. Si una ejecución se interrumpe, retira sus restos con `ATLAS_AUTH_JWT_SECRET=x ATLAS_AUTH_DB_PASSWORD=x docker compose -f supabase/compose.yaml --env-file /dev/null -p <proyecto> down --volumes`, donde el proyecto empieza por `atlas-erp-db-test-`, `atlas-erp-db-seed-test-` o `atlas-erp-session-test-` y aparece en `docker compose ls --all`. Los dos valores son marcadores que Compose exige para interpretar el archivo. El modelo y el contexto están en el [diseño de la base](openspec/changes/archive/2026-12-21-add-tenancy-foundation/design.md) y la sesión en el [diseño de la sesión](openspec/changes/archive/2026-12-21-add-authenticated-session/design.md).

Si npm ci detecta discrepancias, revisa el manifiesto y el bloqueo juntos. No omitas los controles de dependencias. Consulta [versiones y limitaciones](docs/ARCHITECTURE.md#primer-arranque-local).

## Integración continua

Consulta los [criterios de aceptación](openspec/specs/quality-pipeline/spec.md) y las [evidencias de validación](openspec/changes/archive/2026-12-20-setup-quality-pipeline/tasks.md).

El flujo [`quality`](.github/workflows/quality.yml) de GitHub Actions se ejecuta al abrir, reabrir o actualizar una PR hacia `main` y en cada push a `main`, también cuando solo cambia documentación. Usa las versiones de `.nvmrc` y `packageManager` y permisos de solo lectura. No recibe secretos del repositorio, solo el token automático de lectura de GitHub. Una revisión nueva de la misma PR cancela la ejecución anterior. Los pushes a `main` no se cancelan entre sí.

Tiene dos trabajos simultáneos: `quality`, con todos los controles salvo la sesión, y `session`, con la prueba de sesión, que es la más larga. Cada uno repite la preparación con sus controles de origen y auditoría. **Una revisión solo es válida si los dos están en verde.**

Para reproducirlo en local, con las mismas versiones, `jq` instalado y sin cambios pendientes en el manifiesto ni en el bloqueo, ejecuta en orden

```sh
# Comprueba package-lock.json y package.json antes de npm
bash .github/scripts/check-lockfile-sources.sh
npm audit --package-lock-only --audit-level=high --include=dev --registry=https://registry.npmjs.org/
npm ci --no-audit --prefer-online --registry=https://registry.npmjs.org/
npm ls --all > /dev/null
git diff --exit-code HEAD -- package.json package-lock.json
npm run validate:specs
npm run lint
npm run typecheck
npm run build
npm test
npm run test:unit
# Requiere Docker
npm run test:container
npm run test:db
npm run test:session
git diff --exit-code HEAD -- package.json package-lock.json
```

**Leer un fallo.** En la pestaña Actions, abre la ejecución y el trabajo en rojo, `quality` o `session`. Pueden fallar los dos, porque ninguno espera al otro. El registro muestra el evento y el SHA probado. En una PR es la fusión propuesta con `main` y también aparece el SHA de cabecera. El primer paso en rojo es la causa. Los siguientes de ese trabajo quedan omitidos y no cuentan como superados. Una ejecución cancelada o pendiente no acredita la revisión.

- Versiones de Node y npm: `.nvmrc` debe contener solo una versión X.Y.Z y `packageManager` debe tener el formato `npm@X.Y.Z`. El mensaje de error indica el archivo.
- Manifiesto. Si falla `package.json`, revisa la ruta indicada. Usa versiones, rangos o etiquetas del registro en las cuatro secciones de dependencias y en los `overrides`. Estos últimos admiten también referencias como `$ref`. Las URL, rutas, tarballs, alias y repositorios git pueden cambiar lo que instala npm aunque el bloqueo siga intacto. Ejecuta `bash tests/manifest-sources.sh` para comprobar la regla.
- Origen del bloqueo: se comprueba antes de cualquier comando npm. Falla si existe `npm-shrinkwrap.json`, `yarn.lock` o `.npmrc`, o si alguna entrada de `package-lock.json` no tiene la URL `resolved` del registro público para su ruta y versión, carece de integridad sha512 o usa `name`, `link` o `hasShrinkwrap`. El registro lista las claves afectadas. Suele indicar un bloqueo editado a mano o generado contra otro registro: regenéralo con npm 11.19.1 y revisa el diff antes de subirlo. Un bloqueo ausente, vacío o con JSON inválido también falla aquí.
- Instalación, árbol de dependencias o bloqueo: con `EUSAGE`, `ELSPROBLEMS` o un bloqueo modificado, el manifiesto y el bloqueo no concuerdan. Con `EINTEGRITY`, la integridad de una entrada no corresponde al tarball publicado: no regeneres el bloqueo a ciegas y revisa quién cambió esa entrada. Regenera el bloqueo solo con npm 11.19.1, como se explica en [integración continua](docs/ARCHITECTURE.md#integración-continua). Ante errores de red o del registro, como `ECONNRESET` o respuestas 5xx, reintenta sin tocar el bloqueo.
- Auditoría: hay avisos High o Critical o el registro no respondió. Revisa el aviso original antes de cambiar dependencias y no uses `npm audit fix --force`. Si falló el registro, reintenta cuando se recupere.
- Contenedor: el registro del paso incluye la salida de `docker compose`. Un fallo al descargar la imagen base desde Docker Hub suele ser transitorio: reintenta sin cambiar el digest. Si la prueba indica una aserción, el `Dockerfile` o `compose.yaml` han perdido una protección o la página cambió.
- Base de datos y sesión: «No se pudo descargar la imagen» indica un fallo del registro de imágenes, no de la base ni de las pruebas. Si se agotaron los intentos o el tiempo, relanza el trabajo más tarde. Si es un error definitivo, revisa la causa, que suele ser la referencia de la imagen.
- Resto de pasos: repite su comando en local.

**Límites.** Una ejecución verde no demuestra el aislamiento entre sociedades ni sustituye las revisiones de QA y seguridad. La auditoría puede cambiar de resultado al publicarse avisos nuevos aunque el bloqueo no cambie. Como el flujo ejecuta el código de la propia PR, revisa a mano los cambios en `.github/`, el manifiesto, el bloqueo, `.npmrc`, `.nvmrc`, `tests/`, `Dockerfile`, `.dockerignore`, `compose.yaml`, cualquier `compose.override.*`, `scripts/`, `supabase/`, `openspec/config.yaml` y la configuración de lint, TypeScript, Next.js y PostCSS, porque esos archivos alteran o ejecutan los controles. Por ahora el resultado no es obligatorio para fusionar. Exigirlo queda pendiente de decisión del propietario; en ese caso, la regla debe incluir los dos trabajos.

## Rutas de lectura

| Objetivo | Punto de entrada |
|---|---|
| Entender el negocio y localizar los once ADR | [Proyecto y matriz de decisiones](docs/PROJECT.md#decisiones) |
| Seguir un alta de cliente | [Arquitectura y herramientas previstas](docs/ARCHITECTURE.md) |
| Comprobar relaciones e integridad | [Modelo conceptual](docs/DATABASE.md) y [reglas de negocio](docs/BUSINESS_RULES.md) |
| Evaluar un acceso entre delegaciones | [Seguridad y auditoría](docs/SECURITY.md) |
| Planificar una entrega | [Hoja de ruta](docs/ROADMAP.md) y [criterios de revisión](AGENTS.md) |

## Trabajar con las propuestas

`npm ci` instala el CLI de OpenSpec como dependencia de desarrollo. Estas consultas permiten revisar la planificación desde la raíz sin instalación global. La opción `--no` impide que npx descargue un paquete distinto si falta el local.

```sh
npm run validate:specs
npx --no -- openspec list --json
npx --no -- openspec validate project-foundation --type spec --strict
npx --no -- openspec validate add-customer-management --strict
```

La validación comprueba los artefactos de planificación. El comportamiento de los módulos se demostrará con pruebas cuando se implementen.

Partir de `main` en una rama por cambio. Consultar las especificaciones, presentar la propuesta y obtener aprobación del propietario antes de implementar. Seguir las [revisiones y controles](docs/ROADMAP.md#calidad) y presentar evidencias para la aprobación final. El archivo, los commits, la publicación, la integración y los despliegues requieren autorización.
