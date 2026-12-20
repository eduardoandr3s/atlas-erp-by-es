# Proposal

## Why

Atlas ERP ya se puede compilar y probar localmente. Para completar la parte de integración continua del [hito 1](../../../../docs/ROADMAP.md), el equipo necesita saber qué revisión pasó los controles y poder reproducir un fallo antes de integrar cambios en `main`.

## What Changes

- Proponer un flujo de GitHub Actions para solicitudes de integración hacia `main` y publicaciones en esa rama, incluidos cambios exclusivamente documentales.
- Instalar desde el bloqueo y ejecutar validación estricta de OpenSpec, auditoría de dependencias, lint, comprobación de tipos, compilación y prueba HTTP del resultado.
- Mostrar el resultado por paso y revisión. Una comprobación obligatoria fallida, pendiente o cancelada impide considerar válida la ejecución.
- Mantener la revisión independiente de QA y seguridad y las autorizaciones de [AGENTS.md](../../../../AGENTS.md). El resultado de CI aporta evidencia para esas revisiones.

## Capabilities

### New Capabilities

- `quality-pipeline` — Verificación automática, reproducible y con permisos mínimos de cambios destinados a la rama principal.

### Modified Capabilities

## Impact

Se reutilizan los contratos de [arranque local](../../../specs/local-web-app/spec.md) y [fundamentos](../../../specs/project-foundation/spec.md). Se prevén cambios en `.github/workflows/quality.yml`, la regla de origen del bloqueo en `.github/scripts/`, `package.json`, `package-lock.json`, README, hoja de ruta y la guía de arquitectura, donde se justifican las dependencias. Se propone incorporar OpenSpec como herramienta local de desarrollo para eliminar la dependencia del CLI global.

Requiere GitHub Actions habilitado y acceso al registro público de npm. Aprobados por el propietario el flujo, la dependencia y los criterios descritos en el [diseño](design.md). Se excluyen Docker, despliegues, cambios de permisos del repositorio, protección de ramas, integración automática, Supabase y funcionalidad de negocio.
