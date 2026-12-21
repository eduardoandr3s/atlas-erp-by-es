# Design

## Context

La revisión f184aac de `main` compila una página de servidor con Next.js 16.5.2 y la verifica con [una prueba HTTP](../../../../tests/smoke.test.mjs). El flujo [`quality`](../../../../.github/workflows/quality.yml) comprueba el origen del manifiesto y del bloqueo, audita, instala y repite los controles locales. No hay base de datos, secretos ni variables de entorno de aplicación. Aplican [ADR 0001](../../../../docs/adr/0001-modular-monolith.md) y [ADR 0002](../../../../docs/adr/0002-technology-stack.md), que ya incluyen Docker para reproducir el entorno local.

## Goals / Non-Goals

**Objetivos.** Construir desde una copia limpia una imagen que ejecute la misma compilación que el recorrido local, con versiones fijadas y privilegios mínimos. Arrancarla con un comando y verificarla automáticamente en local y en CI.

**Fuera de alcance.** Servicios de datos, Supabase local, recarga en caliente, publicación de imágenes, firmas, SBOM, escaneo de vulnerabilidades del sistema base y despliegue. La plataforma del hito 2 decidirá cómo se levantan PostgreSQL y Supabase en local.

## Decisions

### Imagen base

Usar la imagen oficial `node:24.22.1-trixie-slim` fijada por el digest de su índice multiplataforma, escrita literalmente en el `FROM` de cada etapa. Un `ARG` permitiría sustituirla con `--build-arg`. No se usa la directiva `# syntax=`, que descargaría el frontend de BuildKit por una etiqueta mutable: basta el frontend integrado de Docker. Coincide con `.nvmrc` e incluye npm 11.19.1, la versión de `packageManager`, así que no hace falta instalar otra versión de npm. Debian 13 (trixie) es la versión estable de Debian y glibc evita los binarios musl de SWC.

| Alternativa | Motivo para descartarla |
|---|---|
| `bookworm-slim` | Debian 12 pasa a soporte antiguo. Tamaño equivalente. |
| `alpine` | musl usa otros binarios de SWC y sharp y difiere del entorno de CI. |
| Distroless | Sin shell ni npm. Exige etapa intermedia y complica el diagnóstico en un proyecto formativo. |
| Solo etiqueta | La etiqueta puede reetiquetarse. El digest hace la compilación repetible y obliga a revisar cada actualización. |

El digest se obtuvo con `docker buildx imagetools inspect` y la anotación `org.opencontainers.image.source` apunta a `nodejs/docker-node`. Actualizar la versión exige cambiar a la vez `.nvmrc`, `packageManager` si procede y la etiqueta y el digest del `Dockerfile`, y la prueba del contenedor comprueba que las versiones de Node y npm coinciden.

### Compilación multietapa

1. **build.** Copia solo `package.json` y `package-lock.json` y ejecuta `npm ci --ignore-scripts --no-audit --prefer-online` contra el registro público explícito. Después copia la configuración y `src/` y ejecuta `npm run build`. Elimina `.next/cache`.
2. **runtime.** Parte de la misma imagen base, instala solo dependencias de producción con las mismas opciones y copia `.next` y `next.config.ts` desde la etapa anterior. Limpia la caché de npm.

`--ignore-scripts` es seguro hoy porque ninguna entrada del bloqueo declara `hasInstallScript`. Si una dependencia futura lo necesitara, la compilación fallaría o el binario faltaría y habría que justificarlo en su propio cambio. El paso de comprobación de origen y la auditoría del flujo `quality` se ejecutan antes de construir la imagen. En local, la secuencia del README ya indica ejecutarlos.

**Salida `standalone` descartada.** Reduciría la imagen copiando solo los archivos trazados, pero Next.js advierte que `next start` no funciona con esa salida y habría que cambiar `next.config.ts`, `npm run start` o la prueba de humo. Se prefiere no alterar el recorrido local aprobado. Revisarlo si el tamaño llega a ser un problema.

