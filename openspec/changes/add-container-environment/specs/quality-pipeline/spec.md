# Spec Delta

## ADDED Requirements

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
