# Tasks

## 1. Diseño y aprobación

- [x] 1.1 Revisión de diseño de security_reviewer. Registrar hallazgos y resolución en design.md.
- [x] 1.2 Aprobación del propietario del alcance y de las decisiones señaladas en la propuesta.

## 2. Imagen y arranque

- [x] 2.1 Crear `.dockerignore` en modo lista blanca. Verificar que `.env`, `.env.local`, `.npmrc`, `.git`, `node_modules` y `.next` no entran en el contexto.
- [x] 2.2 Crear el `Dockerfile` multietapa con la imagen fijada por digest, `npm ci --ignore-scripts` y usuario `node`. Verificar compilación desde copia limpia, versiones efectivas y bloqueo intacto.
- [x] 2.3 Crear `compose.yaml` con solo lectura, `tmpfs`, sin capacidades, `no-new-privileges`, `init` y publicación en 127.0.0.1 con puerto configurable. Verificar arranque, salud y puerto alternativo.
- [x] 2.4 Verificar en copia desechable que un manifiesto incoherente con el bloqueo hace fallar la compilación.

## 3. Verificación automatizada

- [x] 3.1 Crear `tests/container.test.mjs` y el script `test:container`. Comprobar éxito, interfaz local, uid, escritura denegada, versiones y retirada de recursos.
- [x] 3.2 Comprobar en copia desechable que un contenido inesperado o un contenedor que no queda sano hacen fallar la prueba y que se retiran los recursos.
- [x] 3.3 Añadir el paso al flujo `quality` tras la prueba de humo y antes de la comprobación final del bloqueo.

## 4. Documentación y revisión

- [x] 4.1 Actualizar README (arranque con Docker, revisión manual de SR-04 y secuencia local), guía de arquitectura y hoja de ruta. Verificar enlaces.
- [x] 4.2 Ejecutar validación estricta de OpenSpec, comprobación de origen, auditoría, lint, typecheck, build, `npm test` y `npm run test:container`. Registrar resultados por escenario.
- [x] 4.3 Solicitar en paralelo revisión de qa_engineer y security_reviewer. Consolidar, corregir hallazgos confirmados, añadir regresiones y solicitar nueva revisión.
- [x] 4.4 Con autorización, publicar la rama y abrir la PR. Registrar la ejecución remota del flujo con el paso del contenedor.
- [x] 4.5 Con autorización, integrar en main, verificar la ejecución por push y solicitar aprobación para archivar. Al archivar, actualizar los enlaces a este cambio en README, docs/ARCHITECTURE.md y docs/ROADMAP.md.

## Nota sobre el orden

El propietario pidió continuar con el siguiente incremento y trabajar sin supervisión. La implementación se preparó en la rama de trabajo, sin commits, antes de su aprobación formal (1.2). Si el propietario rechaza el alcance o alguna decisión, basta descartar los cambios de la rama.

## Evidencia local · 20 de diciembre de 2026

Docker 29.10.1, Compose 5.8.1, Node 24.22.1 y npm 11.19.1 en Linux x86-64.

| Escenario | Comprobación y resultado |
|---|---|
| Imagen · Copia limpia | `docker build --no-cache` en una copia sin `node_modules` ni `.next`: éxito en 25 s, 819 MB en disco. SHA-256 del bloqueo sin cambios. El contenedor informa Node v24.22.1 y npm 11.19.1. |
| Imagen · Bloqueo incoherente | En una copia, TypeScript 6.0.2 frente al bloqueo 6.0.3: `npm ci` falla con EUSAGE, salida 1, sin imagen generada. |
| Imagen · Archivos locales sensibles | En una copia con `.env`, `.env.local`, `.npmrc`, `.git/config`, `node_modules/`, `.next/`, `src/.env`, `src/.npmrc`, `src/app/.env.local` y `src/app/.hid/f` ficticios, el contexto solo contiene el manifiesto, el bloqueo, las tres configuraciones y los cuatro archivos de `src/app`. |
| Ejecución · Arranque, puerto y escritura | `npm run test:container` pasa: sano, HTTP 200 con el contenido esperado en `127.0.0.1` y puerto libre, uid 1000, `/app` de root, escritura rechazada, `CapEff` y `CapBnd` a cero, `NoNewPrivs` 1, solo lectura, `CapDrop` ALL, `init`, sin modo privilegiado. |
| Verificación · Fallo detectable | En copias: página alterada, salud imposible, publicación en `0.0.0.0`, `read_only: false` y sin `no-new-privileges` hacen fallar la prueba con salida 1. Ningún contenedor ni red `atlas-erp-test-*` queda tras cada fallo. |
| Regresión SR-D-01 | Con `compose.override.yaml` (`privileged`, `0.0.0.0`) y `.env` (`COMPOSE_PROJECT_NAME`, `ATLAS_WEB_PORT`), `docker compose config` muestra la configuración alterada y la prueba aislada la ignora y pasa. |
| Regresiones de la revisión | En copias: socket de Docker montado, `seccomp=unconfined`, `pid: host`, directiva `# syntax=`, `COPY --from=busybox:latest` y `RUN --mount=from=busybox:latest` hacen fallar la prueba con salida 1. Con `DOCKER_HOST` inaccesible, el error agrega el fallo de `up` y el de la retirada. Tras la prueba, `atlas-erp-web:local` conserva su ID y no quedan contenedores, redes ni imágenes `atlas-erp-test-*`. |
| Regresiones de la verificación | En copias: `FROM` sangrado con otra base, `# syntax=` sangrada, `ADD` de URL, `VOLUME`, `label:disable`, `tmpfs` con `exec`, `sysctls`, `ADD` y `FROM` con barra de continuación y `# escape=` hacen fallar la prueba con salida 1, sin restos. |
| Secuencia completa | Repetida tras cada corrección. Comprobación de origen, regla del manifiesto, auditoría (0 vulnerabilidades), `npm ci`, `npm ls --all`, OpenSpec estricto, lint, typecheck, build, `npm test`, `npm run test:container` y bloqueo intacto: todos con salida 0. |

## Evidencia remota, integración y archivo · 21 de diciembre de 2026

El propietario autorizó publicar la rama, abrir la PR e integrarla, y el 21 de diciembre de 2026 aprobó el archivo del cambio, con lo que quedan aprobados el alcance y las decisiones de la propuesta (1.2).

| Escenario | Ejecución y resultado |
|---|---|
| PR abierta | [PR #4](https://github.com/eduardoandr3s/atlas-erp-by-es/pull/4), run [50750639687](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50750639687) sobre la cabecera `025a37b`. Los 22 pasos (18 del flujo y 4 del sistema) terminaron con éxito en 57 s, incluido «Verificar el contenedor». |
| Push a main | Tras integrar por squash, la run [50754460974](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50754460974) probó `dba06e1`. Los 22 pasos terminaron con éxito en 57 s. |
| Integraciones posteriores | Las runs [50755053218](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50755053218) (`fd0af0d`) y [50762935738](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50762935738) (`2c9d63d`) volvieron a superar «Verificar el contenedor». |
