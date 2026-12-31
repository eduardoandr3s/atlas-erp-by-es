# access-administration Specification

## Purpose
Permitir que quien administra una sociedad otorgue y revoque accesos a sus miembros, delegaciones y roles solo dentro de ella, sin ampliar sus propios privilegios y con un evento de auditoría inalterable por cada cambio.

## Requirements

### Requirement: Operaciones de administración autorizadas
La base SHALL ofrecer operaciones para dar de alta, revocar y reactivar membresías, autorizar y retirar delegaciones y asignar y revocar roles en la sociedad activa. Cada operación SHALL exigir `access.manage` al usuario de la transacción en la sociedad activa, SHALL tomar el actor y la sociedad solo del contexto de la transacción y SHALL rechazar sin efectos cualquier membresía, delegación o rol que no pertenezca a la sociedad activa, con la misma respuesta que si no existiera. Los roles `anon` y `authenticated` sin el permiso SHALL NOT poder ejecutar con éxito ninguna operación.

#### Scenario: Administrador en su sociedad
- **WHEN** Bruno, con `access.manage` en Atlas ES, opera con Atlas ES como sociedad activa sobre la membresía de Ana
- **THEN** la operación se aplica y solo afecta a Atlas ES

#### Scenario: Usuario sin permiso
- **WHEN** Ana, sin `access.manage`, ejecuta cualquier operación con Atlas ES activa
- **THEN** la base la rechaza y los datos quedan intactos

#### Scenario: Permiso en otra sociedad
- **WHEN** Bruno, sin `access.manage` en Atlas CL, ejecuta una operación con Atlas CL como sociedad activa
- **THEN** la base la rechaza aunque tenga el permiso en Atlas ES

#### Scenario: Identificador de otra sociedad
- **WHEN** Bruno, con Atlas ES activa, indica una membresía, delegación o rol de Atlas CL, o un identificador inexistente
- **THEN** la base rechaza la operación con la misma respuesta en ambos casos y no modifica datos de ninguna sociedad

#### Scenario: Sin contexto o anónimo
- **WHEN** se ejecuta una operación sin sociedad activa, sin identidad válida o como `anon`
- **THEN** la base la rechaza o deniega el permiso

### Requirement: Alta, revocación y reactivación de membresías
Un administrador SHALL poder dar de alta en la sociedad activa a un usuario existente en Auth identificándolo por su correo, sin crear usuarios, y SHALL poder revocar y reactivar membresías de la sociedad activa. Revocar SHALL aplicar la revocación duradera de [contextual-authorization](../contextual-authorization/spec.md), y reactivar SHALL NOT restaurar delegaciones retiradas ni asignaciones revocadas.

#### Scenario: Alta de un usuario existente
- **WHEN** Bruno da de alta a Diego en Atlas ES con su correo, escrito con mayúsculas o espacios alrededor
- **THEN** Diego obtiene una membresía activa en Atlas ES, sin delegaciones ni roles, y puede elegir Atlas ES como sociedad

#### Scenario: Correo sin cuenta
- **WHEN** Bruno da de alta un correo que no corresponde a ningún usuario de Auth, o corresponde a un usuario de inicio de sesión único, sin confirmar, bloqueado o eliminado, o a varias cuentas que solo difieren en mayúsculas
- **THEN** la base rechaza el alta y no crea ninguna fila

#### Scenario: Usuario ya miembro
- **WHEN** Bruno da de alta a Ana, que ya es miembro activa de Atlas ES
- **THEN** la operación termina sin cambios, y si la membresía estuviera revocada la base rechaza el alta e indica que debe reactivarse

#### Scenario: Revocación y reactivación
- **WHEN** Bruno revoca la membresía de Ana, que tenía Madrid y un rol, y después la reactiva
- **THEN** tras la revocación Ana no accede a Atlas ES en su siguiente petición, y tras la reactivación conserva Madrid pero no recupera el rol

### Requirement: Delegaciones autorizadas y asignación de roles
Un administrador SHALL poder autorizar a una membresía activa una delegación activa de la sociedad activa y SHALL poder asignar a una membresía activa un rol activo de la sociedad activa, para toda la sociedad o para una delegación autorizada. SHALL poder retirar cualquier delegación autorizada y revocar cualquier asignación vigente, aunque la membresía esté revocada o la delegación o el rol estén inactivos. Las operaciones SHALL respetar las reglas de integridad y revocación de [tenancy-foundation](../tenancy-foundation/spec.md) y [contextual-authorization](../contextual-authorization/spec.md).

