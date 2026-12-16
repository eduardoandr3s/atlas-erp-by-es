# Tasks

## 1. Entorno reproducible

- [x] 1.1 Confirmar alcance, gestor y estrategia de pruebas con el propietario. Registrar versiones estables compatibles, procedencia y justificación de paquetes contrastando sus requisitos publicados.
- [x] 1.2 Preparar manifiesto, bloqueo, scripts, TypeScript estricto, ESLint y Tailwind sin sobrescribir documentación. Verificar instalación limpia con npm ci y rechazo de un bloqueo incompatible en copia aislada.

## 2. Primera ejecución local

- [x] 2.1 Crear layout y página raíz en src/app. Verificar respuesta HTTP en desarrollo, idioma, título, encabezado, contenido principal y ausencia de recursos externos o credenciales.
- [x] 2.2 Comprobar la presentación a 320 y 1280 píxeles y registrar evidencia de legibilidad sin desbordamiento.
- [x] 2.3 Automatizar la prueba HTTP del servidor compilado. Comprobar éxito, respuesta inesperada, tiempo de espera y liberación del puerto.

## 3. Evidencias y entrega

- [x] 3.1 Actualizar README, estado del hito 1 y referencias técnicas afectadas. Repetir el recorrido documentado desde una copia limpia y verificar enlaces y coherencia con los ADR.
- [x] 3.2 Ejecutar lint, typecheck, build, prueba de humo, análisis de dependencias y validación estricta OpenSpec. Comprobar fallo ante un error de tipos aislado y adjuntar resultados por escenario.
- [x] 3.3 Solicitar revisiones independientes en paralelo a QA y seguridad. Consolidar hallazgos, corregir defectos confirmados, añadir regresiones y repetir controles afectados y revisión de correcciones antes de presentar la entrega al propietario.

## Evidencia local de aceptación

Pruebas del 16 de diciembre de 2026 con Node 24.22.1, npm 11.19.1 y Firefox en Linux. Ningún servicio de negocio configurado.

| Escenario | Comprobación y resultado |
|---|---|
| Copia limpia | npm ci instaló 362 paquetes. SHA-256 de package-lock.json y AGENTS.md sin cambios tras instalación, compilación y arranque. |
| Bloqueo incoherente | En una copia temporal, declarar TypeScript 6.0.2 frente al bloqueo 6.0.3 produjo EUSAGE, salida 1, con el bloqueo intacto. |
| Apertura de la raíz | Desarrollo y producción local respondieron 200 con idioma es, título, main, h1 y estado inicial. Firefox registró cero recursos HTTP externos. |
| Pantalla estrecha | Inspección en Firefox a 1280 px y en un marco de 320 px. Anchos de contenido respectivos de 1280 y 320 en ambos modos. Texto legible sin desbordamiento ni controles simulados. |
| Recorrido correcto | En copia limpia pasaron lint, typecheck, build y npm test (1/1). npm audit comunicó cero vulnerabilidades. Advertencia de soporte de ESLint 9 registrada en la guía de arquitectura. |
| Fallos detectables | TypeScript rechazó asignar 42 a string con TS2322. En un entorno temporal con un proceso sustituto, la misma prueba devolvió 1 ante contenido inesperado y ante silencio de arranque (15 s). Ambos puertos pudieron volver a reservarse. |

Revisión independiente de QA y seguridad en paralelo. Ambos emitieron PASS para el arranque local sin defectos confirmados. Se comprobó la validación estricta OpenSpec y se verificaron los enlaces relativos. No se evaluaron módulos de negocio ni autenticación.
