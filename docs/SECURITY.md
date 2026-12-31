# Seguridad y auditoría

Modelo previsto. Los ejemplos son criterios de prueba con datos ficticios. El aislamiento real requiere código, políticas y ensayos de integración posteriores. Usar OWASP Top 10 para clasificar amenazas y ASVS para seleccionar controles verificables según cada cambio.

## Fronteras de confianza

El navegador propone un contexto. El servidor resuelve el actor desde una sesión válida, verifica la membresía activa y exige el permiso de la operación en la misma sociedad y delegación autorizadas para el recurso. RBAC agrupa permisos en roles configurables por sociedad. El estado comercial y el alcance del recurso restringen cada acción. Denegar por defecto. No combinar privilegios de ámbitos distintos. Según la [autorización contextual](../openspec/specs/contextual-authorization/spec.md), los roles se asignan por membresía con delegación opcional.

Comprobar el contexto en cada solicitud y revalidarlo al escribir. Prohibir autoescalada de privilegios. Editar el perfil no habilita compartirlo, modificar identidad fiscal ni ver proveedores. La delegación principal no da acceso global. Evitar que una petición antigua repueble la cartera tras cambiar de sociedad.

En PostgreSQL aplicar RLS a tablas de negocio, relaciones y eventos expuestos. Restringir filas leídas y afectadas, y comprobar también el estado resultante al insertar o modificar. Denegar operaciones sin política y borrados ordinarios. Excluir propietarios de tablas, service role y roles con BYPASSRLS del flujo normal. Limitar privilegios de funciones, vistas y columnas. Filtrar antes de agregar y paginar. Aislar el contexto por transacción en conexiones reutilizadas. Revisar también acceso por API directa.

### Contexto en PostgreSQL

