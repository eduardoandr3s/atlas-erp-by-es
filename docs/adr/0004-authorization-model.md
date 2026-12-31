# ADR 0004 · Autorización contextual

**Estado** — Decisión aprobada (D11). Modelo de datos, evaluación y administración de accesos implementados. Gestión de roles y permisos desde la aplicación pendiente.

## Contexto

El mismo usuario puede consultar un centro y carecer de permiso para editarlo.

## Alternativas

Roles fijos simplifican la configuración. RBAC sin contexto no expresa el alcance de una instalación.

## Decisión

Evaluar rol configurable, acción, membresía, sociedad, delegación y estado conjuntamente en servidor.

## Consecuencias y riesgos

Aumentan las combinaciones de prueba. Verificar revocación y separación de permisos en cada ámbito. La granularidad de asignación se resolvió con la [autorización contextual](../../openspec/specs/contextual-authorization/spec.md): rol por membresía con delegación opcional. Ver el [diseño](../../openspec/changes/archive/2026-12-21-add-contextual-authorization/design.md). La administración usa funciones de PostgreSQL con autorización propia en lugar de escrituras directas con RLS. Ver el [diseño de la administración](../../openspec/changes/archive/2026-12-31-add-access-administration/design.md).

## Referencias

[Matriz de acuerdos](../PROJECT.md#decisiones) · [Guía técnica](../SECURITY.md) · [Fundamentos](../../openspec/specs/project-foundation/spec.md)