#### Scenario: Delegación y rol en Barcelona
- **WHEN** Bruno autoriza Barcelona a Ana y le asigna en Barcelona un rol cuyos permisos tiene
- **THEN** Ana ve Barcelona y obtiene en Barcelona los permisos de ese rol en su siguiente petición

#### Scenario: Retirada de delegación
- **WHEN** Bruno retira a Ana la delegación en la que tenía un rol
- **THEN** la asignación queda revocada en la misma transacción y Ana deja de ver la delegación

#### Scenario: Destinos no válidos
- **WHEN** Bruno autoriza una delegación inactiva, autoriza una delegación o asigna un rol a una membresía revocada, asigna un rol inactivo o asigna un rol en una delegación no autorizada a la membresía
- **THEN** la base rechaza la operación sin efectos

#### Scenario: Depurar antes de reactivar
- **WHEN** Bruno retira una delegación a la membresía revocada de Carla y después la reactiva
- **THEN** la retirada se aplica con su evento y Carla, reactivada, no ve esa delegación

#### Scenario: Revocar accesos inactivos
- **WHEN** Bruno retira a una membresía la delegación inactiva Zaragoza, o revoca una asignación vigente de un rol inactivo
- **THEN** la operación se aplica con su evento

#### Scenario: Estado ya alcanzado
- **WHEN** Bruno autoriza una delegación ya autorizada, retira una no autorizada, asigna un rol ya vigente en el mismo ámbito o revoca una asignación ya revocada
- **THEN** la operación termina sin cambios ni evento de auditoría

### Requirement: Sin autoescalada ni pérdida del último administrador
Ningún usuario SHALL administrar su propia membresía, sus delegaciones ni sus asignaciones. Un administrador SHALL asignar un rol solo si tiene en la sociedad activa cada permiso de sociedad del rol y cada permiso de delegación en todas las delegaciones que la asignación cubre: la indicada o, sin delegación, todas las autorizadas a la membresía destinataria, activas o no, y SHALL autorizar una delegación solo si tiene en ella cada permiso de delegación que la membresía destinataria obtendría por sus asignaciones sin delegación. Las operaciones de una misma sociedad SHALL serializarse, de modo que la sociedad conserve siempre al menos una membresía activa con `access.manage`.

#### Scenario: Autoadministración
- **WHEN** Bruno intenta revocar, reactivar, autorizar o retirar delegaciones o asignar o revocar roles sobre su propia membresía
- **THEN** la base rechaza la operación sin efectos

#### Scenario: Rol con permisos que no tiene
- **WHEN** un administrador asigna un rol que incluye un permiso que él no tiene, o un permiso de delegación que solo tiene en otra delegación
- **THEN** la base rechaza la asignación

#### Scenario: Ámbito más amplio que el propio
- **WHEN** un administrador que tiene un permiso de delegación solo en Madrid asigna para toda la sociedad un rol con ese permiso a una membresía autorizada en Madrid y Barcelona
- **THEN** la base rechaza la asignación, y la acepta si la asignación es solo para Madrid

#### Scenario: Ampliación por delegación
- **WHEN** un administrador autoriza Barcelona a una membresía cuya asignación sin delegación incluye un permiso de delegación que el administrador no tiene en Barcelona
- **THEN** la base rechaza la autorización

#### Scenario: Administradores que se revocan entre sí
- **WHEN** dos administradores de Atlas ES intentan a la vez revocarse mutuamente la membresía o el rol con `access.manage`
- **THEN** una operación se aplica y la otra se rechaza por falta de permiso, y Atlas ES conserva un administrador

#### Scenario: Administrador revocado con otros administradores
- **WHEN** en Atlas ES, con tres administradores, uno revoca a otro y este, con su operación ya iniciada, intenta revocar al primero
- **THEN** tras confirmarse la primera revocación la segunda se rechaza por falta de permiso, aunque quedaría otro administrador

### Requirement: Auditoría de cambios de acceso
Cada operación que cambie el estado SHALL registrar en la misma transacción un evento con la acción, el usuario que actúa, la sociedad, la membresía, la delegación y el rol afectados cuando correspondan, el instante fijado por la base y la correlación de la petición, sin correos, contraseñas, tokens ni otros datos personales en claro. Si el evento no puede registrarse, la operación SHALL revertirse. Los eventos SHALL ser de solo inserción y SHALL leerlos únicamente quienes tengan `access.manage` en su sociedad.

