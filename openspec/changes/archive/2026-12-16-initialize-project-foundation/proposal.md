# Proposal

## Why

Atlas ERP necesita una referencia común para diseñar el flujo industrial desde el alta del cliente hasta el cobro simulado. La exploración resolvió trece decisiones. El equipo necesita localizar su justificación y contrastarlas con los próximos cambios sin depender del historial de conversaciones.

## What Changes

- Establecer una base documental en español para el grupo ficticio de España y Chile, con un índice de lectura y una separación explícita entre acuerdos, propuestas y capacidades disponibles.
- Definir límites de los dominios, responsabilidades del stack, modelo conceptual de datos, autorización, auditoría y reglas del MVP inicial de clientes y su papel en el flujo industrial completo.
- Vincular D01–D13 con documentos y registros de decisión arquitectónica (ADR) que expliquen alternativas, consecuencias y riesgos.
- Ordenar las épicas por dependencias y establecer cómo revisar, probar y mantener sincronizadas las decisiones en futuros cambios OpenSpec.

## Capabilities

### New Capabilities

- `project-foundation` — Referencia verificable de arquitectura, reglas empresariales y criterios de revisión para quienes diseñen y mantengan Atlas ERP.

### Modified Capabilities

## Impact

Al aplicar el cambio se prevén README.md, docs/PROJECT.md, docs/ARCHITECTURE.md, docs/DATABASE.md, docs/SECURITY.md, docs/BUSINESS_RULES.md, docs/ROADMAP.md y docs/adr/. Se conserva AGENTS.md.

La entrega será documental. La inicialización ejecutable de Next.js, dependencias, Docker, Supabase, migraciones, CI, despliegues y módulos funcionales se planificará por separado. La propuesta de clientes ya contempla D07. Este cambio documental solo comprobará su trazabilidad.
