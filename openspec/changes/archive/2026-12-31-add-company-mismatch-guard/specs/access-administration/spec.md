# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