#### Scenario: Evento confirmado
- **WHEN** Bruno asigna un rol a Ana desde la aplicación
- **THEN** existe un único evento con la acción, Bruno como actor, Atlas ES, la membresía de Ana, el rol, el instante de la base y la correlación de esa petición

#### Scenario: Revocación en cascada
- **WHEN** Bruno revoca la membresía de Ana, que tenía asignaciones vigentes
- **THEN** queda un evento de la revocación de la membresía con el número de asignaciones revocadas

#### Scenario: Reintento idéntico
- **WHEN** se repite la misma operación cuyo estado ya se alcanzó
- **THEN** no se registra un segundo evento

#### Scenario: Fallo del evento
- **WHEN** el registro del evento falla dentro de la operación
- **THEN** la operación se revierte y no queda ningún cambio

#### Scenario: Evidencia inalterable
- **WHEN** cualquier rol, incluido el propietario de la tabla, intenta modificar, borrar o vaciar eventos con DML ordinario, también mediante un vaciado en cascada
- **THEN** la base rechaza la operación

#### Scenario: Lectura de eventos
- **WHEN** Ana, sin `access.manage`, o Bruno con Atlas CL activa consultan los eventos de Atlas ES
- **THEN** no obtienen ninguna fila, mientras que Bruno con Atlas ES activa obtiene solo los de Atlas ES

#### Scenario: Actor y correlación no manipulables
- **WHEN** la petición envía un actor, una sociedad o una correlación propios
- **THEN** el evento registra el usuario validado, la sociedad activa y una correlación generada por el servidor

### Requirement: Registro de denegaciones
El servidor SHALL registrar cada operación de administración rechazada como evento de seguridad después de revertir la transacción, con la acción si es conocida, el motivo, el usuario, la sociedad activa, los identificadores recibidos que sean UUID válidos y la correlación, sin correos ni campos del formulario sin validar ni otros datos personales en claro. El fallo de ese registro SHALL NOT convertir la denegación en éxito.

#### Scenario: Denegación registrada
- **WHEN** Ana intenta asignarse un rol o Bruno indica una membresía de Atlas CL
- **THEN** la operación se rechaza, los datos quedan intactos y el registro de seguridad contiene el evento con su motivo, el identificador recibido y la correlación

#### Scenario: Denegación antes de la base
- **WHEN** un usuario sin permiso abre la pantalla de administración o envía un formulario no válido
- **THEN** el registro de seguridad contiene la denegación con su motivo

#### Scenario: Correo en el alta rechazada
- **WHEN** se rechaza el alta de un correo sin cuenta
- **THEN** el evento de seguridad no contiene ese correo en claro

### Requirement: Pantalla de administración de accesos
La aplicación SHALL ofrecer una pantalla protegida de administración de accesos de la sociedad activa, solo para quien tenga `access.manage` en ella. La pantalla SHALL mostrar los miembros con su estado, correo, delegaciones y asignaciones, y los eventos recientes. SHALL ofrecer formularios enviados a manejadores del servidor que validen la sesión, el origen y la sociedad activa, y SHALL advertir de que autorizar una delegación extiende a ella las asignaciones sin delegación. Las respuestas SHALL NOT almacenarse en caché.

#### Scenario: Acceso del administrador
- **WHEN** Bruno abre la pantalla con Atlas ES activa
- **THEN** ve a Ana, a Carla como revocada y a sí mismo, con sus delegaciones y roles, y ningún dato de Atlas CL

#### Scenario: Acceso sin permiso
- **WHEN** Ana abre la pantalla, o Bruno con Atlas CL activa
- **THEN** reciben un 404 con la misma página que ante una ruta inexistente, sin datos de miembros ni título propio, y `/workspace` no les muestra el enlace

#### Scenario: Operación desde la pantalla
- **WHEN** Bruno envía un formulario válido desde el origen de la aplicación
- **THEN** la operación se aplica, se le redirige a la pantalla con un mensaje de resultado y el cambio es visible

#### Scenario: Petición de otro origen
- **WHEN** llega un `POST` de administración sin cabecera `Origin` o con otro origen
- **THEN** el servidor responde 403 sin ejecutar la operación

#### Scenario: Permiso retirado con el formulario abierto
- **WHEN** se revoca a Bruno el rol con `access.manage` y después envía un formulario que ya tenía abierto
- **THEN** la operación se rechaza y se registra la denegación

