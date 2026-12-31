# Spec Delta

## MODIFIED Requirements

### Requirement: Pantalla de administración de accesos
La aplicación SHALL ofrecer una pantalla protegida de administración de accesos de la sociedad activa, solo para quien tenga `access.manage` en ella. La pantalla SHALL mostrar los miembros con su estado, correo, delegaciones y asignaciones, y los eventos recientes. SHALL ofrecer formularios enviados a manejadores del servidor que validen la sesión, el origen y la sociedad activa, y SHALL advertir de que autorizar una delegación extiende a ella las asignaciones sin delegación. Las respuestas SHALL NOT almacenarse en caché.

#### Scenario: Acceso del administrador
- **WHEN** Bruno abre la pantalla con Atlas ES activa
- **THEN** ve a Ana, a Carla como revocada y a sí mismo, con sus delegaciones y roles, y ningún dato de Atlas CL

#### Scenario: Acceso sin permiso
- **WHEN** Ana abre la pantalla, o Bruno con Atlas CL activa
- **THEN** reciben un 404 con la misma página que ante una ruta inexistente, sin datos de miembros ni título propio, y el menú no les ofrece la pantalla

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