### Contexto de compilación

`.dockerignore` excluye todo y solo admite el manifiesto, el bloqueo, la configuración de Next.js, PostCSS y TypeScript y `src/`, sin sus archivos ni directorios ocultos (`src/**/.*`). Así no entran `.env*`, `.git`, `.codex`, `node_modules`, `.next`, `.npmrc` ni archivos de IDE aunque existan en la copia local. Un archivo nuevo necesario para compilar debe añadirse explícitamente.

### Ejecución endurecida

- `USER node` (uid 1000). Los archivos copiados pertenecen a root y no son modificables por el proceso.
- Compose aplica `read_only: true` con un `tmpfs` en `/tmp`, `cap_drop: [ALL]`, `no-new-privileges` e `init: true` para reenviar señales y recoger procesos.
- Next.js escucha en `0.0.0.0:3000` dentro del contenedor, necesario para el reenvío de puertos de Docker. Compose publica solo en `127.0.0.1:${ATLAS_WEB_PORT:-3100}`, que mantiene la frontera local de [local-web-app](../../../specs/local-web-app/spec.md). `ATLAS_WEB_PORT=0` asigna un puerto libre.
- `NODE_ENV=production` y `NEXT_TELEMETRY_DISABLED=1`. No se definen secretos ni variables de aplicación y el servicio no declara `env_file`, así que ningún `.env` llega al contenedor. Compose sí lee un `.env` junto a `compose.yaml` para interpolar variables como `ATLAS_WEB_PORT` o `COMPOSE_PROJECT_NAME`, y fusiona `compose.override.yaml` si existe. Ambos pueden anular el endurecimiento sin tocar `compose.yaml`. No forman parte del proyecto y la prueba los ignora.
- `HEALTHCHECK` con `fetch` de Node, sin añadir curl a la imagen.

### Verificación

`tests/container.test.mjs`, con el ejecutor de pruebas de Node y sin dependencias nuevas, ejecuta `npm run test:container`:

1. Comprueba que todas las instrucciones `FROM` del `Dockerfile`, incluidas las sangradas, usan la misma imagen `node` de la versión de `.nvmrc` con digest literal, que no hay directivas `# syntax=` ni `# check=`, ni `ADD` ni `VOLUME`, y que `COPY --from` y `RUN --mount=from` solo nombran etapas propias. Otros cambios del `Dockerfile`, como descargas dentro de `RUN`, quedan para la revisión manual.
2. Ejecuta `docker compose --file compose.yaml --env-file /dev/null up --build --wait --wait-timeout 120` con un nombre de proyecto y una etiqueta de imagen únicos (`ATLAS_IMAGE_TAG`), `ATLAS_WEB_PORT=0` y sin variables `COMPOSE_*` heredadas, para que un override o un `.env` local no alteren lo que se verifica y la imagen `atlas-erp-web:local` no se sustituya.
3. Obtiene el puerto publicado y comprueba que está ligado a `127.0.0.1`.
4. Verifica la misma respuesta HTTP que la prueba de humo.
5. Dentro del contenedor comprueba las versiones de Node y npm frente a `.nvmrc` y `packageManager`, uid distinto de 0, que `/app`, `.next` y `node_modules` pertenecen a root, que no puede escribir en `/app` y que `/proc/1/status` muestra `CapEff` y `CapBnd` a cero y `NoNewPrivs` a 1.
6. Con `docker inspect` comprueba la configuración efectiva: solo lectura, `CapDrop` igual a `ALL` sin añadidos, exactamente `no-new-privileges` como opción de seguridad, `init`, sin modo privilegiado, solo el `tmpfs` de `/tmp` sin permiso de ejecución, sin volúmenes, montajes, dispositivos, reglas de dispositivos ni `sysctls`, sin espacios de nombres `host` o de otro contenedor y todos los puertos en `127.0.0.1`.
7. Siempre, incluso si falla, `docker compose down --rmi all` del proyecto y comprobación de que no quedan contenedores, redes ni imagen. Un error de la retirada se agrega al de la verificación sin ocultarlo. La compilación tiene 420 s para dejar margen a la retirada dentro del límite de 600 s.

