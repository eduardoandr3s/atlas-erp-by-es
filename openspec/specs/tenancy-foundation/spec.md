# tenancy-foundation Specification

## Purpose
Disponer de una base de datos local reproducible y de un modelo de pertenencia en el que cada sesión solo lea la sociedad activa en la que es miembro y las delegaciones que esa membresía autoriza.

## Requirements

### Requirement: Base de datos local reproducible
El repositorio SHALL permitir recrear con una orden una base PostgreSQL local con la imagen de Supabase fijada por digest, aplicar las migraciones en orden y cargar datos de ejemplo ficticios, publicándola solo en la interfaz local del equipo.

#### Scenario: Recreación
- **WHEN** se ejecuta la orden documentada de recreación con Docker disponible
- **THEN** la base queda sana en 127.0.0.1, con todas las migraciones y la semilla aplicadas, sin conservar datos anteriores

#### Scenario: Migración defectuosa
- **WHEN** una migración contiene un error
- **THEN** la orden termina con código distinto de cero, identifica el archivo y no aplica parcialmente ese archivo

### Requirement: Pertenencia por sociedad
El modelo SHALL registrar sociedades, delegaciones, membresías de usuarios en sociedades y las delegaciones autorizadas a cada membresía, sin permitir vincular una membresía a una delegación de otra sociedad.

#### Scenario: Delegación de otra sociedad
- **WHEN** cualquier rol intenta autorizar a una membresía de Atlas ES una delegación de Atlas CL
- **THEN** la base rechaza la operación por integridad referencial

#### Scenario: Código repetido
- **WHEN** se crea una delegación con un código ya usado en la misma sociedad
- **THEN** la base rechaza la operación, aunque el código exista en otra sociedad sin conflicto

#### Scenario: Revocación coherente
- **WHEN** se marca una membresía como revocada sin fecha de revocación o se informa la fecha en una membresía activa
- **THEN** la base rechaza la operación

#### Scenario: Borrado con evidencia
- **WHEN** se intenta borrar un usuario con membresías o una membresía con delegaciones autorizadas
- **THEN** la base rechaza el borrado y conserva las filas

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

### Requirement: Verificación automatizada de la base
El proyecto SHALL ofrecer una prueba que arranque una base desechable publicada solo en un puerto libre de 127.0.0.1, aplique migraciones y semilla, ejecute las pruebas pgTAP y retire siempre sus recursos.

#### Scenario: Recorrido correcto
- **WHEN** se ejecuta la prueba de base de datos con Docker disponible
- **THEN** todas las aserciones pgTAP pasan y no quedan contenedores, redes ni volúmenes del proyecto de prueba

#### Scenario: Aserción fallida
- **WHEN** una política permite una fila que no debería ser visible
- **THEN** la prueba termina con código distinto de cero, identifica el archivo y retira igualmente los recursos

#### Scenario: Plan incumplido
- **WHEN** un archivo pgTAP ejecuta un número de aserciones distinto del planificado o no declara un plan positivo
- **THEN** la prueba termina con código distinto de cero aunque todas las aserciones ejecutadas pasen
