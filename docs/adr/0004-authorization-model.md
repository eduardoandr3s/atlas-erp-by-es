# ADR 0004 · Autorización contextual

**Estado** — Decisión aprobada (D11). Modelo de datos y evaluación implementados. Administración desde la aplicación pendiente.

## Contexto

El mismo usuario puede consultar un centro y carecer de permiso para editarlo.

## Alternativas

Roles fijos simplifican la configuración. RBAC sin contexto no expresa el alcance de una instalación.

## Decisión

Evaluar rol configurable, acción, membresía, sociedad, delegación y estado conjuntamente en servidor.

## Consecuencias y riesgos

Aumentan las combinaciones de prueba. Verificar revocación y separación de permisos en cada ámbito. La granularidad de asignación se resolvió con la [autorización contextual](../../openspec/specs/contextual-authorization/spec.md): rol por membresía con delegación opcional. Ver el [diseño](../../openspec/changes/archive/2026-12-21-add-contextual-authorization/design.md).

## Referencias

[Matriz de acuerdos](../PROJECT.md#decisiones) · [Guía técnica](../SECURITY.md) · [Fundamentos](../../openspec/specs/project-foundation/spec.md)
