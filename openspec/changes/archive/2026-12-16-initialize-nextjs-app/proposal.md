# Proposal

## Why

Tras cerrar los fundamentos, el primer paso del [hito 1](../../../../docs/ROADMAP.md) es poder arrancar y verificar Atlas ERP desde una copia limpia. Una página mínima permite detectar incompatibilidades del entorno antes de incorporar sesiones o datos empresariales.

## What Changes

- Inicializar en la raíz una única aplicación Next.js con App Router, React, TypeScript estricto y Tailwind CSS según D02.
- Proponer npm, un archivo de bloqueo versionado y `src/app`. Registrar versiones estables compatibles al aplicar.
- Mostrar en español la identidad y el estado inicial del proyecto en la ruta raíz, sin servicios externos ni credenciales.
- Documentar instalación, desarrollo, lint, comprobación de tipos, pruebas y compilación. Verificar el recorrido HTTP local con una prueba de humo automatizada.

## Capabilities

### New Capabilities

- `local-web-app` — Arranque local reproducible, página inicial accesible y controles básicos de calidad.

### Modified Capabilities

## Impact

Afecta a los manifiestos y configuración web en la raíz, `src/app`, pruebas y guías de arranque. Requiere los [fundamentos](../../../specs/project-foundation/spec.md). Las referencias de documentación se actualizarán al implementar.

Se excluyen Supabase, autenticación, datos, interfaz empresarial, clientes, Docker, CI y despliegue. El cambio inicia el hito 1 y deja su automatización completa para una entrega posterior. Se solicita aprobación del alcance y de las elecciones técnicas del diseño.