No forma parte de `npm test` para no exigir Docker en el recorrido local básico.

### Flujo `quality`

Añadir al trabajo existente, después de la prueba de humo y antes de la comprobación final del bloqueo, un paso «Verificar el contenedor» que ejecuta `npm run test:container`. Reutiliza el árbol ya verificado y el ejecutor efímero. No inicia sesión en registros, no publica la imagen y no recibe secretos. Mantener un único trabajo evita repetir la preparación de versiones y conserva el orden en que los controles de origen y auditoría preceden a cualquier instalación.

## Risks / Trade-offs

- **Imagen base desactualizada.** Fijar el digest impide recibir parches del sistema base de forma automática. Revisarla al actualizar Node o ante avisos de Debian. El escaneo de la imagen queda fuera de este cambio y se propondrá con la publicación de imágenes.
- **Disponibilidad de Docker Hub.** Límites de descarga anónima o caídas pueden hacer fallar el paso. Reintentar sin modificar el digest.
- **Tiempo de CI.** La compilación añade del orden de uno a dos minutos. Se mantiene el límite de 15 minutos y se medirá en la PR.
- **Divergencia con el recorrido local.** El contenedor usa Linux glibc x64 o arm64. Una diferencia con macOS o Windows no invalida la verificación de CI.
- **Escritura en tiempo de ejecución.** Funcionalidades futuras como optimización de imágenes o ISR necesitarán un `tmpfs` o volumen para `.next/cache`. Ajustarlo en su cambio.
- **Arranque manual sin controles previos.** En local, `docker compose up --build` instala sin la comprobación de origen ni la auditoría. Lo mitigan la integridad sha512 del bloqueo, el registro explícito, `--ignore-scripts` y la exclusión de `.npmrc`. El README indica ejecutar antes la secuencia de controles.
- **Revisión manual.** `Dockerfile`, `.dockerignore`, `compose.yaml` y cualquier `compose.override.*` se añaden a la lista de archivos que alteran los controles y requieren revisión manual en cada PR (SR-04).

## Migration Plan

Tras la aprobación, implementar y verificar la secuencia local, después solicitar autorización para publicar la rama y probar la PR. Para revertir, retirar los archivos nuevos, el script y el paso del flujo. No hay datos que migrar.

## Revisión previa de seguridad

La revisión de diseño de security_reviewer, con el prototipo construido y arrancado, emitió PASS condicionado sin hallazgos Critical ni High. Confirmó el digest frente a Docker Hub, la publicación en `127.0.0.1`, uid 1000, `CapEff` y `CapBnd` a cero, `NoNewPrivs` e `init`, y que la CI con `pull_request` no amplía la frontera de confianza. Las condiciones se incorporaron antes de implementar:

- SR-D-01, Medium. Un `compose.override.yaml` o un `.env` local podían activar el modo privilegiado o publicar en `0.0.0.0` sin tocar `compose.yaml`. La prueba aísla la invocación y verifica la configuración efectiva. Se corrige la descripción de `.env` y se amplía la revisión manual.
- SR-D-02, Low. Escribir en `/app` falla por el solo lectura y no demostraba la propiedad ni las capacidades. Se añaden las comprobaciones de propiedad, `/proc/1/status` y `docker inspect`.
- SR-D-03, Low. La directiva `# syntax=docker/dockerfile:1` descargaba un frontend por etiqueta mutable. Se elimina.
- SR-D-04, Low. `ARG NODE_IMAGE` permitía sustituir la base. El `FROM` es literal y la prueba exige digest.
- SR-D-05, Low. Los archivos ocultos de `src/` entraban en el contexto. Se excluyen.
- SR-D-06, Low, por verificar. Los controles de origen y auditoría solo están garantizados en CI. Se documenta como riesgo y el README los antepone.