#### Scenario: Entrada no válida
- **WHEN** un formulario que declara la sociedad activa envía identificadores que no son UUID, una acción desconocida, un correo que, tras recortar los espacios de los extremos, queda vacío, contiene caracteres de control o supera los 254 caracteres, una asignación de rol sin ámbito expreso, o cualquier formulario tiene un cuerpo de más de 4 KiB o un tipo de contenido distinto de `application/x-www-form-urlencoded`
- **THEN** el servidor lo rechaza sin consultar la base para la operación y responde con un mensaje genérico

#### Scenario: Campos ajenos a la acción
- **WHEN** un formulario añade campos ajenos a su acción, como el actor u otra sociedad distinta del campo previsto para la sociedad mostrada
- **THEN** el servidor los ignora y la operación usa la sociedad activa y el usuario validado

#### Scenario: Resultado manipulado
- **WHEN** se abre la pantalla con un código de resultado desconocido o con marcado en la URL
- **THEN** la pantalla no muestra ese texto

### Requirement: Rechazo de formularios de otra sociedad
Cada formulario de administración de accesos SHALL enviar la sociedad para la que se generó la pantalla. El servidor SHALL compararla con la sociedad activa de la petición y, si difieren, falta o está mal formada, SHALL rechazar la operación sin efectos, registrar la denegación e informar a la persona de que el formulario no se aplicó porque no correspondía a la sociedad activa. La sociedad recibida SHALL usarse solo para rechazar y SHALL NOT determinar la sociedad ni los permisos de la operación. Si la sociedad activa falta o no es válida, SHALL prevalecer su tratamiento vigente: rechazo sin efectos, registro de sociedad no válida y vuelta a la elección de sociedad, sin este aviso.

#### Scenario: Alta con la sociedad cambiada en otra pestaña
- **WHEN** un usuario con `access.manage` en Atlas ES y en Atlas CL abre la pantalla en Atlas ES, elige Atlas CL en otra pestaña y envía el alta de Diego desde la primera
- **THEN** Diego no obtiene membresía en ninguna de las dos sociedades, no queda evento de auditoría y la persona ve el aviso

#### Scenario: Cualquier acción con la sociedad cambiada
- **WHEN** se envía cualquiera de las siete acciones desde una pantalla de Atlas ES con Atlas CL activa
- **THEN** todas se rechazan sin efectos y conducen al mismo aviso

#### Scenario: Misma sociedad
- **WHEN** Bruno cambia a Atlas CL, vuelve a Atlas ES y envía un formulario que abrió en Atlas ES
- **THEN** la operación se procesa con normalidad

#### Scenario: Contenido del aviso
- **WHEN** Bruno, sin `access.manage` en Atlas CL, envía un formulario de Atlas ES con Atlas CL activa
- **THEN** llega a la elección de sociedad, que le indica que el formulario no se aplicó y que está en Atlas CL, y le ofrece ambas sociedades, en lugar de un 404, en una respuesta que no se almacena en caché

#### Scenario: Sociedad mostrada ausente o mal formada
- **WHEN** se envía un formulario sin la sociedad mostrada o con un valor que no es un UUID
- **THEN** se rechaza sin efectos con el mismo aviso

#### Scenario: Otra sociedad y además datos no válidos
- **WHEN** un formulario de Atlas ES con un correo no válido se envía con Atlas CL activa
- **THEN** la persona recibe el aviso y no el mensaje de entrada no válida

#### Scenario: Sociedad activa no válida
- **WHEN** Ana manipula la cookie para indicar Atlas CL y envía un formulario que declara Atlas ES
- **THEN** la operación se rechaza, la cookie se descarta y el registro indica una sociedad no válida, no una discrepancia

#### Scenario: Aviso manipulado
- **WHEN** se abre la elección de sociedad con un código de aviso desconocido o con marcado en la URL
- **THEN** no se muestra ningún aviso ni el texto recibido

#### Scenario: Sociedad mostrada falsificada
- **WHEN** Ana, con Atlas ES activa y sin `access.manage`, envía un formulario que declara Atlas ES o Atlas CL como sociedad mostrada
- **THEN** la operación se rechaza en ambos casos y no modifica datos de ninguna sociedad

#### Scenario: Fallo de la base durante el rechazo
- **WHEN** la base falla al procesar un formulario de Atlas ES con Atlas CL activa
- **THEN** la operación no se aplica, se dirige a la persona al mismo aviso y el registro contiene el error con la sociedad declarada

#### Scenario: Registro del rechazo
- **WHEN** se rechaza un formulario de Atlas ES porque la sociedad activa es Atlas CL
- **THEN** el registro de seguridad contiene la denegación con ese motivo, la acción, el usuario, ambas sociedades y la correlación, sin el correo enviado
