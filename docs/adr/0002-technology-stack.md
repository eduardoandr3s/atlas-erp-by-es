# ADR 0002 · Stack tecnológico

**Estado** — Decisión aprobada (D02). Arranque web aprobado. Supabase Auth local, la sesión en Next.js y el acceso a PostgreSQL con `pg` desde el servidor se implementan en [`add-authenticated-session`](../../openspec/changes/archive/2026-12-21-add-authenticated-session/design.md). Los módulos de negocio siguen pendientes.

## Contexto

El proyecto formativo necesita recorrer interfaz, datos y entrega con un equipo reducido.

## Alternativas

Una API y autenticación propias darían más control y aumentarían las responsabilidades de mantenimiento.

## Decisión

Adoptar el reparto de herramientas de la guía de arquitectura, con Next.js y TypeScript estricto sobre Supabase y PostgreSQL.

## Consecuencias y riesgos

Se reducen componentes operativos. Contener la dependencia de proveedor en adaptadores y comprobar versiones estables compatibles al instalar.

## Referencias

[Matriz de acuerdos](../PROJECT.md#decisiones) · [Guía técnica](../ARCHITECTURE.md) · [Fundamentos](../../openspec/specs/project-foundation/spec.md)
