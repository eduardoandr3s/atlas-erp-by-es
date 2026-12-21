# container-environment Specification

## Purpose
Permitir que un colaborador construya y ejecute Atlas ERP en un contenedor reproducible y con privilegios mínimos, sin depender de las versiones de Node y npm instaladas en su equipo.

## Requirements

### Requirement: Imagen reproducible
El repositorio SHALL definir una imagen que use la versión de Node de `.nvmrc` y la de npm de `packageManager` sobre una imagen base fijada por digest, instale desde el bloqueo sin regenerarlo ni ejecutar scripts de instalación y compile la aplicación sin credenciales.

#### Scenario: Copia limpia
- **WHEN** se construye la imagen desde una copia limpia con acceso a Docker Hub y al registro público de npm
- **THEN** la compilación termina con éxito, el bloqueo del repositorio queda intacto y el contenedor informa las mismas versiones de Node y npm que `.nvmrc` y `packageManager`

#### Scenario: Bloqueo incoherente
- **WHEN** se construye la imagen con un manifiesto incompatible con el bloqueo en una copia desechable
- **THEN** la compilación falla en la instalación sin generar una imagen

#### Scenario: Archivos locales sensibles
- **WHEN** la copia local contiene `.env`, `.env.local`, `.npmrc`, `.git`, `node_modules` o `.next`
- **THEN** ninguno de esos archivos entra en el contexto de compilación ni en la imagen

### Requirement: Ejecución con privilegios mínimos
El contenedor SHALL ejecutar la aplicación con un usuario distinto de root, sin capacidades del kernel, sin escalada de privilegios, con el sistema de archivos de solo lectura salvo un directorio temporal y publicado solo en la interfaz local del equipo.

#### Scenario: Arranque con Compose
- **WHEN** se ejecuta el arranque documentado con Docker Compose
- **THEN** el servicio queda sano, `http://127.0.0.1:3100` responde HTTP 200 con la página inicial en español y el puerto no se publica en otras interfaces

#### Scenario: Puerto alternativo
- **WHEN** se indica otro puerto local o el valor 0 mediante la variable documentada
- **THEN** el servicio se publica en ese puerto o en uno libre de 127.0.0.1 sin modificar archivos

#### Scenario: Intento de escritura
- **WHEN** el proceso del contenedor intenta escribir en el directorio de la aplicación
- **THEN** la escritura falla y el proceso no se ejecuta con uid 0

### Requirement: Verificación automatizada del contenedor
El proyecto SHALL ofrecer una prueba que construya y arranque el contenedor en un puerto libre, verifique la respuesta, las versiones y los privilegios, y retire siempre los recursos que haya creado.

#### Scenario: Recorrido correcto
- **WHEN** se ejecuta la prueba del contenedor con Docker disponible
- **THEN** cada comprobación termina con éxito y al terminar no quedan contenedores ni redes del proyecto de prueba

#### Scenario: Fallo detectable
- **WHEN** el contenedor no llega a estar sano o la página no contiene el contenido esperado
- **THEN** la prueba termina con código distinto de cero y retira igualmente los recursos creados
