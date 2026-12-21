# ADR 0004 · Autorización contextual

**Estado** — Decisión aprobada (D11). Implementación pendiente.

## Contexto

El mismo usuario puede consultar un centro y carecer de permiso para editarlo.

## Alternativas

Roles fijos simplifican la configuración. RBAC sin contexto no expresa el alcance de una instalación.

## Decisión

Evaluar rol configurable, acción, membresía, sociedad, delegación y estado conjuntamente en servidor.

## Consecuencias y riesgos

Aumentan las combinaciones de prueba. Verificar revocación y separación de permisos en cada ámbito. Queda abierta la granularidad de asignación de roles. La [autorización contextual](../../openspec/changes/add-contextual-authorization/proposal.md), pendiente de aprobación, propone rol por membresía con delegación opcional.

## Referencias

[Matriz de acuerdos](../PROJECT.md#decisiones) · [Guía técnica](../SECURITY.md) · [Fundamentos](../../openspec/specs/project-foundation/spec.md)
