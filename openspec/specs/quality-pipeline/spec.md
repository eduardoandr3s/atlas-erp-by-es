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
El flujo SHALL ejecutar la prueba de integración de la sesión y de la administración de accesos después de los controles de origen, auditoría, instalación y compilación de su propio trabajo, sin depender del resultado de la base de datos ni del contenedor, con Auth, la base y la aplicación publicadas solo en 127.0.0.1, con secretos efímeros generados en la propia ejecución y sin conectarse a servicios remotos de Supabase.

#### Scenario: Cadena de confianza válida
- **WHEN** una revisión válida supera los controles anteriores
- **THEN** el paso de sesión se ejecuta y registra su resultado antes del éxito global

#### Scenario: Contexto filtrado
- **WHEN** un cambio permite que una petición lea datos de otra sociedad, herede el contexto de otra petición o use una sesión cerrada
- **THEN** el paso falla y el resultado global es fallido

#### Scenario: Administración sin control
- **WHEN** un cambio permite administrar accesos sin `access.manage`, sobre otra sociedad o sobre la propia membresía, o confirmar un cambio sin su evento de auditoría
- **THEN** el paso falla y el resultado global es fallido

### Requirement: Trabajos simultáneos independientes
El flujo SHALL ejecutar la verificación de la sesión en un trabajo simultáneo al de los demás controles. Cada trabajo SHALL superar por sí mismo los controles de origen y auditoría antes de instalar, SHALL instalar desde el bloqueo con las versiones declaradas y SHALL comprobar que el bloqueo queda intacto. El resultado global SHALL ser satisfactorio solo si todos los trabajos lo son sobre la misma revisión. Ningún trabajo ni paso obligatorio SHALL ser condicional ni tolerar su fallo, y un trabajo omitido, cancelado o pendiente SHALL NOT acreditar la revisión.

#### Scenario: Revisión válida
- **WHEN** se ejecuta una revisión válida
- **THEN** ambos trabajos registran el mismo SHA, ejecutan entre los dos todos los controles obligatorios y el resultado global es satisfactorio

#### Scenario: Fallo en un solo trabajo
- **WHEN** falla un control en uno de los trabajos y el otro termina correctamente
- **THEN** el resultado global es fallido, se identifica el trabajo y el paso, y el otro trabajo conserva su propio resultado

#### Scenario: Trabajo condicional o tolerante
- **WHEN** se revisa la definición del flujo
- **THEN** ningún trabajo ni paso obligatorio tiene condiciones de omisión ni tolera su fallo

#### Scenario: Origen no verificable
- **WHEN** el bloqueo o el manifiesto no superan el control de origen
- **THEN** los dos trabajos fallan antes de ejecutar npm

#### Scenario: Ejecución obsoleta
- **WHEN** llega otra revisión de la misma PR durante la ejecución
- **THEN** se cancelan los trabajos pendientes de la revisión anterior y ninguno acredita la nueva

### Requirement: Descarga de imágenes tolerante a fallos transitorios
La recreación de la base local y de Auth SHALL validar, antes de descargar, que todas las imágenes están fijadas por digest y proceden de los repositorios previstos. SHALL descargar solo las que falten, sin requerir credenciales, y SHALL arrancar los servicios sin permitir otras descargas. SHALL reintentar únicamente la descarga y solo ante errores transitorios del registro o de la red, con un número de intentos y un tiempo total acotados. Los reintentos SHALL NOT aplicarse al arranque de los servicios, a las migraciones ni a las pruebas.

#### Scenario: Imágenes ya presentes
- **WHEN** todas las imágenes están en el equipo
- **THEN** la recreación no contacta con ningún registro

#### Scenario: Límite temporal del registro
- **WHEN** el registro rechaza una descarga por exceso de peticiones y la acepta en un intento posterior
- **THEN** la recreación continúa y el registro de la ejecución muestra el reintento y su causa

#### Scenario: Registro no disponible
- **WHEN** se agotan los intentos o el tiempo total
- **THEN** el paso falla, identifica la descarga como causa, el resultado global es fallido y una base local anterior queda intacta

#### Scenario: Error definitivo
- **WHEN** el digest no existe, el acceso se deniega o el error no se reconoce como transitorio
- **THEN** la descarga falla sin reintentos

#### Scenario: Fallo de una prueba
- **WHEN** falla el arranque de un servicio, una migración o una prueba
- **THEN** no se repite de forma automática y el paso falla

#### Scenario: Imagen no fijada
- **WHEN** un cambio declara una imagen sin digest o de un repositorio no previsto
- **THEN** la recreación falla antes de descargarla, en cualquier trabajo que la ejecute
