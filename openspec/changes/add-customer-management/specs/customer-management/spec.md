# Spec Delta

## Purpose

Gestionar la identidad comercial y fiscal y los puntos de servicio de clientes industriales dentro de las delegaciones autorizadas de una sociedad.

## ADDED Requirements

### Requirement: Acceso por sociedad y delegación
El sistema SHALL exigir sesión, membresía activa en la sociedad seleccionada, autorización vigente en la delegación y permiso de lectura para toda consulta, incluidos contactos, direcciones, identificadores y auditoría. Cada escritura exige además el permiso de la operación.

#### Scenario: Cartera parcial
- **WHEN** una persona autorizada para A y C consulta una sociedad con delegaciones A, B y C
- **THEN** solo aparecen A y C en resultados, sugerencias y totales, sin datos de otras sociedades

#### Scenario: Acceso directo
- **WHEN** se solicita por identificador una ficha o contacto de otra sociedad o delegación no autorizada
- **THEN** la respuesta coincide con la de un recurso inexistente y no se modifica nada

#### Scenario: Cambio de contexto
- **WHEN** se cambia de sociedad con una consulta anterior pendiente
- **THEN** se descartan sus resultados y la selección anterior, incluso si hay membresía en ambas sociedades

#### Scenario: Pérdida de acceso
- **WHEN** falta sesión o se revoca la membresía, el permiso o la autorización de delegación
- **THEN** la siguiente operación afectada se deniega aunque el formulario estuviera abierto

### Requirement: Alta y mantenimiento
El sistema SHALL asociar un único perfil de cliente por tercero y sociedad. El alta requiere permiso de creación, tipo de persona, nombre o razón social, país fiscal ES o CL y delegación principal autorizada. El código automático será único por sociedad. La edición comercial requiere customers.update.

#### Scenario: Tercero existente
- **WHEN** se crea con autorización el perfil de cliente de un tercero que ya es proveedor
- **THEN** se reutiliza su identidad sin conceder acceso al perfil proveedor y archivar el cliente conserva el estado del proveedor

#### Scenario: Alta comercial
- **WHEN** se registran los datos mínimos de una persona física o jurídica sin identificador fiscal
- **THEN** se crea una ficha potencial con código y se indica que falta identificación fiscal

#### Scenario: Manipulación de pertenencia
- **WHEN** se intenta crear en una delegación ajena o cambiar sociedad, delegación o código mediante edición
- **THEN** se rechaza toda la operación

#### Scenario: Datos protegidos
- **WHEN** una edición general incluye cambios de nombre legal, tipo, país fiscal, giro, domicilio fiscal o identificadores sin los permisos de identidad o fiscalidad correspondientes
- **THEN** se rechaza el conjunto de cambios

### Requirement: Identificación fiscal
El sistema SHALL validar localmente los identificadores informados según su país emisor, normalizar su representación y garantizar unicidad por sociedad, país, tipo y valor normalizado, incluso en fichas archivadas.

#### Scenario: Cliente español
- **WHEN** una sociedad chilena registra un NIF español válido de persona física con DNI o NIE o de entidad
- **THEN** se conserva la identidad española independientemente de la sociedad emisora del futuro presupuesto

#### Scenario: Cliente chileno
- **WHEN** se registra un RUT válido con puntos, guion y verificador k minúscula
- **THEN** se reconoce la misma identidad al buscar sin separadores y con K mayúscula y se permite informar giro y comuna

#### Scenario: Control incorrecto
- **WHEN** se informa un NIF o RUT con control incorrecto
- **THEN** se señala el campo y se impide guardar sin afirmar verificación oficial

#### Scenario: Colisión entre delegaciones
- **WHEN** se intenta duplicar una identidad en otra delegación de la misma sociedad
- **THEN** se rechaza el alta con un mensaje genérico sin revelar datos de la ficha ni la delegación

#### Scenario: Sociedades distintas
- **WHEN** dos sociedades registran la misma identidad válida
- **THEN** cada una mantiene su propia ficha independiente

#### Scenario: Exigencia progresiva
- **WHEN** una operación exige identificación y el tercero carece de ella
- **THEN** se indica el dato pendiente y se impide esa operación conservando la ficha

### Requirement: Delegaciones del cliente
El sistema SHALL conservar exactamente una delegación principal y cero o más adicionales distintas de la misma sociedad. Compartir, retirar y cambiar la principal requieren autorizaciones específicas.

#### Scenario: Cliente compartido
- **WHEN** un usuario autorizado consulta dos delegaciones que comparten un cliente
- **THEN** ve una sola ficha en la cartera conjunta y el recuento incluye al cliente una sola vez

#### Scenario: Cambio de principal
- **WHEN** se sustituye la principal por otra delegación autorizada
- **THEN** el cambio queda auditado de forma atómica sin dejar dos principales ni ninguna

