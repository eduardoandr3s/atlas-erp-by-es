# ADR 0011 · Auditoría híbrida

**Estado** — Decisión aprobada (D12). Implementada para los accesos: eventos transaccionales en la base y denegaciones en el registro de seguridad. Pendientes el resto de módulos, la conservación y las alertas.

## Contexto

Una modificación confirmada y un intento rechazado requieren evidencia con distinto comportamiento ante una reversión.

## Alternativas

Los campos de última edición pierden historia. Capturar todas las filas duplicaría información sensible.

## Decisión

Combinar contexto de aplicación y evento de negocio transaccional con registro independiente de denegaciones. Incorporar cobertura por fases.

## Consecuencias y riesgos

Correlacionar eventos sin duplicarlos. Limitar acceso y campos para evitar una segunda cartera de datos personales. Probar fallos de auditoría y reintentos. Las denegaciones no se guardan en la base en esta fase, para no necesitar una segunda conexión fuera de la transacción revertida. Ver el [diseño](../../openspec/changes/archive/2026-12-31-add-access-administration/design.md#7-denegaciones-en-el-registro-de-seguridad-aprobada).

## Referencias

[Matriz de acuerdos](../PROJECT.md#decisiones) · [Guía técnica](../SECURITY.md) · [Escenarios de clientes](../../openspec/changes/add-customer-management/specs/customer-management/spec.md)
