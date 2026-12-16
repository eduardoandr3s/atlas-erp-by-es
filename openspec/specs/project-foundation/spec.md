# project-foundation Specification

## Purpose

Proporcionar a quienes mantienen Atlas ERP una referencia trazable para revisar decisiones de arquitectura, seguridad y alcance antes de implementar cada cambio.

## Requirements

### Requirement: Guía de entrada al proyecto
La documentación SHALL ofrecer desde README.md rutas de lectura en español hacia AGENTS.md, las seis guías de docs/ y los ADR, con ejemplos ficticios y estado real del proyecto.

#### Scenario: Incorporación al equipo
- **WHEN** una persona abre el índice desde una copia local
- **THEN** puede llegar mediante enlaces relativos válidos al alcance, arquitectura, datos, seguridad, reglas, hoja de ruta y decisiones sin depender de esta conversación

#### Scenario: Herramientas pendientes
- **WHEN** se consulta cómo ejecutar o probar Atlas ERP
- **THEN** se diferencian las herramientas previstas de las disponibles y se omiten instrucciones aún inexistentes

### Requirement: Decisiones rastreables
La documentación SHALL relacionar D01 a D13 con su acuerdo, guía responsable y ADR aplicable, distinguiendo decisiones acordadas, alternativas y asuntos pendientes.

#### Scenario: Trazabilidad de las delegaciones de un cliente
- **WHEN** se contrasta D07 con la propuesta add-customer-management
- **THEN** se localizan la delegación principal obligatoria y las cero o más adicionales autorizadas de la misma sociedad, con referencias a su justificación y escenarios

#### Scenario: Evolución de una decisión
- **WHEN** se consulta un ADR
- **THEN** se encuentran estado, contexto, alternativas, decisión, consecuencias, riesgos y referencias, incluida la decisión sucesora si procede

### Requirement: Arquitectura y dominio industrial
Las guías SHALL explicar el monolito modular, las responsabilidades del stack, la separación de capas y las relaciones de datos mediante un ejemplo industrial de España y Chile.

#### Scenario: Tercero con dos perfiles
- **WHEN** se sigue el ejemplo de un tercero cliente y proveedor de la misma sociedad
- **THEN** se distingue la identidad compartida de los permisos y estados de cada perfil y se explica por qué archivar uno conserva el otro

#### Scenario: Instalación y fiscalidad
- **WHEN** se revisa el alta de un potencial sin identificación fiscal en una sociedad que opera con clientes extranjeros
- **THEN** se distingue domicilio fiscal de instalación, dirección, contactos y delegación responsable, se describe la validación de NIF o RUT al informarlo y se exige identificación cuando corresponda a la operación

#### Scenario: Operación entre países
- **WHEN** se compara la configuración de dos sociedades
- **THEN** se documentan EUR y CLP con importes exactos, idioma, zona horaria y configuración fiscal independiente, junto con criterios de integridad, transacciones, idempotencia y concurrencia

### Requirement: Autorización y trazabilidad
La guía de seguridad SHALL especificar controles de servidor y aislamiento por fila, permisos configurables por sociedad, contexto de delegación y estado de negocio, con auditoría selectiva de negocio y seguridad.

#### Scenario: Cliente compartido
- **WHEN** el revisor examina una ficha compartida con instalaciones en dos delegaciones
- **THEN** encuentra casos de acceso permitido y denegado, revocación, identificadores manipulados y exposición indirecta por contactos, historial o recuentos, incluyendo una sociedad ajena

#### Scenario: Fallo de escritura
- **WHEN** se compara una operación confirmada con una denegación
- **THEN** se explica la atomicidad del evento de negocio, el registro independiente del rechazo y la exclusión de secretos y valores personales innecesarios

#### Scenario: Herramientas futuras de Atlas AI
- **WHEN** se revisa el acceso futuro del asistente
- **THEN** se requieren herramientas autorizadas por usuario, confirmación explícita de escrituras, trazabilidad y protección contra instrucciones maliciosas, sin SQL arbitrario generado por el modelo

### Requirement: Plan incremental verificable
La hoja de ruta SHALL distinguir la plataforma, el MVP inicial de clientes y el MVP industrial completo, indicando dependencias y referencias a historias, tareas y criterios de aceptación.

#### Scenario: Revisión del límite del MVP
- **WHEN** se recorre el flujo desde el alta hasta el cobro
- **THEN** se incluyen terceros, clientes, contactos, direcciones, instalaciones, delegaciones, seguridad y auditoría en el MVP inicial de clientes y se sitúan en cambios posteriores del MVP industrial completo los presupuestos, su aceptación, órdenes, técnicos, repuestos, finalización, factura simulada y cobro

#### Scenario: Preparación de una entrega
- **WHEN** se planifica un cambio sensible
- **THEN** se identifican aprobación, revisión previa de seguridad, pruebas positivas y negativas, aislamiento, controles de calidad y revisiones independientes, sin dar por superadas comprobaciones pendientes
