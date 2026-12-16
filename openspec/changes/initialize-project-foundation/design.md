# Design

## Context

El repositorio contiene AGENTS.md y OpenSpec sin especificaciones consolidadas ni aplicación. La planificación de add-customer-management ya integra D05–D10, incluida la delegación principal con cero o más adicionales. El objetivo formativo exige poder explicar por qué se eligió cada alternativa y detectar propuestas incompatibles.

## Goals / Non-Goals

La base permitirá revisar futuros cambios contra decisiones identificables. Quedan fuera el esquema físico, versiones concretas de paquetes, configuración de herramientas y ejecución de funcionalidades. La compatibilidad de versiones estables se comprobará al preparar el entorno.

## Decisions

### Responsabilidad de cada documento

| Referencia | Pregunta que responde |
|---|---|
| OpenSpec | ¿Qué comportamiento se exige y con qué escenarios se acepta? Los cambios en curso distinguen propuestas de especificaciones consolidadas. |
| ADR | ¿Por qué se eligió una alternativa y qué consecuencias tiene? Referencia los requisitos afectados. |
| README.md | ¿Por dónde empiezo y qué está disponible hoy? |
| PROJECT.md | ¿Para quién se desarrolla, qué dominios hay y dónde se encuentra cada acuerdo? |
| ARCHITECTURE.md | ¿Cómo cooperan los dominios, capas y herramientas? |
| DATABASE.md | ¿Cómo se representan relaciones, cardinalidades e invariantes? |
| SECURITY.md | ¿Qué amenazas cubre cada control y cómo se verifica? |
| BUSINESS_RULES.md | ¿Qué significan los términos y reglas compartidas del negocio? Enlaza los escenarios de cada capacidad. |
| ROADMAP.md | ¿En qué orden se entregan los hitos y qué dependencias tienen? Enlaza los cambios y sus tareas. |
| AGENTS.md | ¿Qué proceso, revisiones y autorizaciones exige el proyecto? |

Actualizar el contenido en su fuente y enlazarlo desde las demás. Por ejemplo, D07 se localiza en PROJECT, se justifica en el ADR 0007, se representa en DATABASE y se comprueba mediante los escenarios de clientes.

### Organización y trazabilidad

README.md será el índice. PROJECT.md contendrá la matriz D01–D13 con enlaces relativos al documento responsable y a los ADR aplicables. Frente a un manual único, separar por tema facilita que un cambio en permisos se revise sin duplicar la política en cada módulo. Los ADR en docs/adr/ tendrán identificador, nombre inglés, estado, contexto, alternativas, decisión, consecuencias, riesgos y referencias. Una sustitución enlazará ambas decisiones y preservará el razonamiento anterior.

| Acuerdo | Referencia principal | ADR propuesto o justificación |
|---|---|---|
| D01 Grupo industrial privado ES/CL | PROJECT | Alcance del producto, sin suscripciones SaaS |
| D02 Monolito modular | ARCHITECTURE | 0001-modular-monolith y 0002-technology-stack |
| D03 Sociedades, delegaciones y membresías | DATABASE | 0003-multi-company-architecture |
| D04 Visibilidad por delegaciones autorizadas | SECURITY | 0005-row-level-security |
| D05 Identidad común business_partners | DATABASE | 0006-shared-business-partners |
| D06 Perfiles de cliente y proveedor independientes | BUSINESS_RULES | 0006-shared-business-partners |
| D07 Una delegación principal y cero o más adicionales | DATABASE | 0007-customer-branch-assignment |
| D08 Instalaciones independientes con dirección, contactos y delegación responsable | DATABASE | 0008-customer-sites |
| D09 Identificación fiscal progresiva | BUSINESS_RULES | 0009-progressive-tax-identification |
| D10 Potencial, activo y archivado con restricciones comerciales futuras independientes | BUSINESS_RULES | 0010-customer-lifecycle |
| D11 RBAC configurable y contexto | SECURITY | 0004-authorization-model |
| D12 Auditoría híbrida, selectiva e incremental | SECURITY | 0011-audit-strategy |
| D13 MVP inicial de clientes para el sector industrial | ROADMAP | Frontera de entrega y dependencias |

