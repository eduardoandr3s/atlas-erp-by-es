# Proposal

## Why

El [hito 1](../../../../docs/ROADMAP.md) exige reproducir el entorno y las comprobaciones. La aplicación ya se instala y verifica con Node y npm locales, y la integración continua repite esa secuencia. Falta la pieza de Docker prevista en la [guía de arquitectura](../../../../docs/ARCHITECTURE.md#herramientas-previstas): ejecutar la misma compilación en un contenedor con un sistema base fijado, sin depender de las versiones instaladas en el equipo de cada colaborador.

## What Changes

- Añadir un `Dockerfile` multietapa que instala desde el bloqueo, compila y ejecuta la aplicación con Node 24.22.1 y npm 11.19.1 sobre una imagen oficial fijada por digest.
- Ejecutar el contenedor con un usuario sin privilegios, sistema de archivos de solo lectura, sin capacidades del kernel y con comprobación de salud.
- Añadir `compose.yaml` para arrancar la aplicación con un único comando, publicada solo en `127.0.0.1:3100` y con puerto configurable.
- Limitar el contexto de compilación con `.dockerignore` en modo lista blanca para que no entren secretos, dependencias locales ni artefactos.
- Añadir una prueba automatizada del contenedor y ejecutarla también en el flujo `quality`.
- Documentar el arranque con Docker, sus límites y la verificación en README y en la guía de arquitectura.

## Capabilities

### New Capabilities

- `container-environment` — Imagen reproducible y endurecida de la aplicación y arranque local mediante Docker Compose.

### Modified Capabilities

- `quality-pipeline` — El flujo construye la imagen y verifica el contenedor tras los controles existentes.

## Impact

Nuevos `Dockerfile`, `.dockerignore`, `compose.yaml` y `tests/container.test.mjs`. Se modifican `package.json` (solo un script, sin dependencias nuevas), `.github/workflows/quality.yml`, README, la hoja de ruta y la guía de arquitectura. No se modifica el bloqueo. Se reutilizan los contratos de [arranque local](../../../specs/local-web-app/spec.md) y de [integración continua](../../../specs/quality-pipeline/spec.md).

Requiere Docker Engine con Compose v2 en el equipo y acceso a Docker Hub y al registro público de npm durante la compilación. El ejecutor `ubuntu-24.04` de GitHub ya incluye ambos.

**Exclusiones.** PostgreSQL, Supabase local y cualquier servicio de datos, que se planificarán con la plataforma del hito 2. Servidor de desarrollo con recarga en caliente dentro del contenedor. Publicación de imágenes en registros, firmas, SBOM y despliegues. El arranque con Node local sigue siendo el recorrido principal de desarrollo.

**Decisiones que requieren aprobación del propietario.** El alcance anterior, la imagen base `node:24.22.1-trixie-slim`, la instalación con `--ignore-scripts`, el modelo de ejecución con `next start` sin salida `standalone` y la ampliación del flujo `quality` con la prueba del contenedor. Ver alternativas en el [diseño](design.md).