Las políticas de las tablas de pertenencia leen el usuario de `request.jwt.claims` y la sociedad activa del ajuste de transacción `app.company_id`, y exigen una membresía activa en ella. Sin contexto válido no devuelven filas. El servidor debe conectarse con un rol sin `BYPASSRLS` y fijar el contexto solo con ajustes locales a cada transacción. Ver los [requisitos del adaptador](../openspec/changes/archive/2026-12-21-add-tenancy-foundation/design.md#requisitos-para-el-adaptador-del-servidor) y las [pruebas pgTAP](../supabase/tests/tenancy.test.sql).

El [adaptador del servidor](../openspec/changes/archive/2026-12-21-add-authenticated-session/design.md#adaptador-transaccional) cumple esos requisitos: se conecta como `atlas_app`, y en cada transacción cambia a `authenticated` con `SET LOCAL ROLE`, fija las reclamaciones construidas a partir del usuario validado por Supabase Auth y la sociedad propuesta con `set_config(..., true)`, ejecuta consultas parametrizadas de una sola sentencia y devuelve la conexión al pool tras `RESET ALL` y `RESET ROLE`. Ver las [pruebas de integración](../tests/session.test.mjs).

Los permisos se evalúan con `private.has_permission`, que toma usuario y sociedad del mismo contexto, exige la delegación autorizada y una asignación vigente de un rol activo, y devuelve `false` ante cualquier duda. Los módulos deben usarla en la RLS de cada sentencia, con `WITH CHECK` en las escrituras. El adaptador debe usar transacciones cortas en `READ COMMITTED` para que una revocación se aplique en la siguiente sentencia. Ver las [pruebas de autorización](../supabase/tests/authorization.test.sql).

### Sesión

La identidad la valida Supabase Auth en cada petición protegida (`getUser()`), y cualquier error equivale a no autenticado. El navegador nunca llama a Auth ni a PostgreSQL. Las cookies de sesión son `HttpOnly`, `SameSite=Lax` y sin caducidad persistente. Cada `POST` exige el origen configurado y las respuestas prohíben incrustar la aplicación en marcos ajenos. La sociedad activa es una propuesta del navegador que se revalida en cada petición. La sesión caduca a las 12 h o tras 1 h sin actividad; Auth aplica ambas caducidades al renovar, así que el último token de acceso sigue siendo válido hasta 15 min más.

### Pantallas y menú

Cada pantalla de sociedad declara su permiso en `src/server/screens.ts`, o `null` si basta la membresía. El servidor lo comprueba en cada petición antes de consultar los datos, y el menú solo refleja esa lista: **no es un control de acceso**. La RLS sigue limitando cada consulta.

- Un permiso de delegación ofrece la pantalla si se tiene en alguna delegación. El módulo debe exigirlo además en la delegación de cada recurso.
- Una pantalla denegada muestra la misma página 404 que una dirección inexistente, sin menú, título propio ni datos. No pretende ocultar que la pantalla existe: las cabeceras y la carga interna de Next.js difieren.
- El marco muestra a cada persona su propio correo. No interviene en la autorización ni llega a los registros. Si otra pestaña cambia de usuario, la antigua conserva el correo anterior hasta recargar.
- El resultado esperado por persona y sociedad está escrito a mano en las [pruebas](../tests/navigation-scenarios.mjs), para que un permiso mal declarado no pase inadvertido.

Ver el [diseño](../openspec/changes/archive/2026-12-31-add-contextual-navigation/design.md).

### Administración de accesos

Las escrituras pasan por funciones `SECURITY DEFINER` que toman actor y sociedad del contexto, nunca de la petición. Reglas que aplican:

- Nadie administra su propia membresía, sus delegaciones ni sus roles.
- Solo se asigna un rol cuyos permisos tiene quien lo asigna en todo el ámbito, y solo se autoriza una delegación si no concede en ella permisos que no tenga.
- Las operaciones de una sociedad se ejecutan de una en una y el permiso se comprueba después del bloqueo. Un administrador ya revocado no completa ninguna operación, y siempre queda al menos uno.
- Un identificador de otra sociedad recibe la misma respuesta que uno inexistente.

Toda función de `private` fija `search_path = pg_catalog, pg_temp`. Un `search_path` vacío no basta: PostgreSQL buscaría los tipos primero en `pg_temp`. Los roles de la aplicación tampoco pueden crear objetos temporales.

Además, el manejador `POST /access/actions` rechaza sin efectos, con un aviso, un formulario abierto en otra sociedad. Compara la sociedad mostrada que envía el formulario (`expected_company_id`) con la activa, y ese dato solo sirve para rechazar. Evita errores de uso al cambiar de sociedad en otra pestaña. No sustituye a los permisos ni a la RLS, y las funciones de la base no hacen esta comprobación. **Es una condición para el módulo de clientes y los siguientes:** todo manejador que opere en la sociedad activa debe hacerla y tener su propia prueba de rechazo. Una prueba unitaria falla si un archivo nuevo lee la sociedad activa sin comparar la mostrada, si un manejador usa `companyPage`, si un archivo no revisado abre la base de datos o si aparece una acción de servidor (`"use server"`), pero no detecta que se ignore el resultado de la comparación. Ver el [diseño](../openspec/changes/archive/2026-12-31-add-company-mismatch-guard/design.md).

Límites que hay que conocer:

- **Todos los administradores son equivalentes.** Cada uno puede nombrar a otros y revocar a los demás.
- **Las garantías solo valen dentro de las funciones.** Una migración o una sesión `postgres` que desactive un rol, añada permisos a un rol asignado o revoque membresías puede ampliar permisos o dejar la sociedad sin administrador. La futura gestión de roles debe reutilizar el mismo preámbulo.
- **Autorizar una delegación la hace visible** aunque no haya roles en ella. Los módulos deben exigir siempre `has_permission` para sus datos.
- **Enumeración de cuentas.** Un administrador puede saber si un correo tiene cuenta. Es un riesgo aceptado, y cada rechazo queda registrado sin el correo.
- **Administrador único.** Necesita a otra persona para cambiar sus accesos. Aprovisionar el primero fuera del entorno local está pendiente.

Ver el [diseño](../openspec/changes/archive/2026-12-31-add-access-administration/design.md) y las pruebas de [base](../supabase/tests/access-administration.test.sql) y de [aplicación](../tests/access-scenarios.mjs).

### Despliegue

**Condiciones previas al despliegue.** Ningún entorno distinto del local puede ejecutar la aplicación sin: almacén compartido del límite de intentos, con alerta de llenado; Auth accesible solo con su propio límite de frecuencia; proxy de confianza que sobrescriba `X-Forwarded-For`, con colas y límites contados por cliente; cookies con prefijo `__Host-`; límites que impidan que las esperas de bloqueo de una sociedad agoten el pool de conexiones común; conservación del registro de seguridad con aviso si falla su escritura, que hoy se pierde sin rastro y, con la salida del proceso cerrada, puede dejar la aplicación sin responder; y una revisión documentada de `getUser()` frente a `getClaims()`. La aplicación se niega a arrancar fuera del bucle local mientras no existan. Riesgos residuales aceptados solo en local: quien ocupe la cola de espera de una cuenta, o sature la pasarela de Auth, puede impedir temporalmente iniciar sesión o renovarla, sin borrar sesiones y solo mientras dure. Ver el [diseño](../openspec/changes/archive/2026-12-21-add-authenticated-session/design.md) y la [especificación](../openspec/specs/authenticated-session/spec.md).

## Matriz de acceso

| Prueba ficticia | Resultado esperado |
|---|---|
| Membresía ES activa, lectura en Madrid, cliente compartido con Barcelona | Ficha común visible una vez y centros de Madrid autorizados. |
| Mismo usuario pide el centro barcelonés por UUID o mediante el tercero | Sin dirección, contactos exclusivos, eventos, sugerencias ni recuentos ajenos. Respuesta equivalente a recurso ausente. |
| Permiso de editar en Madrid y solo lectura en Barcelona | Rechazo de la edición de un centro barcelonés incluso si se consultan ambas delegaciones. |
| Sesión en ES presenta un identificador de CL o una delegación manipulada | Denegación incluso si existe membresía en CL. Cambiar explícitamente de sociedad exige nueva evaluación. |
| Se revoca membresía, permiso o delegación con formulario abierto | La siguiente lectura o escritura afectada falla, incluido un reintento con clave conocida. |
| Actualización directa mueve una relación a otra sociedad | Rechazo por políticas y claves compuestas. Ningún efecto parcial. |
| Consulta sin sesión o reutilizando una conexión de otro usuario | Ningún dato heredado. Sin contexto válido se deniega el acceso. |

## Amenazas y comprobaciones

| Riesgo | Control y prueba previstos |
|---|---|
| IDOR y asignación masiva | Alterar identificadores, actor y campos protegidos en solicitudes de prueba. Verificar lista de campos permitidos y autorización por objeto. |
| Inyección y XSS | Parametrizar consultas, limitar columnas de ordenación y escapar contenido según destino. Verificar que entradas adversas se tratan como datos. |
| Abuso y enumeración | Límites de frecuencia por ámbito y actor en autenticación, búsquedas y altas sensibles. Probar exceso y recuperación, respuestas genéricas y ausencia de identificadores en errores. Un rechazo por duplicado puede dar una señal indirecta. El inicio de sesión responde igual y con un tiempo mínimo a cualquier fallo y frena por cuenta sin rechazar, sin usar la dirección del cliente. Ver el [límite de intentos](../openspec/changes/archive/2026-12-21-add-authenticated-session/design.md#límite-de-intentos-sr-d-01-sr-r-01). |
| Secretos y datos personales | Guardar claves privadas solo en servidor. Revisar artefactos de navegador, trazas, caché y errores. Minimizar campos y usar únicamente datos ficticios en pruebas. |
| Dependencias comprometidas | Justificar bibliotecas, verificar procedencia y compatibilidad, revisar cambios del archivo de bloqueo y analizar vulnerabilidades antes de integrar. |

## Auditoría

La aplicación aporta acción, actor autenticado, motivo cuando proceda y correlación. La base registra un evento de negocio por acción confirmada con entidad, ámbito e instante UTC en la misma transacción. Si falla el evento, se revierte la escritura. Un reintento idéntico no duplica el evento.

Un intento rechazado sigue una vía independiente para que la reversión no borre la evidencia. Probar que una denegación entre sociedades conserva el evento de seguridad y deja los datos intactos. Un fallo del registro no autoriza la operación. Restringir la consulta por permiso y ámbito del evento. Impedir edición y borrado ordinarios incluso a administradores de negocio.

Conservar cambios seleccionados de estado o asignación y solo nombres de campos personales. Excluir contraseñas, tokens, claves, identificadores fiscales completos y cuerpos de solicitudes. Definir plazos de conservación, protección adicional e incorporación de alertas en fases posteriores.

**Implementado para los accesos.** Los cambios se guardan en `access_events`, que solo leen los administradores de la sociedad. Los rechazos van al registro estructurado de seguridad al terminar la transacción, que se revierte o no contiene escrituras, con acción, motivo, usuario, sociedad, identificadores validados y correlación: `access.denied` (falta de autorización o petición no válida), `access.rejected` (estado no admitido) y `access.error` (fallo inesperado o sociedad sin administrador). El motivo `company_mismatch`, y `access.error` si la base falla durante ese rechazo, añaden `expected_company`, la sociedad que declaró el formulario: es un dato del cliente, no una prueba de acceso. `access_events` es inalterable ante escrituras ordinarias, también del propietario, pero no ante quien pueda alterar la tabla o sus triggers: esa protección es organizativa. El registro de seguridad es la salida del proceso y todavía no se conserva ni genera alertas.

## Atlas AI

El asistente futuro solo invocará herramientas específicas. Autorizar al usuario y el recurso en cada llamada. Tratar textos de clientes, documentos y respuestas del modelo como contenido no fiable frente a instrucciones maliciosas. Prohibir SQL arbitrario generado por el modelo. Antes de escribir, presentar acción, destino y efecto y exigir confirmación explícita ligada a esos parámetros. Revalidar permisos al ejecutar. Un cambio de destino invalida la confirmación. Registrar usuario, herramienta, confirmación y resultado correlacionados sin conservar conversaciones completas por defecto.

Ver [ADR de autorización](adr/0004-authorization-model.md), [RLS](adr/0005-row-level-security.md) y [auditoría](adr/0011-audit-strategy.md).
