# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
