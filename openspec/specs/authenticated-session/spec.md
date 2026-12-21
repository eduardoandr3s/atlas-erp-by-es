# authenticated-session Specification

## Purpose
Garantizar que cada petición del servidor llega a PostgreSQL con una identidad validada por Supabase Auth y una sociedad activa validada contra la membresía vigente, sin heredar contexto de otras peticiones.

## Requirements

### Requirement: Servicio de autenticación local
El repositorio SHALL ofrecer con la orden de recreación de la base un servicio Supabase Auth local fijado por digest, accesible solo desde 127.0.0.1 a través de una pasarela que únicamente expone la ruta de Auth, sin registro abierto, sin correo saliente ni proveedores externos, y con usuarios ficticios creados en cada recreación.

#### Scenario: Recreación con Auth
- **WHEN** se ejecuta la orden documentada de recreación con Docker disponible
- **THEN** la base, Auth y la pasarela quedan sanas en 127.0.0.1, con los usuarios ficticios y sus membresías creados y sin datos anteriores

#### Scenario: Registro abierto
- **WHEN** se intenta crear un usuario mediante el registro público de Auth
- **THEN** Auth rechaza la operación

#### Scenario: Petición de un navegador a Auth
- **WHEN** una página web envía a la pasarela de Auth una petición con cabecera `Origin`
- **THEN** la pasarela la rechaza sin reenviarla y ninguna respuesta de Auth incluye cabeceras CORS

#### Scenario: Ruta no expuesta
- **WHEN** se pide a la pasarela una ruta de Auth fuera de la lista blanca (obtener token, consultar usuario, cerrar sesión y estado), como la recuperación de contraseña, los enlaces mágicos, la configuración o la administración, o cualquier ruta ajena a Auth
- **THEN** responde que no existe sin reenviarla a ningún servicio

#### Scenario: Secretos locales
- **WHEN** se recrea la base en un equipo sin secretos locales
- **THEN** se generan en archivos no versionados, legibles solo por su propietario y separados por consumidor, y ningún secreto queda en el repositorio, en la imagen de la aplicación ni en los registros de la base

#### Scenario: Secreto de firma en la aplicación
- **WHEN** la aplicación arranca con el secreto de firma de Auth o la contraseña de `postgres` en su entorno
- **THEN** se niega a arrancar

#### Scenario: Semilla incompleta
- **WHEN** falla la creación de algún usuario ficticio durante la recreación
- **THEN** la orden termina con error en lugar de dejar membresías sin crear

### Requirement: Inicio y cierre de sesión en servidor
El servidor SHALL autenticar con Supabase Auth mediante formularios enviados a sus propios manejadores, guardar la sesión en cookies de sesión `HttpOnly` y `SameSite=Lax` sin caducidad persistente, responder de forma indistinguible a cualquier fallo de inicio de sesión y rechazar sin efectos las peticiones `POST` cuyo origen no sea el configurado para la aplicación. Las respuestas SHALL impedir que la aplicación se incruste en marcos ajenos.

#### Scenario: Credenciales válidas
- **WHEN** Ana envía su correo y contraseña ficticios desde el origen de la aplicación
- **THEN** recibe cookies `HttpOnly` sin `Max-Age` ni `Expires`, se descarta cualquier sociedad activa anterior y se le redirige a una ruta interna fija construida desde el origen configurado

#### Scenario: Credenciales no válidas
- **WHEN** se envía una contraseña errónea, el correo de un usuario inexistente o las credenciales, correctas o no, de un usuario bloqueado
- **THEN** no se crea sesión y todos los casos reciben la misma respuesta, con un tiempo que no permite distinguirlos

#### Scenario: Intentos repetidos
- **WHEN** Auth evalúa más fallos de los permitidos para una cuenta dentro de la ventana
- **THEN** el servidor retrasa cada intento siguiente sobre esa cuenta con un retroceso creciente y acotado antes de consultar a Auth, y los intentos que Auth no llegó a evaluar no alargan el retroceso

#### Scenario: Bloqueo por terceros
- **WHEN** un tercero provoca fallos sobre la cuenta de Ana
- **THEN** Ana inicia sesión con su contraseña tras, como máximo, el retroceso máximo, una vez que su intento llega a evaluarse

#### Scenario: Cola de espera llena
- **WHEN** una cuenta ya tiene el máximo de intentos en espera y llega otro
- **THEN** recibe de inmediato la respuesta genérica sin consultar a Auth, se registra como limitado y no cuenta como fallo, y el titular puede volver a intentarlo en cuanto la cola se libera

#### Scenario: Dirección falsificada
- **WHEN** el cliente envía la cabecera `X-Forwarded-For` con cualquier valor
- **THEN** la cabecera no cambia la clave ni el trato del límite de intentos

#### Scenario: Origen sin configurar
- **WHEN** la aplicación no tiene configurado su origen
- **THEN** todas las peticiones `POST` responden 403

#### Scenario: Marco ajeno
- **WHEN** se solicita cualquier página de la aplicación
- **THEN** la respuesta prohíbe incrustarla en marcos de otros orígenes

#### Scenario: Origen ajeno
- **WHEN** llega un `POST` de inicio de sesión, cierre de sesión o cambio de sociedad sin cabecera `Origin` o con otro origen
- **THEN** el servidor responde 403 y no crea, cierra ni modifica sesión ni sociedad

#### Scenario: Cierre de sesión
- **WHEN** un usuario cierra la sesión y después se reenvían sus cookies anteriores
- **THEN** la petición se trata como no autenticada

