# Spec Delta

## MODIFIED Requirements

### Requirement: Lectura aislada por sociedad y delegación
La base SHALL denegar por defecto. Un usuario autenticado SHALL leer únicamente la sociedad activa fijada en su transacción, su propia membresía activa en ella y las delegaciones autorizadas a esa membresía. Si además tiene `access.manage` en la sociedad activa, SHALL leer también todas las delegaciones, membresías, activas o revocadas, y delegaciones autorizadas de esa sociedad, y de ninguna otra. Los roles `anon` y `authenticated` SHALL carecer de privilegios de escritura.

#### Scenario: Membresía con una delegación
- **WHEN** Ana, miembro activa de Atlas ES autorizada en Madrid y en la delegación inactiva Zaragoza, consulta con Atlas ES como sociedad activa
- **THEN** obtiene Atlas ES, su membresía, Madrid y Zaragoza, y no obtiene Barcelona, la membresía de otro usuario ni ningún dato de Atlas CL

#### Scenario: Lectura administrativa
- **WHEN** Bruno, con `access.manage` en Atlas ES, consulta con Atlas ES activa y después con Atlas CL activa
- **THEN** con Atlas ES obtiene todas sus delegaciones, todas sus membresías, incluida la revocada de Carla, y todas sus delegaciones autorizadas, y con Atlas CL solo su membresía y Santiago

#### Scenario: Permiso retirado
- **WHEN** se revoca a Bruno la asignación con `access.manage` y vuelve a consultar
- **THEN** solo obtiene su membresía y sus delegaciones autorizadas

#### Scenario: Usuario en dos sociedades
- **WHEN** Bruno, miembro de Atlas ES y de Atlas CL, consulta con una de ellas como sociedad activa
- **THEN** solo obtiene esa sociedad y las delegaciones que su membresía en ella autoriza

#### Scenario: Sociedad ajena o sin contexto
- **WHEN** un usuario consulta con una sociedad activa en la que no es miembro, sin sociedad activa o con un valor no válido
- **THEN** no obtiene ninguna fila de las tablas de pertenencia

#### Scenario: Identidad no válida
- **WHEN** las reclamaciones faltan, no son un objeto JSON válido o su `sub` no es un UUID, o solo se fija el ajuste heredado `request.jwt.claim.sub`
- **THEN** la sesión no obtiene ninguna fila, y un ajuste heredado de otro usuario no sustituye al de las reclamaciones

#### Scenario: Delegación inactiva
- **WHEN** una membresía tiene autorizada una delegación inactiva
- **THEN** la delegación sigue siendo visible para esa membresía, para conservar su historial bajo control de acceso

#### Scenario: Membresía revocada
- **WHEN** un usuario cuya membresía está revocada consulta con esa sociedad activa
- **THEN** no obtiene ninguna fila

#### Scenario: Acceso anónimo
- **WHEN** el rol `anon` consulta cualquiera de las tablas
- **THEN** la base deniega el permiso

#### Scenario: Escritura directa
- **WHEN** un usuario autenticado intenta insertar, modificar, borrar, vaciar o bloquear para modificar filas de las tablas de pertenencia, incluida su propia membresía, aunque tenga `access.manage`
- **THEN** la base deniega el permiso y los datos quedan intactos

#### Scenario: Privilegios por defecto
- **WHEN** se crea una tabla o función nueva en el esquema `public`
- **THEN** `anon` y `authenticated` no reciben privilegios sobre ella hasta que una migración los conceda explícitamente

#### Scenario: Conexión reutilizada
- **WHEN** una transacción fija el contexto de un usuario y termina, y la misma conexión inicia otra sin contexto
- **THEN** la nueva transacción no obtiene ninguna fila del usuario anterior
