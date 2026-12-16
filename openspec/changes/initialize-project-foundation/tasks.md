# Tasks

## 1. Orientación y alcance

- [ ] 1.1 Redactar README.md como índice y verificar que distingue estado actual, herramientas previstas y flujo de aprobación, preservando AGENTS.md.
- [ ] 1.2 Redactar docs/PROJECT.md con propósito formativo, grupo industrial, mapa de los quince módulos y matriz de acuerdos. Comprobar que D01–D13 aparecen una vez cada uno en la matriz.

## 2. Arquitectura y negocio

- [ ] 2.1 Documentar en docs/ARCHITECTURE.md el stack y los límites del monolito. Seguir un alta desde la interfaz hasta la persistencia para verificar responsabilidades, validación y autorización.
- [ ] 2.2 Elaborar el diagrama conceptual de docs/DATABASE.md. Verificar con dos sociedades ficticias las cardinalidades, relaciones de delegación, referencias entre terceros e instalaciones, precisión monetaria y tratamiento temporal.
- [ ] 2.3 Incluir en docs/DATABASE.md casos de reintento, edición concurrente y fallo parcial. Revisar que cada uno indique qué datos deben conservarse.
- [ ] 2.4 Redactar docs/BUSINESS_RULES.md. Recorrer un alta sin NIF o RUT, una operación que exige identificación y el archivo de un perfil con proveedor activo. Separar restricciones futuras y reglas pendientes de aprobación.

## 3. Seguridad y revisión

- [ ] 3.1 Documentar en docs/SECURITY.md amenazas y controles con OWASP Top 10 y ASVS como referencias. Comprobar cobertura de secretos, datos personales, límites de frecuencia, IDOR, inyección, XSS y dependencias.
- [ ] 3.2 Añadir una matriz de acceso con membresías, RBAC, contexto, RLS y revocación. Verificar resultados esperados para acceso legítimo, otra sociedad, instalación restringida y privilegios acumulados.
- [ ] 3.3 Describir auditoría híbrida y límites de Atlas AI. Contrastar una escritura confirmada con una denegación y comprobar que los ejemplos excluyen secretos y datos reales.

## 4. Registro de decisiones y planificación

- [ ] 4.1 Elaborar en docs/adr/ los ADR 0001–0005 de arquitectura, stack y aislamiento. Revisar alternativas, consecuencias, riesgos, estado y enlaces con D02–D04 y D11.
- [ ] 4.2 Elaborar los ADR 0006–0011 de terceros, delegaciones, instalaciones, fiscalidad, ciclo de vida y auditoría. Verificar correspondencia con D05–D10 y D12 sin elevar detalles pendientes a acuerdos.
- [ ] 4.3 Redactar docs/ROADMAP.md con épicas, dependencias y enlaces a historias, tareas y criterios de aceptación de OpenSpec. Recorrer el flujo hasta el cobro simulado y verificar que se distingue D13 del MVP industrial completo y de la gestión futura de proveedores.
- [ ] 4.4 Contrastar D05–D10 con add-customer-management. Seguir D07 desde PROJECT hasta el ADR 0007, DATABASE y los escenarios de delegaciones. Comprobar que cada documento aporta su parte sin duplicar requisitos.

## 5. Validación documental

- [ ] 5.1 Recorrer los enlaces relativos y contrastar cada escenario de project-foundation con una sección local. Registrar omisiones y corregir referencias rotas o afirmaciones de capacidades inexistentes.
- [ ] 5.2 Verificar que la guía de calidad cubre revisión de diseño, lint, typecheck, Vitest, integración, Playwright, seguridad, revisión paralela de QA y seguridad, regresiones y nueva revisión antes del cierre.
- [ ] 5.3 Ejecutar openspec validate initialize-project-foundation --strict y revisar el inventario de archivos. Presentar resultados y límites de la revisión documental al propietario sin archivar ni iniciar otra fase.
