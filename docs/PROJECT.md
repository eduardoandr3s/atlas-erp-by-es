# Proyecto Atlas ERP

## Alcance

El grupo opera mediante sociedades españolas y chilenas. En un mismo contrato industrial pueden intervenir una oficina comercial, un centro de servicio y un equipo técnico. La cartera se organiza por sociedad y el servicio por ubicación. El objetivo formativo es poder justificar, mantener y comprobar cada decisión siguiendo una operación desde el alta hasta el cobro simulado. No se plantea comercializar suscripciones SaaS.

## Mapa de los quince módulos previstos

| Área | Módulos y responsabilidad |
|---|---|
| Plataforma | 1. Autenticación y autorización de sesiones y acciones. 2. Sociedades y delegaciones para el ámbito operativo. 3. Usuarios, roles y permisos para las asignaciones. |
| Comercial | 4. Clientes, proveedores y contactos para la identidad. 5. Presupuestos y pedidos de venta para la oferta y aceptación. |
| Suministro | 6. Productos, almacenes e inventario para existencias. 11. Compras para reposición. |
| Activos | 7. Maquinaria y equipos para unidades físicas. 8. Contratos de alquiler para disponibilidad y compromisos. |
| Servicio | 9. Órdenes de trabajo y servicio técnico para intervenciones. 10. Mantenimiento preventivo y correctivo para planificación y reparación. |
| Finanzas y análisis | 12. Facturación y cobros para documentos simulados y pagos. 13. Informes y dashboard para indicadores autorizados. |
| Transversales | 14. Atlas AI para asistencia mediante herramientas controladas. 15. Auditoría y seguridad para trazabilidad y protección. |

## Decisiones

Acuerdos aprobados para orientar el diseño. La [hoja de ruta](ROADMAP.md) distingue lo disponible de lo previsto. D01 y D13 delimitan producto. Los demás acuerdos enlazan su registro de decisión arquitectónica (ADR).

| ID | Acuerdo | Guía | ADR |
|---|---|---|---|
| D01 | Grupo industrial privado ES/CL | [PROJECT](#alcance) | Alcance de producto |
| D02 | Monolito modular por dominios | [ARCHITECTURE](ARCHITECTURE.md) | [0001](adr/0001-modular-monolith.md), [0002](adr/0002-technology-stack.md) |
| D03 | Sociedades, delegaciones y membresías | [DATABASE](DATABASE.md) | [0003](adr/0003-multi-company-architecture.md) |
| D04 | Visibilidad por delegaciones autorizadas | [SECURITY](SECURITY.md) | [0005](adr/0005-row-level-security.md) |
| D05 | Identidad común de terceros | [DATABASE](DATABASE.md) | [0006](adr/0006-shared-business-partners.md) |
| D06 | Perfiles independientes de cliente y proveedor | [BUSINESS_RULES](BUSINESS_RULES.md) | [0006](adr/0006-shared-business-partners.md) |
| D07 | Una principal y cero o más delegaciones adicionales | [DATABASE](DATABASE.md) | [0007](adr/0007-customer-branch-assignment.md) |
| D08 | Instalación con dirección, contactos y delegación responsable | [DATABASE](DATABASE.md) | [0008](adr/0008-customer-sites.md) |
| D09 | Identificación fiscal progresiva | [BUSINESS_RULES](BUSINESS_RULES.md) | [0009](adr/0009-progressive-tax-identification.md) |
| D10 | Potencial, activo y archivado con restricciones separadas | [BUSINESS_RULES](BUSINESS_RULES.md) | [0010](adr/0010-customer-lifecycle.md) |
| D11 | RBAC configurable con reglas de contexto | [SECURITY](SECURITY.md) | [0004](adr/0004-authorization-model.md) |
| D12 | Auditoría híbrida, selectiva e incremental | [SECURITY](SECURITY.md) | [0011](adr/0011-audit-strategy.md) |
| D13 | MVP inicial de clientes industriales | [ROADMAP](ROADMAP.md) | Alcance de producto |

## Mantenimiento

OpenSpec conserva requisitos observables y escenarios. Las guías explican su aplicación y los ADR justifican elecciones. Al revisar una propuesta, buscar los acuerdos afectados en esta matriz. Si contradice un acuerdo, resolverlo con el propietario antes de aplicar. Para sustituir un ADR, mantener su razonamiento, marcarlo como sustituido y enlazar el sucesor desde el original y viceversa. Actualizar los enlaces del índice y las referencias a OpenSpec al mover un cambio.

Los detalles marcados como pendientes o ejemplos de diseño necesitan su propia decisión antes de convertirse en requisitos. Ver las [reglas pendientes](BUSINESS_RULES.md#pendiente-de-aprobación).
