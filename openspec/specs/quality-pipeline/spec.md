# quality-pipeline Specification

## Purpose

Proporcionar al equipo evidencia automática de la calidad de cada revisión candidata y publicada en la rama principal de Atlas ERP.

## Requirements

### Requirement: Ejecuciones vinculadas a la revisión
El sistema SHALL ejecutar los controles sobre la revisión de integración al abrir, reabrir o actualizar una PR hacia main y sobre cada push a main, identificando el evento y el SHA probado.

#### Scenario: Cambio documental
- **WHEN** una PR hacia main solo modifica una especificación
- **THEN** se ejecuta la misma validación completa que para un cambio de aplicación

#### Scenario: Actualización concurrente
- **WHEN** llega otra revisión de la misma PR durante una ejecución
- **THEN** se cancela la ejecución obsoleta sin acreditar la nueva revisión ni interrumpir otras PR o publicaciones en main

#### Scenario: Publicación
- **WHEN** se publica una revisión en main
- **THEN** queda un resultado propio del commit publicado, independiente de la PR

### Requirement: Verificación reproducible
El sistema SHALL preparar un entorno limpio con las versiones declaradas, instalar desde el bloqueo y ejecutar OpenSpec estricto, auditoría de dependencias, lint, tipos, compilación y prueba HTTP de esa compilación.

#### Scenario: Entorno válido
- **WHEN** se ejecuta una revisión válida sin CLI de OpenSpec preinstalado ni servicios empresariales
- **THEN** se identifican las versiones usadas, el bloqueo queda intacto y cada paso obligatorio registra su resultado antes del éxito global

#### Scenario: Instalación incoherente
- **WHEN** el manifiesto y el bloqueo son incompatibles
- **THEN** la instalación falla sin regenerar el bloqueo ni dar por superadas las pruebas

#### Scenario: Fallo de calidad
- **WHEN** falla un requisito de OpenSpec, lint, tipos, compilación o prueba de humo
- **THEN** se identifica el paso fallido, el resultado global es fallido y los pasos omitidos no cuentan como superados

### Requirement: Auditoría y permisos mínimos
La ejecución SHALL operar sin secretos de aplicación, despliegue o escritura, sin persistir credenciales de Git y con acceso al contenido de solo lectura. El control de dependencias SHALL impedir un resultado satisfactorio con vulnerabilidades High o Critical, si la auditoría queda incompleta, si el manifiesto permite orígenes externos o si algún paquete del bloqueo no se puede vincular a la versión publicada que declara.

#### Scenario: Origen del manifiesto no verificable
- **WHEN** package.json contiene una dependencia o un override ajeno al registro, incluso anidado, o una sección de dependencias u overrides con estructura inválida
- **THEN** la ejecución falla antes de ejecutar npm e identifica la sección afectada sin imprimir el valor rechazado

#### Scenario: Origen del bloqueo no verificable
- **WHEN** una entrada del bloqueo declara un nombre o una versión distintos de los que descarga, procede de un origen distinto del registro público o carece de integridad sha512, o el repositorio incluye un `npm-shrinkwrap.json`, un `yarn.lock` o un `.npmrc` que cambiarían lo que se instala
- **THEN** la ejecución falla antes de ejecutar npm, identifica la causa y no modifica el bloqueo

#### Scenario: Vulnerabilidad grave
- **WHEN** el informe detecta una vulnerabilidad High o Critical en dependencias directas, transitivas o de desarrollo
- **THEN** el paso falla y se conserva el diagnóstico sin modificar automáticamente dependencias

#### Scenario: Auditoría no disponible
- **WHEN** el servicio de auditoría no devuelve un resultado válido
- **THEN** la ejecución no se declara satisfactoria y queda identificado el control pendiente

#### Scenario: Código de una solicitud de integración
- **WHEN** se ejecuta código de una PR
- **THEN** el trabajo utiliza acciones fijadas por revisión inmutable, no recibe permisos de escritura ni secretos empresariales y no publica artefactos ni despliega la aplicación

### Requirement: Verificación del contenedor
El flujo SHALL construir la imagen de la aplicación y ejecutar la prueba automatizada del contenedor después de los controles de origen, auditoría, instalación y prueba de humo, sin iniciar sesión en registros, publicar imágenes ni recibir secretos.

#### Scenario: Contenedor válido
- **WHEN** una revisión válida supera los controles anteriores
- **THEN** el paso del contenedor se ejecuta y registra su resultado antes del éxito global

#### Scenario: Contenedor defectuoso
- **WHEN** la imagen no compila o el contenedor no supera la prueba
- **THEN** el paso falla, el resultado global es fallido y no se publica ninguna imagen

#### Scenario: Controles previos fallidos
- **WHEN** falla la comprobación de origen, la auditoría o la instalación
- **THEN** no se construye la imagen

### Requirement: Verificación de la base de datos
El flujo SHALL ejecutar la prueba automatizada de base de datos después de los controles de origen, auditoría e instalación, publicando la base solo en 127.0.0.1, sin secretos y sin conectarse a bases remotas.

#### Scenario: Políticas válidas
- **WHEN** una revisión válida supera los controles anteriores
- **THEN** el paso de base de datos se ejecuta y registra su resultado antes del éxito global

#### Scenario: Aislamiento roto
- **WHEN** una migración o política permite una lectura o escritura prohibida
- **THEN** el paso falla y el resultado global es fallido

### Requirement: Verificación de la sesión
El flujo SHALL ejecutar la prueba de integración de la sesión y de la administración de accesos después de la verificación de la base de datos, con Auth, la base y la aplicación publicadas solo en 127.0.0.1, con secretos efímeros generados en la propia ejecución y sin conectarse a servicios remotos de Supabase.

#### Scenario: Cadena de confianza válida
- **WHEN** una revisión válida supera los controles anteriores
- **THEN** el paso de sesión se ejecuta y registra su resultado antes del éxito global

#### Scenario: Contexto filtrado
- **WHEN** un cambio permite que una petición lea datos de otra sociedad, herede el contexto de otra petición o use una sesión cerrada
- **THEN** el paso falla y el resultado global es fallido

#### Scenario: Administración sin control
- **WHEN** un cambio permite administrar accesos sin `access.manage`, sobre otra sociedad o sobre la propia membresía, o confirmar un cambio sin su evento de auditoría
- **THEN** el paso falla y el resultado global es fallido
