# ADR 0009 · Identificación fiscal progresiva

**Estado** — Decisión aprobada (D09). Implementación pendiente.

## Contexto

El primer contacto puede preceder a la entrega de datos fiscales.

## Alternativas

Exigirlos en toda alta reduce duplicados pero dificulta registrar potenciales. Una entidad de oportunidades ampliaría el MVP.

## Decisión

Admitir alta sin identificación. Validar al informarla y exigirla según operación.

## Consecuencias y riesgos

Persisten homónimos. No fusionar automáticamente ni revelar identidades ocultas ante colisiones. La validación local no certifica titularidad.

## Referencias

[Matriz de acuerdos](../PROJECT.md#decisiones) · [Guía técnica](../BUSINESS_RULES.md) · [Escenarios de clientes](../../openspec/changes/add-customer-management/specs/customer-management/spec.md)