### Límites técnicos

ARCHITECTURE.md mostrará cómo una solicitud pasa de presentación a caso de uso, dominio y adaptador de persistencia. El monolito permite transacciones locales y evita coordinación distribuida. Para evitar acoplamiento, cada dominio expone sus operaciones y controla sus escrituras. Documentar el stack por responsabilidad y justificar futuras dependencias adicionales.

- Next.js App Router, React y TypeScript estricto. Tailwind CSS, shadcn/ui, React Hook Form, Zod, TanStack Table y Recharts para interfaz, validación y visualización.
- Supabase Auth, PostgreSQL, RLS y Storage para identidad, datos y futuros archivos. Validación y autorización en servidor en cada operación.
- Docker, Vitest, Playwright, GitHub Actions y Vercel como destinos de planificación de entorno, pruebas, integración y despliegue. OpenAI API se reserva para Atlas AI.

DATABASE.md incluirá cardinalidades, pertenencia por sociedad, integridad de referencias y ejemplos de atomicidad, idempotencia y concurrencia. Distinguir país fiscal, país de instalación y configuración de la sociedad. Registrar idioma, zona horaria, fiscalidad y EUR/CLP por sociedad, importes exactos sin coma flotante y fechas de eventos en UTC. El modelo conceptual evita fijar migraciones antes de revisar los diseños de cada dominio.

### Revisión con ejemplos ficticios

Un cliente compartido por Madrid y Barcelona tiene una instalación en cada delegación. La ficha común es visible con permiso y coincidencia de delegaciones. El ejemplo de mínimo privilegio restringirá los datos exclusivos de Barcelona para un usuario de Madrid, incluidos contactos, totales y auditoría. Una membresía en Chile se evalúa por separado. Separar permisos de compartir, editar identidad y consultar proveedores previene ampliaciones accidentales de acceso. La matriz exacta de roles por delegación queda para autorización.

SECURITY.md explicará cómo el servidor aporta contexto y la base garantiza la escritura conjunta de cambio y evento. Un rechazo debe poder registrarse aunque se revierta la operación. Limitar valores históricos a campos justificados, evitar secretos y datos personales completos y distinguir actor humano de herramienta. Quedan pendientes los plazos de conservación y mecanismos de integridad adicionales.

### Secuencia de entrega

La hoja de ruta situará primero la documentación, el entorno, la calidad y la plataforma. Después distinguirá dos hitos acumulativos.

1. **MVP inicial de clientes (D13)**. Cubre terceros, clientes, contactos, direcciones, instalaciones, delegaciones, seguridad y auditoría. Una persona autorizada puede registrar al cliente y gestionar sus centros.
2. **MVP industrial completo**. Integra el primer hito con los cambios posteriores necesarios para crear y aceptar un presupuesto, generar una orden, asignar un técnico, consumir repuestos, finalizar el servicio, emitir una factura simulada y registrar el cobro.

El segundo hito describe el flujo objetivo. Cada ampliación requiere su propia aprobación. La gestión completa de proveedores, los bloqueos financieros, los informes avanzados y Atlas AI quedan fuera de D13. ROADMAP enlazará las historias, tareas y criterios de aceptación de OpenSpec conforme existan.

## Risks / Trade-offs

- Confundir acuerdo y funcionalidad disponible → marcar estado y evidencia por entrega y evitar comandos de arranque ficticios.
- Convertir sugerencias en obligaciones → identificar como pendientes la activación automática, reglas de archivo, roles por delegación y requisitos fiscales por documento.
- Divergencia entre ADR, guías y OpenSpec → comprobar enlaces y matriz de impacto al revisar cada cambio. Resolver discrepancias con el propietario antes de implementar.

## Migration Plan

Crear primero el índice y las guías, después los ADR y finalmente comprobar todas las referencias antes de presentar la entrega. No hay datos que migrar. Si se retira la propuesta, conservar los archivos preexistentes y revisar únicamente los documentos aportados por este cambio.
