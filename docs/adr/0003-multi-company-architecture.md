# ADR 0003 · Sociedades y delegaciones

**Estado** — Decisión aprobada (D03). Implementación pendiente.

## Contexto

Un usuario opera en varias sociedades con carteras distintas.

## Alternativas

Una base por sociedad reforzaría separación física pero multiplicaría migraciones y complicaría las membresías.

## Decisión

Compartir esquema con pertenencia explícita por sociedad, membresías y autorizaciones de delegación.

## Consecuencias y riesgos

Cada vínculo y reasignación debe conservar la sociedad. Probar claves cruzadas y conexiones reutilizadas para detectar fugas.

## Referencias

[Matriz de acuerdos](../PROJECT.md#decisiones) · [Guía técnica](../DATABASE.md) · [Fundamentos](../../openspec/changes/initialize-project-foundation/specs/project-foundation/spec.md)
