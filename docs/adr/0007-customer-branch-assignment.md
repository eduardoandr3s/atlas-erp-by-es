# ADR 0007 · Asignación a delegaciones

**Estado** — Decisión aprobada (D07). Implementación pendiente.

## Contexto

Dos delegaciones atienden instalaciones diferentes del mismo cliente.

## Alternativas

Una única delegación dificulta la colaboración. Compartir con todas expone carteras sin autorización.

## Decisión

Una principal y cero o más adicionales autorizadas de la misma sociedad.

## Consecuencias y riesgos

Conservar una ficha sin duplicar recuentos. Serializar cambios de principal y comprobar instalaciones antes de retirar acceso. Compartir la ficha no comparte automáticamente los centros.

## Referencias

[Matriz de acuerdos](../PROJECT.md#decisiones) · [Guía técnica](../DATABASE.md) · [Escenarios de clientes](../../openspec/changes/add-customer-management/specs/customer-management/spec.md#requirement-delegaciones-del-cliente)
