# Seguridad y auditoría

Modelo previsto. Los ejemplos son criterios de prueba con datos ficticios. El aislamiento real requiere código, políticas y ensayos de integración posteriores. Usar OWASP Top 10 para clasificar amenazas y ASVS para seleccionar controles verificables según cada cambio.

## Fronteras de confianza

El navegador propone un contexto. El servidor resuelve el actor desde una sesión válida, verifica la membresía activa y exige el permiso de la operación en la misma sociedad y delegación autorizadas para el recurso. RBAC agrupa permisos en roles configurables por sociedad. El estado comercial y el alcance del recurso restringen cada acción. Denegar por defecto. No combinar privilegios de ámbitos distintos. La [autorización contextual](../openspec/changes/add-contextual-authorization/proposal.md), pendiente de aprobación, propone asignar roles por membresía con delegación opcional.

Comprobar el contexto en cada solicitud y revalidarlo al escribir. Prohibir autoescalada de privilegios. Editar el perfil no habilita compartirlo, modificar identidad fiscal ni ver proveedores. La delegación principal no da acceso global. Evitar que una petición antigua repueble la cartera tras cambiar de sociedad.

En PostgreSQL aplicar RLS a tablas de negocio, relaciones y eventos expuestos. Restringir filas leídas y afectadas, y comprobar también el estado resultante al insertar o modificar. Denegar operaciones sin política y borrados ordinarios. Excluir propietarios de tablas, service role y roles con BYPASSRLS del flujo normal. Limitar privilegios de funciones, vistas y columnas. Filtrar antes de agregar y paginar. Aislar el contexto por transacción en conexiones reutilizadas. Revisar también acceso por API directa.

### Contexto en PostgreSQL

Las políticas de las tablas de pertenencia leen el usuario de `request.jwt.claims` y la sociedad activa del ajuste de transacción `app.company_id`, y exigen una membresía activa en ella. Sin contexto válido no devuelven filas. El servidor debe conectarse con un rol sin `BYPASSRLS` y fijar el contexto solo con ajustes locales a cada transacción. Ver los [requisitos del adaptador](../openspec/changes/add-tenancy-foundation/design.md#requisitos-para-el-adaptador-del-servidor) y las [pruebas pgTAP](../supabase/tests/tenancy.test.sql).

Los permisos se evalúan con `private.has_permission`, que toma usuario y sociedad del mismo contexto, exige la delegación autorizada y una asignación vigente de un rol activo, y devuelve `false` ante cualquier duda. Los módulos deben usarla en la RLS de cada sentencia, con `WITH CHECK` en las escrituras. El adaptador debe usar transacciones cortas en `READ COMMITTED` para que una revocación se aplique en la siguiente sentencia. Ver las [pruebas de autorización](../supabase/tests/authorization.test.sql).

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
| Abuso y enumeración | Límites de frecuencia por ámbito y actor en autenticación, búsquedas y altas sensibles. Probar exceso y recuperación, respuestas genéricas y ausencia de identificadores en errores. Un rechazo por duplicado puede dar una señal indirecta. |
| Secretos y datos personales | Guardar claves privadas solo en servidor. Revisar artefactos de navegador, trazas, caché y errores. Minimizar campos y usar únicamente datos ficticios en pruebas. |
| Dependencias comprometidas | Justificar bibliotecas, verificar procedencia y compatibilidad, revisar cambios del archivo de bloqueo y analizar vulnerabilidades antes de integrar. |

## Auditoría

La aplicación aporta acción, actor autenticado, motivo cuando proceda y correlación. La base registra un evento de negocio por acción confirmada con entidad, ámbito e instante UTC en la misma transacción. Si falla el evento, se revierte la escritura. Un reintento idéntico no duplica el evento.

Un intento rechazado sigue una vía independiente para que la reversión no borre la evidencia. Probar que una denegación entre sociedades conserva el evento de seguridad y deja los datos intactos. Un fallo del registro no autoriza la operación. Restringir la consulta por permiso y ámbito del evento. Impedir edición y borrado ordinarios incluso a administradores de negocio.

Conservar cambios seleccionados de estado o asignación y solo nombres de campos personales. Excluir contraseñas, tokens, claves, identificadores fiscales completos y cuerpos de solicitudes. Definir plazos de conservación, protección adicional e incorporación de alertas en fases posteriores.

## Atlas AI

El asistente futuro solo invocará herramientas específicas. Autorizar al usuario y el recurso en cada llamada. Tratar textos de clientes, documentos y respuestas del modelo como contenido no fiable frente a instrucciones maliciosas. Prohibir SQL arbitrario generado por el modelo. Antes de escribir, presentar acción, destino y efecto y exigir confirmación explícita ligada a esos parámetros. Revalidar permisos al ejecutar. Un cambio de destino invalida la confirmación. Registrar usuario, herramienta, confirmación y resultado correlacionados sin conservar conversaciones completas por defecto.

Ver [ADR de autorización](adr/0004-authorization-model.md), [RLS](adr/0005-row-level-security.md) y [auditoría](adr/0011-audit-strategy.md).
