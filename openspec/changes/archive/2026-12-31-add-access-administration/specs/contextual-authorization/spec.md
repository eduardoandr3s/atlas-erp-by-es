# Spec Delta

## MODIFIED Requirements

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
