# Tasks

## 1. Preparación

- [ ] 1.1 Confirmar aprobación de alcance y dependencia con el propietario. Obtener revisión de diseño de seguridad y documentar la resolución de riesgos relevantes antes de implementar.
- [ ] 1.2 Incorporar el CLI exacto de OpenSpec y el script validate:specs. Validar en copia limpia con npm ci sin CLI global, verificar bloqueo intacto y comprobar rechazo de una especificación inválida en copia aislada.

## 2. Integración continua

- [ ] 2.1 Configurar el flujo quality para PR hacia main y push a main con identificación de revisión, límite temporal y cancelación solo por PR. Revisar sintaxis, filtros y grupos de concurrencia frente a los tres escenarios de eventos.
- [ ] 2.2 Fijar acciones por SHA completo y configurar lectura mínima, checkout sin credenciales persistentes y entorno Node/npm del repositorio. Contrastar referencias oficiales, permisos y versiones efectivas sin imprimir secretos.
- [ ] 2.3 Añadir instalación limpia, validación de especificaciones y auditoría con umbral High. Probar bloqueo inconsistente, informe grave y servicio no disponible en entorno controlado sin incorporar dependencias vulnerables al proyecto.
- [ ] 2.4 Encadenar lint, typecheck, build y prueba HTTP. Comprobar el recorrido local desde cero y repetir con un error de tipos aislado para confirmar salida no satisfactoria.

## 3. Evidencia y entrega

- [ ] 3.1 Actualizar README y ROADMAP con ejecución local equivalente, lectura de fallos y límites de la automatización. Verificar enlaces, vigencia de ADR y validación estricta de todos los elementos OpenSpec.
- [ ] 3.2 Tras controles iniciales solicitar revisiones independientes de QA y seguridad en paralelo. Resolver hallazgos confirmados, añadir regresiones aplicables y obtener nueva verificación de correcciones.
- [ ] 3.3 Con autorización de publicación, observar una PR de prueba y su actualización. Registrar enlaces, SHA, permisos, cancelación, fallo controlado y posterior ejecución verde. Confirmar que no se duplican trabajos en la rama de origen.
- [ ] 3.4 Tras autorización de integración, verificar la ejecución propia del push a main. Presentar resultados por escenario, distinguir pruebas locales y remotas y solicitar aprobación de cierre antes de archivar.