#### Scenario: Cierre de sesión con Auth caído
- **WHEN** un usuario cierra la sesión mientras Auth no responde
- **THEN** el servidor borra igualmente las cookies de sesión y de sociedad y registra el fallo

#### Scenario: Caducidad de la sesión
- **WHEN** una sesión supera la caducidad absoluta o el tiempo de inactividad configurados
- **THEN** no puede renovarse y se rechaza en cuanto caduca su token de acceso, a más tardar la duración del token después, aunque conserve un token de refresco

#### Scenario: Eventos de seguridad
- **WHEN** se produce un inicio de sesión fallido o limitado, un rechazo por origen o una sociedad rechazada
- **THEN** el servidor registra el evento sin contraseñas, tokens, cookies ni el correo en claro

### Requirement: Identidad validada en cada petición protegida
Cada página y manejador protegido SHALL validar la sesión con Supabase Auth en el servidor antes de acceder a datos, y SHALL construir la identidad de la transacción solo a partir del usuario validado.

#### Scenario: Sin sesión
- **WHEN** se solicita una página protegida sin cookies de sesión
- **THEN** se redirige a inicio de sesión sin devolver datos

#### Scenario: Sesión manipulada
- **WHEN** la cookie de sesión está alterada, caducada o firmada con otro secreto
- **THEN** la petición se trata como no autenticada

#### Scenario: Auth no disponible
- **WHEN** la validación de la sesión falla por un error de Auth, de red o por tiempo agotado
- **THEN** la petición se trata como no autenticada y no devuelve datos

#### Scenario: Renovación
- **WHEN** el token de acceso caducó y el de refresco sigue vigente
- **THEN** la sesión se renueva, las cookies se actualizan en la respuesta y la petición siguiente funciona

### Requirement: Sociedad activa validada en servidor
El servidor SHALL tratar la sociedad activa enviada por el navegador como una propuesta, aceptarla solo si el usuario tiene en ella una membresía activa en la transacción en curso y, en caso contrario, descartarla sin revelar datos de esa sociedad. El usuario SHALL poder listar únicamente las sociedades en las que tiene membresía activa.

#### Scenario: Lista de sociedades
- **WHEN** Bruno, miembro activo de Atlas ES y Atlas CL, consulta las sociedades disponibles
- **THEN** obtiene ambas, mientras que Ana solo obtiene Atlas ES y Carla, revocada, y Diego, sin membresías, no obtienen ninguna

#### Scenario: Sociedad ajena
- **WHEN** Ana envía en la cookie o en el formulario el identificador de Atlas CL
- **THEN** el servidor rechaza la elección, descarta la cookie y no muestra datos de Atlas CL

#### Scenario: Cambio de sociedad
- **WHEN** Bruno cambia de Atlas ES a Atlas CL
- **THEN** la siguiente petición solo muestra Atlas CL, sus delegaciones autorizadas y sus permisos en ella

#### Scenario: Revocación con sesión abierta
- **WHEN** se revoca la membresía de Ana en Atlas ES mientras su sesión sigue abierta
- **THEN** su siguiente petición no muestra datos de Atlas ES y se le pide elegir sociedad

### Requirement: Contexto transaccional aislado
El servidor SHALL acceder a PostgreSQL con un rol de conexión sin `BYPASSRLS` ni privilegios propios, cambiar a `authenticated` y fijar usuario, ajuste heredado y sociedad activa solo con ajustes locales al inicio de cada transacción, de modo que ninguna petición herede el contexto de otra y que un contexto ausente falle cerrado.

#### Scenario: Conexión reutilizada
- **WHEN** peticiones alternas de Ana y Bruno comparten la misma conexión del pool
- **THEN** cada petición obtiene solo los datos de su usuario y sociedad

#### Scenario: Error dentro de la transacción
- **WHEN** una operación falla a mitad de la transacción y la conexión se reutiliza
- **THEN** la transacción se revierte y la siguiente petición no conserva ajustes ni rol del anterior

#### Scenario: Rol sin cambio de contexto
- **WHEN** se consulta una tabla con el rol de conexión sin cambiar a `authenticated`
- **THEN** la base deniega el acceso por falta de privilegios

#### Scenario: Pertenencia sin herencia
- **WHEN** se inspecciona el catálogo de roles
- **THEN** el rol de conexión pertenece solo a `authenticated`, sin heredar sus privilegios ni poder administrarlo, ningún rol hereda ni puede asumir el rol de conexión y solo lo administra el rol que lo creó

#### Scenario: Control de transacción desde una operación
- **WHEN** una operación intenta confirmar, revertir o cambiar ajustes de sesión por su cuenta
- **THEN** el adaptador la rechaza y revierte la transacción

#### Scenario: Permisos efectivos
- **WHEN** Bruno, con el rol `ADMIN` en Atlas ES, consulta sus permisos con Atlas ES y después con Atlas CL como sociedad activa
- **THEN** `access.manage` aparece en Atlas ES y no en Atlas CL

### Requirement: Condiciones previas al despliegue
Ningún entorno distinto del local SHALL ejecutar la aplicación sin un almacén compartido para el límite de intentos, un servicio de Auth accesible solo con su propio límite de frecuencia, un proxy de confianza que sobrescriba la dirección del cliente, colas de espera del límite contadas por cliente, cookies con prefijo `__Host-` y una revisión documentada de la validación de la identidad.

#### Scenario: Almacén ausente fuera del entorno local
- **WHEN** la aplicación arranca con un origen distinto del bucle local sin almacén compartido configurado
- **THEN** se niega a arrancar
