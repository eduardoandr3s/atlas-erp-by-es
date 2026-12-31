# contextual-authorization Specification

## Purpose
Expresar en la base de datos qué puede hacer cada membresía en su sociedad y en cada delegación autorizada, y ofrecer una evaluación única que deniegue por defecto.

## Requirements

### Requirement: Roles y permisos por sociedad
El modelo SHALL registrar un catálogo de permisos con ámbito de sociedad o de delegación, roles configurables por sociedad con sus permisos y asignaciones de rol a membresías, con delegación opcional, sin permitir mezclar sociedades ni duplicar una asignación vigente.

#### Scenario: Rol de otra sociedad
- **WHEN** se asigna a una membresía de Atlas ES un rol de Atlas CL, o una delegación de Atlas CL
- **THEN** la base rechaza la operación por integridad referencial

#### Scenario: Permiso inexistente
- **WHEN** se vincula a un rol un permiso que no está en el catálogo
- **THEN** la base rechaza la operación

#### Scenario: Asignación duplicada
- **WHEN** se crea una asignación vigente igual a otra vigente, con la misma delegación o sin delegación
- **THEN** la base rechaza la operación, y una asignación revocada no impide crear otra vigente

#### Scenario: Borrado con evidencia
- **WHEN** se intenta borrar un rol con asignaciones o permisos, o una membresía con asignaciones
- **THEN** la base rechaza el borrado y conserva las filas

#### Scenario: Asignación como evidencia
- **WHEN** se intenta borrar una asignación, volver a poner vigente una revocada o cambiar su membresía, rol, delegación o fecha de revocación
- **THEN** la base rechaza la operación, y solo admite revocar una asignación vigente con la fecha que fija la propia base

#### Scenario: Asignación sin efecto latente
- **WHEN** se crea una asignación en una membresía revocada, en una delegación no autorizada a la membresía o ya revocada
- **THEN** la base rechaza la operación

### Requirement: Revocación duradera
Retirar la autorización de una delegación a una membresía SHALL revocar en la misma transacción las asignaciones vigentes de esa membresía en esa delegación, y revocar una membresía SHALL revocar todas sus asignaciones vigentes. Volver a autorizar la delegación o reactivar la membresía SHALL NOT restaurar asignaciones anteriores. La base SHALL rechazar las operaciones que eludirían esta regla: modificar una autorización de delegación, cambiar el usuario o la sociedad de una membresía y vaciar con `TRUNCATE` las tablas de pertenencia y asignación.

#### Scenario: Vías alternativas
- **WHEN** se modifica la delegación de una autorización, el usuario o la sociedad de una membresía o se vacían esas tablas, incluso como propietario
- **THEN** la base rechaza la operación

#### Scenario: Delegación retirada y reautorizada
- **WHEN** se retira a Ana la delegación de Barcelona, en la que tenía un rol, y después se le vuelve a autorizar
- **THEN** su asignación en Barcelona queda revocada, las de Madrid y la de Bruno en Barcelona siguen vigentes y Ana no recupera permisos en Barcelona sin una nueva asignación

#### Scenario: Membresía revocada y reactivada
- **WHEN** se revoca la membresía de Elena y después se reactiva
- **THEN** todas sus asignaciones quedan revocadas y no recupera ningún permiso sin nuevas asignaciones

### Requirement: Evaluación de permisos en contexto
La función de evaluación SHALL conceder un permiso solo si el usuario de la transacción tiene una membresía activa en la sociedad activa con una asignación vigente de un rol activo de esa sociedad que incluya el permiso y, para permisos de delegación, la delegación indicada pertenece a la sociedad activa, está autorizada a la membresía y está cubierta por la asignación. En cualquier otro caso SHALL denegar sin error.

#### Scenario: Editar en Madrid y leer en Barcelona
- **WHEN** Ana tiene un rol con lectura y escritura asignado en Madrid y otro con solo lectura asignado en Barcelona
- **THEN** obtiene escritura en Madrid, lectura en ambas y no obtiene escritura en Barcelona

#### Scenario: Asignación para toda la sociedad
- **WHEN** Bruno tiene un rol asignado sin delegación en Atlas ES
- **THEN** sus permisos de delegación se aplican a todas sus delegaciones autorizadas en Atlas ES y a ninguna otra, y sus permisos de sociedad se aplican a Atlas ES

#### Scenario: Permiso de sociedad por delegación
- **WHEN** un rol con un permiso de ámbito sociedad se asigna solo a una delegación
- **THEN** ese permiso de sociedad no se concede

#### Scenario: Ámbito mal indicado
- **WHEN** se consulta un permiso de sociedad indicando una delegación, o un permiso de delegación sin indicarla
- **THEN** se deniega

#### Scenario: Otra sociedad o sin contexto
- **WHEN** se consulta un permiso con una delegación de otra sociedad, con una sociedad activa en la que el usuario no es miembro, sin contexto o con un permiso desconocido
- **THEN** se deniega

#### Scenario: Revocaciones
- **WHEN** la asignación está revocada, el rol está inactivo, la membresía está revocada o la delegación ya no está autorizada a la membresía
- **THEN** se deniega en la siguiente consulta

#### Scenario: Delegación inactiva
- **WHEN** la delegación indicada está autorizada y cubierta pero inactiva
- **THEN** se concede, y cada módulo decide si permite operaciones nuevas en ella

### Requirement: Lectura propia de roles
La base SHALL denegar por defecto. Un usuario autenticado SHALL leer el catálogo de permisos solo con una membresía activa en la sociedad activa, y de roles, permisos de rol y asignaciones solo los propios y efectivos en la sociedad activa, con la misma definición que la evaluación. Si además tiene `access.manage` en la sociedad activa, SHALL leer también todos los roles, permisos de rol y asignaciones, vigentes o revocadas, de esa sociedad, y de ninguna otra. Los roles `anon` y `authenticated` SHALL carecer de privilegios de escritura.

#### Scenario: Roles ajenos
- **WHEN** Ana consulta los roles, permisos de rol y asignaciones con Atlas ES activa
- **THEN** solo obtiene sus asignaciones efectivas, sus roles y los permisos de esos roles, y no obtiene roles sin asignar o inactivos, asignaciones en delegaciones no autorizadas, asignaciones de otros usuarios ni datos de Atlas CL

#### Scenario: Lectura administrativa
- **WHEN** Bruno, con `access.manage` en Atlas ES, consulta roles, permisos de rol y asignaciones con Atlas ES activa y después con Atlas CL activa
- **THEN** con Atlas ES obtiene todos los de Atlas ES, incluidos roles inactivos o sin asignar y asignaciones revocadas, y con Atlas CL solo los propios y efectivos

#### Scenario: Escritura directa
- **WHEN** un usuario autenticado intenta insertar, modificar, borrar o vaciar filas de las tablas de autorización, incluida su propia asignación, aunque tenga `access.manage`
- **THEN** la base deniega el permiso y los datos quedan intactos

#### Scenario: Acceso anónimo
- **WHEN** el rol `anon` consulta las tablas o ejecuta la función de evaluación
- **THEN** la base deniega el permiso
