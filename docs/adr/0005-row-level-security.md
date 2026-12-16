# ADR 0005 · Aislamiento por fila

**Estado** — Decisión aprobada (D04). Implementación pendiente.

## Contexto

Las consultas de relaciones y recuentos pueden revelar centros restringidos.

## Alternativas

El filtrado exclusivo en cada consulta de servidor depende de que todos los caminos recuerden aplicar el filtro.

## Decisión

Añadir RLS en lectura y escritura de filas y relaciones al control del servidor. Denegar sin contexto vigente.

## Consecuencias y riesgos

El coste de políticas complejas exige medir consultas. Probar acceso directo, vínculos y totales con roles ordinarios sin bypass.

## Referencias

[Matriz de acuerdos](../PROJECT.md#decisiones) · [Guía técnica](../SECURITY.md) · [Fundamentos](../../openspec/changes/initialize-project-foundation/specs/project-foundation/spec.md)
