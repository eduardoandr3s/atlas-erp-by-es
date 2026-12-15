# Tasks

## 1. Épica de preparación y seguridad

- [ ] 1.1 Confirmar aprobación del cambio y verificar que la documentación de initialize-project-foundation incluye AGENTS.md, README.md, docs/{PROJECT,ARCHITECTURE,DATABASE,SECURITY,BUSINESS_RULES,ROADMAP}.md y docs/adr/. Registrar dependencias pendientes antes de avanzar.
- [ ] 1.2 Verificar en entorno local sesión, membresías, delegaciones, permisos y auditoría con dos sociedades ficticias y dos delegaciones por sociedad. Comprobar revocación y ausencia de acceso por defecto.
- [ ] 1.3 Contrastar el diseño con los ADR de terceros, delegaciones múltiples, instalaciones, autorización y auditoría. Verificar los permisos de transición y la restauración del estado anterior con el propietario. Obtener revisión de security_reviewer y resolver riesgos relevantes antes de implementar, dejando constancia del resultado.

## 2. Épica de cartera aislada

- [ ] 2.1 Crear migraciones en supabase/migrations y probar desde una base local limpia claves compuestas, códigos únicos, principales y rechazo de vínculos cruzados.
- [ ] 2.2 Configurar privilegios y RLS de todas las tablas. Probar sin contexto, con acceso parcial, con membresía revocada, por API directa y reutilizando conexiones entre usuarios.
- [ ] 2.3 Crear reglas de dominio y esquemas Zod en src/modules/business-partners y src/modules/customers. Cubrir en Vitest altas mínimas, NIF por tipo, RUT con K, formatos equivalentes y controles incorrectos.
- [ ] 2.4 Implementar alta y edición transaccional con auditoría y permisos por campo. Probar reintentos, fallos de auditoría, versiones obsoletas, colisiones simultáneas y unicidad entre delegaciones con reutilización en otra sociedad.
- [ ] 2.5 Implementar alta potencial, activación, archivo y restauración del estado anterior. Verificar permisos independientes, conservación de relaciones, bloqueo de edición archivada y exclusión de archivados de nuevas operaciones.
- [ ] 2.6 Implementar consultas de listado, ficha e historial. Verificar paginación estable, filtros, búsqueda normalizada, totales autorizados y respuestas indistinguibles para recursos ajenos e inexistentes.

- [ ] 2.7 Reutilizar terceros autorizados al crear el perfil comercial. Verificar con una identidad ficticia compartida que editar o archivar el cliente conserva el perfil proveedor y no expone datos de compras.
- [ ] 2.8 Implementar asignaciones y cambio transaccional de principal. Probar concurrencia, delegaciones repetidas, retirada con instalaciones activas y rechazo de permisos combinados entre delegaciones.
- [ ] 2.9 Gestionar direcciones y contactos comunes y exclusivos. Probar vínculos N:M, límites de principales y denegación de consultas indirectas a datos ajenos.
- [ ] 2.10 Implementar instalaciones con código, dirección y responsable autorizado. Verificar alta, edición, reasignación, archivo y reactivación sin perder historial ni contactos compartidos.
- [ ] 2.11 Integrar auditoría híbrida de negocio y seguridad. Simular una reversión y una denegación y comprobar atomicidad, correlación, acceso restringido y ausencia de valores sensibles en el registro.
- [ ] 2.12 Comprobar con integración RLS que un cliente compartido figura una sola vez y que filtros, totales, contactos, direcciones y eventos respetan el ámbito de cada delegación.

## 3. Épica comercial y servicio técnico

- [ ] 3.1 Como comercial quiero localizar clientes en la sociedad activa. Construir listado en App Router y probar con Playwright filtros, carga, vacío, error y cambio de sociedad con respuestas tardías.
- [ ] 3.2 Como comercial quiero registrar una ficha con contactos y varias instalaciones. Probar alta, edición, validación en español y separación del domicilio fiscal en móvil y escritorio.
- [ ] 3.3 Como responsable fiscal quiero actualizar la identidad con autorización. Verificar en Playwright cambios ES y CL y rechazo en servidor de una solicitud manipulada sin permiso.
- [ ] 3.4 Como responsable de cartera quiero archivar, restaurar y consultar actividad según permisos. Probar confirmación, cancelación, navegación por teclado, foco y legibilidad en ambos temas.

- [ ] 3.5 Como responsable quiero activar potenciales y compartir clientes. Verificar en Playwright asignación de principal y adicionales, cambio de principal y rechazo de acciones no autorizadas.
- [ ] 3.6 Como coordinador quiero administrar centros y contactos. Verificar con Playwright que dos usuarios de delegaciones distintas solo acceden a sus instalaciones del mismo cliente.

## 4. Validación y entrega

- [ ] 4.1 Ejecutar lint, typecheck, Vitest, integración PostgreSQL, Playwright y análisis de dependencias. Vincular cada escenario con su evidencia y comprobar aislamiento con datos ficticios.
- [ ] 4.2 Solicitar revisiones independientes en paralelo a qa_engineer y security_reviewer. Consolidar hallazgos, añadir regresiones, corregir y repetir revisiones hasta superar los controles obligatorios.
- [ ] 4.3 Sincronizar documentación técnica, reglas y ADR con el resultado. Validar con openspec validate add-customer-management --strict y presentar evidencias al propietario antes de cualquier archivo o entrega externa.