#### Scenario: Retirada con instalaciones activas
- **WHEN** se retira una delegación sin resolver sus instalaciones activas
- **THEN** se rechaza la operación y se mantienen las asignaciones

#### Scenario: Compartición indebida
- **WHEN** un editor sin permiso de asignación intenta compartir una ficha o se propone una delegación de otra sociedad
- **THEN** se rechaza la asignación sin ampliar la visibilidad

### Requirement: Contactos y ubicaciones
El sistema SHALL admitir varios contactos y direcciones fiscales, comerciales, de envío y de servicio del tercero, con un máximo de un contacto principal y una dirección predeterminada por tipo.

#### Scenario: Instalaciones independientes
- **WHEN** se añaden dos instalaciones y un contacto técnico a una ficha con domicilio fiscal
- **THEN** ambas instalaciones quedan disponibles sin cambiar el domicilio fiscal

#### Scenario: Referencia cruzada
- **WHEN** se intenta vincular una dirección o contacto de otro cliente
- **THEN** se rechaza la vinculación y se conservan las relaciones originales

### Requirement: Instalaciones independientes
El sistema SHALL permitir alta, consulta, edición, archivo y reactivación de instalaciones con código automático único por sociedad, nombre, dirección del tercero, delegación responsable asignada al cliente y varios contactos del tercero con un máximo de un principal.

#### Scenario: Contacto en dos centros
- **WHEN** se asigna un contacto a dos instalaciones del mismo cliente y se archiva una de ellas
- **THEN** se conserva la otra relación y la instalación archivada puede reactivarse con su código e historial

#### Scenario: Visibilidad parcial
- **WHEN** una persona autorizada solo en Madrid abre un cliente compartido con Barcelona
- **THEN** puede consultar la ficha común con permiso pero no las instalaciones de Barcelona ni sus direcciones o contactos exclusivos, eventos o recuentos, incluso por enlace directo

#### Scenario: Destino inválido
- **WHEN** se intenta reasignar una instalación a una delegación ajena al cliente o vincular datos de otro tercero
- **THEN** se rechaza la operación íntegra

### Requirement: Consulta y ciclo de vida
El sistema SHALL ofrecer una interfaz accesible en español con ficha, búsqueda por nombre, código o identificación, filtros por país, tipo, delegación y estado, ordenación y paginación. Los estados serán potencial, activo y archivado, independientes de futuras restricciones comerciales.

#### Scenario: Activación
- **WHEN** un usuario con customers.activate activa un potencial
- **THEN** se conserva su identidad, código, observaciones y relaciones y se registra la transición a activo

#### Scenario: Estados de interfaz
- **WHEN** se consulta la cartera en móvil o escritorio, con teclado y en ambos temas
- **THEN** se distinguen carga, ausencia de datos y error y los formularios identifican campos inválidos

#### Scenario: Cancelación
- **WHEN** se cancela la confirmación de archivo de un potencial o activo
- **THEN** la ficha permanece en su estado original

#### Scenario: Archivo confirmado
- **WHEN** un usuario con customers.archive confirma el archivo
- **THEN** la ficha se conserva en modo consulta bajo el filtro de archivados y desaparece del listado habitual y de la selección para nuevas operaciones

#### Scenario: Reactivación
- **WHEN** un usuario con customers.restore reactiva una ficha archivada
- **THEN** recupera su estado anterior y vuelve a estar disponible con el mismo código, contactos y direcciones

### Requirement: Consistencia y auditoría
El sistema SHALL guardar cada cambio y su evento de auditoría de forma atómica, tolerar reintentos y detectar ediciones concurrentes.

#### Scenario: Reintento de alta
- **WHEN** se repite una misma solicitud de alta tras perder la respuesta
- **THEN** queda una sola ficha y un solo evento incluso sin identificador fiscal

#### Scenario: Edición obsoleta o fallo de auditoría
- **WHEN** otra operación ya modificó la versión leída o falla el registro del evento
- **THEN** no se aplica ningún cambio parcial y se informa del conflicto o fallo

#### Scenario: Trazabilidad restringida
- **WHEN** se consulta el historial con customers.audit.read dentro del ámbito autorizado
- **THEN** aparecen actor, instante, operación, sociedad, delegación, ficha y nombres de campos modificados sin valores personales en el detalle del cambio

#### Scenario: Cambios seleccionados
- **WHEN** se modifica una asignación o estado y también cambia información personal
- **THEN** el evento conserva los valores anteriores y posteriores de estado o asignación y solo los nombres de los campos personales, sin secretos

#### Scenario: Intento denegado
- **WHEN** se deniega una modificación entre sociedades
- **THEN** no se guarda ningún cambio empresarial y el evento de seguridad se conserva por separado con acceso restringido
