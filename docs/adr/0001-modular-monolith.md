# ADR 0001 · Monolito modular

**Estado** — Decisión aprobada (D02). Arranque web aprobado. Los módulos de negocio siguen pendientes.

## Contexto

Un alta afecta a terceros, clientes y auditoría en una misma operación.

## Alternativas

Los microservicios permitirían despliegues independientes a costa de coordinación distribuida. Una aplicación sin límites mezclaría responsabilidades.

## Decisión

Un despliegue y módulos de dominio con casos de uso explícitos y adaptadores externos.

## Consecuencias y riesgos

Se conserva la transacción local. El riesgo de acoplamiento se controla revisando que cada dominio sea dueño de sus escrituras.

## Referencias

[Matriz de acuerdos](../PROJECT.md#decisiones) · [Guía técnica](../ARCHITECTURE.md) · [Fundamentos](../../openspec/specs/project-foundation/spec.md)