La cabecera `X-Powered-By: Next.js` es previa a este cambio y queda fuera de su alcance.

## Revisión de la implementación

qa_engineer y security_reviewer revisaron en paralelo y ambos emitieron PASS sin hallazgos Critical, High ni Medium. Seguridad dio por resueltos SR-D-01 a SR-D-05 con regresiones reproducidas y SR-D-06 como riesgo documentado. Los hallazgos Low se corrigieron así:

- SR-I-01. La prueba aceptaba el socket de Docker montado y `seccomp=unconfined`. Ahora exige solo el `tmpfs`, ningún perfil `unconfined`, ningún dispositivo y ningún espacio de nombres compartido.
- SR-I-02. `COPY --from=busybox:latest`, `RUN --mount=from=` y la directiva `# syntax=` superaban la prueba. Ahora se rechazan.
- SR-I-03 y QA-D-04. La prueba sustituía `atlas-erp-web:local` y dos ejecuciones simultáneas compartían etiqueta. Ahora usa `ATLAS_IMAGE_TAG` propio y retira su imagen.
- QA-D-01. El error de `down` en `finally` ocultaba el original. Ahora se agregan ambos.
- QA-D-02. Se comprueba también que no quedan redes.
- QA-D-03. Se acotan los tiempos de `up` y `down` y el README explica la retirada manual tras una interrupción forzada.
- QA-D-05. El README indica las versiones probadas de Docker y Compose y que `test:container` requiere Docker. Los enlaces al diseño del cambio se actualizarán al archivarlo. La lista blanca admite archivos no ocultos de `src/`, conforme a la especificación.

Durante su revisión, security_reviewer ejecutó `docker image prune -f`, que retiró imágenes sin etiqueta de todo el daemon local, sin afectar a imágenes con nombre. Se comunica al propietario.

En la verificación de las correcciones, ambos revisores emitieron PASS y dieron por resueltos SR-I-01 a SR-I-03 y QA-D-01 a QA-D-05. Señalaron hallazgos Low nuevos, ya corregidos:

- SR-R-01 y QA-R-01. Un `FROM` o una directiva sangrados eludían la comprobación, y BuildKit los acepta. Ahora se admiten espacios iniciales y todas las etapas deben compartir la misma base de la versión de `.nvmrc`.
- SR-R-02. Se aceptaban `label:disable`, un perfil seccomp propio, `tmpfs` con `exec`, reglas de dispositivos y `sysctls`. Ahora `SecurityOpt` debe ser exactamente `no-new-privileges:true` y se rechazan los demás.
- SR-R-03, informativo. Un `VOLUME` crearía un volumen escribible. Se rechaza en el `Dockerfile` y se exige que el contenedor no tenga montajes.
- QA-R-02. `ADD` con URL o git descargaba sin control. Se rechaza `ADD`.
- QA-R-03. El README explica cómo retirar la imagen de una prueba interrumpida antes de crear el contenedor.

Seguridad delimita lo que queda para la revisión manual SR-04: descargas dentro de `RUN`, `ONBUILD`, variables como `NODE_OPTIONS`, `include` o `extends` en `compose.yaml` y los archivos locales que la prueba ignora a propósito.

En la confirmación final, qa_engineer y security_reviewer emitieron PASS sin hallazgos Critical, High ni Medium y sin falsos positivos con variantes legítimas como `RUN --mount=type=cache`. Seguridad señaló un último Low, ya corregido:

- SR-V-01. Una barra invertida de continuación pegada a `ADD` o `FROM`, o la directiva `# escape=`, eludían las expresiones. La prueba une las líneas continuadas antes de comprobar y rechaza cualquier directiva del parser.
