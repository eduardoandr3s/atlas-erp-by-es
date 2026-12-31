# Hoja de ruta

Los hitos son acumulativos. Los fundamentos documentales están aprobados y archivados. Cada fase posterior requiere propuesta y aprobación propias. Las historias siguientes orientan la planificación. Los criterios verificables residen en los cambios OpenSpec enlazados.

## Hitos y dependencias

| Orden | Épica e historia | Dependencia y evidencia esperada |
|---|---|---|
| 0 | Como responsable técnico quiero localizar y defender cada decisión. | [Fundamentos](../openspec/changes/archive/2026-12-16-initialize-project-foundation/proposal.md), [tareas](../openspec/changes/archive/2026-12-16-initialize-project-foundation/tasks.md) y [aceptación documental](../openspec/specs/project-foundation/spec.md). |
| 1 | Como desarrollador quiero reproducir el entorno y las comprobaciones. | [Arranque local de Next.js](../openspec/changes/archive/2026-12-16-initialize-nextjs-app/proposal.md) aprobado y archivado. Ver [tareas](../openspec/changes/archive/2026-12-16-initialize-nextjs-app/tasks.md) y [aceptación](../openspec/specs/local-web-app/spec.md). La [integración continua](../openspec/specs/quality-pipeline/spec.md) está integrada en main y archivada. Ver [evidencias de la PR y de main](../openspec/changes/archive/2026-12-20-setup-quality-pipeline/tasks.md#verificación-remota-de-sec-impl-12-e-integración--20-de-diciembre-de-2026). El [contenedor local](../openspec/specs/container-environment/spec.md) está integrado y archivado. Ver [evidencias](../openspec/changes/archive/2026-12-21-add-container-environment/tasks.md). Hito completado. |
| 2 | Como administrador quiero otorgar acceso limitado a una sociedad y sus delegaciones. | Con entorno operativo, verificar sesión, membresías, roles, RLS, auditoría y navegación con dos sociedades ficticias y revocación. Integrados y archivados: [base de datos local y aislamiento de lectura](../openspec/specs/tenancy-foundation/spec.md) y [roles y permisos contextuales](../openspec/specs/contextual-authorization/spec.md). Ver evidencias de la [base](../openspec/changes/archive/2026-12-21-add-tenancy-foundation/tasks.md) y de la [autorización](../openspec/changes/archive/2026-12-21-add-contextual-authorization/tasks.md). También la [sesión autenticada](../openspec/specs/authenticated-session/spec.md), con Supabase Auth local, sesión en Next.js y contexto transaccional. Ver sus [evidencias](../openspec/changes/archive/2026-12-21-add-authenticated-session/tasks.md). También la [administración de accesos con auditoría](../openspec/specs/access-administration/spec.md). Ver sus [evidencias](../openspec/changes/archive/2026-12-31-add-access-administration/tasks.md). Incluye el rechazo de formularios abiertos en otra sociedad, con sus [evidencias](../openspec/changes/archive/2026-12-31-add-company-mismatch-guard/tasks.md). En curso, la [navegación según permisos](../openspec/changes/add-contextual-navigation/proposal.md), que cierra el hito. Antes de cualquier despliegue se exigen las [condiciones previas](SECURITY.md#despliegue). |
| 3 | Como comercial quiero registrar al cliente y sus centros autorizados. | Requiere plataforma y, antes, un cambio propio que incorpore pruebas de navegador con Playwright. [Alcance de clientes](../openspec/changes/add-customer-management/proposal.md), [historias y tareas](../openspec/changes/add-customer-management/tasks.md) y [escenarios](../openspec/changes/add-customer-management/specs/customer-management/spec.md). |
| 4 | Como comercial quiero presupuestar y registrar la aceptación. | Requiere cartera y catálogo. Planificar productos, presupuestos y pedidos y demostrar el vínculo entre oferta y aceptación. |
| 5 | Como coordinador quiero convertir la aceptación en trabajo verificable. | Requiere ventas e inventario. Planificar equipos, almacenes, órdenes y mantenimiento. Seguir técnico, repuestos y cierre. |
| 6 | Como responsable de cobros quiero conciliar un servicio finalizado. | Requiere servicio y reglas del documento. Demostrar trazabilidad entre cierre, factura simulada y cobro. |

## Frontera del producto

**MVP inicial de clientes (D13), hasta el hito 3.** Terceros, clientes, contactos, direcciones, instalaciones, delegaciones, seguridad y auditoría. La evidencia final del hito será gestionar una cartera y sus centros con visibilidad restringida.

**MVP industrial completo, hasta el hito 6.** Desde ese cliente, crear un presupuesto, aceptarlo, generar una orden de trabajo, asignar un técnico, consumir repuestos, finalizar el servicio, emitir una factura simulada y registrar el cobro. El recorrido debe poder reconstruirse sin duplicar movimientos por reintentos.

La gestión completa de proveedores y compras, contratos de alquiler, restricciones financieras, informes y Atlas AI tendrán planificación propia. Las fechas y el orden de esas ampliaciones quedan abiertos. Enlazar aquí cada futura propuesta cuando exista.

## Calidad

Seguir [AGENTS.md](../AGENTS.md). Esta secuencia explica cómo preparar la evidencia de entrega.

1. Identificar requisitos y ADR afectados, riesgos, archivos y criterios de aceptación. Obtener aprobación del propietario. Antes de implementar cambios sensibles solicitar revisión de diseño a `security_reviewer` y resolver riesgos relevantes.
2. En entregas de software ejecutar lint, typecheck, pruebas unitarias con Vitest, integración con PostgreSQL y RLS, recorridos Playwright, seguridad y análisis de dependencias según corresponda. Incluir escenarios positivos y negativos, aislamiento entre sociedades y delegaciones, revocación y concurrencia. El flujo `quality` automatiza en cada PR hacia main y push a main la instalación, OpenSpec, la auditoría, lint, tipos, compilación y prueba de humo. Su resultado es evidencia para las revisiones y no las sustituye.
3. Tras las comprobaciones iniciales, solicitar en paralelo revisión independiente a `qa_engineer` y `security_reviewer`. Consolidar evidencias, corregir hallazgos confirmados, incorporar regresiones y solicitar nueva revisión.
4. Vincular cada criterio con su evidencia. En documentación verificar enlaces, trazabilidad, inventario, vigencia de las afirmaciones y validación estricta OpenSpec. Distinguir comprobaciones no aplicables de verificaciones pendientes.
5. Aplicar los criterios de bloqueo de AGENTS.md, incluidas vulnerabilidades Critical o High sin resolver. Sincronizar guías y ADR afectados y presentar resultados y limitaciones al propietario. El cierre y el archivo requieren validación y autorización.
