# Spec Delta

## ADDED Requirements

### Requirement: Verificación de la base de datos
El flujo SHALL ejecutar la prueba automatizada de base de datos después de los controles de origen, auditoría e instalación, publicando la base solo en 127.0.0.1, sin secretos y sin conectarse a bases remotas.

#### Scenario: Políticas válidas
- **WHEN** una revisión válida supera los controles anteriores
- **THEN** el paso de base de datos se ejecuta y registra su resultado antes del éxito global

#### Scenario: Aislamiento roto
- **WHEN** una migración o política permite una lectura o escritura prohibida
- **THEN** el paso falla y el resultado global es fallido
