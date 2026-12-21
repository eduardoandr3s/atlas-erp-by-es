# Spec Delta

## ADDED Requirements

### Requirement: Verificación de la sesión
El flujo SHALL ejecutar la prueba de integración de la sesión después de la verificación de la base de datos, con Auth, la base y la aplicación publicadas solo en 127.0.0.1, con secretos efímeros generados en la propia ejecución y sin conectarse a servicios remotos de Supabase.

#### Scenario: Cadena de confianza válida
- **WHEN** una revisión válida supera los controles anteriores
- **THEN** el paso de sesión se ejecuta y registra su resultado antes del éxito global

#### Scenario: Contexto filtrado
- **WHEN** un cambio permite que una petición lea datos de otra sociedad, herede el contexto de otra petición o use una sesión cerrada
- **THEN** el paso falla y el resultado global es fallido
