# local-web-app Specification

## Purpose

Permitir que un colaborador reproduzca y compruebe el arranque local de Atlas ERP antes de conectar módulos empresariales.

## Requirements

### Requirement: Instalación reproducible
El repositorio SHALL documentar las versiones compatibles y una instalación desde la raíz con resolución de dependencias bloqueada.

#### Scenario: Copia limpia
- **WHEN** se siguen las instrucciones con el entorno indicado sin dependencias ni compilación previas
- **THEN** la instalación finaliza sin modificar el bloqueo y permite iniciar la aplicación sin credenciales de servicios

#### Scenario: Bloqueo incoherente
- **WHEN** se instala en una copia desechable con una dependencia declarada incompatible con el bloqueo
- **THEN** la instalación reproducible falla con diagnóstico sin regenerar el bloqueo silenciosamente

### Requirement: Entrada local accesible
La aplicación SHALL exponer una página de inicio en español, legible sin recursos remotos ni datos de negocio.

#### Scenario: Apertura de la raíz
- **WHEN** se solicita la raíz en desarrollo y en el servidor local de producción
- **THEN** se obtiene HTTP 200 con idioma español, título de documento, contenido principal y un encabezado principal Atlas ERP que identifica la aplicación, junto con su estado inicial

#### Scenario: Pantalla estrecha
- **WHEN** se consulta la página a 320 y 1280 píxeles de ancho
- **THEN** se lee el contenido completo sin desplazamiento horizontal ni controles ficticios

### Requirement: Controles locales
El proyecto SHALL permitir ejecutar por separado análisis estático, comprobación estricta de tipos, compilación y prueba de humo, documentando el orden necesario.

#### Scenario: Recorrido correcto
- **WHEN** se ejecuta la secuencia documentada desde una instalación limpia
- **THEN** cada comprobación termina con éxito y la prueba automatizada verifica la raíz compilada y libera el puerto

#### Scenario: Fallos detectables
- **WHEN** se introduce un error de tipos o una respuesta inesperada en una copia aislada
- **THEN** el control correspondiente devuelve un código distinto de cero y la prueba no deja procesos abiertos
