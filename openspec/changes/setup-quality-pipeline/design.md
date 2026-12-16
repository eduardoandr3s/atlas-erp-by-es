# Design

## Context

La revisión 46ceb60 de Atlas ERP incluye una aplicación, un bloqueo npm y una prueba de humo que arranca la compilación en un puerto efímero de 127.0.0.1. No existe flujo en GitHub Actions. El CLI de OpenSpec instalado globalmente es 1.13.1. Aplican [ADR 0001](../../../docs/adr/0001-modular-monolith.md) y [ADR 0002](../../../docs/adr/0002-technology-stack.md).

## Goals / Non-Goals

Conseguir una señal de calidad trazable a la revisión probada, reproducible desde una copia limpia. No requiere acceso a datos, servicios empresariales, credenciales de despliegue ni políticas RLS. El flujo no modifica ramas, aprueba propuestas ni archiva cambios. Exigir técnicamente este control para fusionar en GitHub requiere una decisión posterior del propietario.

## Decisions

### Un trabajo secuencial

Proponer un trabajo estable llamado `quality` en un ejecutor efímero Linux alojado por GitHub, con límite de 15 minutos. Usar los [eventos de GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows) `pull_request` con destino a main al abrir, reabrir o actualizar, y `push` a main. Probar el resultado de integración propuesto en PR y el commit publicado en main. No duplicar ejecuciones con cada push a ramas de trabajo.

Cancelar solo ejecuciones obsoletas de la misma PR mediante un grupo por número. Los pushes de main deben permanecer independientes. Un único trabajo evita instalaciones repetidas y pasar artefactos entre ejecutores. Si falla un paso, detener la secuencia y dejar los posteriores como omitidos. Considerar paralelismo o caché cuando haya mediciones que lo justifiquen.

### Entorno y controles

1. Obtener la revisión del evento e identificar su SHA en el registro. Resolver Node desde [.nvmrc](../../../.nvmrc) y npm desde el campo `packageManager` del [manifiesto](../../../package.json). Comprobar y registrar versiones efectivas. Validar el formato y usar solo versiones exactas antes de interpolar datos del repositorio en comandos. Validar la cadena completa en bash, no línea a línea, escribir salidas del paso solo tras validarlas, pasar los valores a los comandos mediante variables de entorno y ejecutar bash con `pipefail`.
2. Auditar el bloqueo con `npm audit --package-lock-only --audit-level=high` antes de instalar, para que una dependencia con avisos graves se detenga sin ejecutar su código. Incluir dependencias de desarrollo. [El umbral de npm](https://docs.npmjs.com/cli/v11/commands/npm-audit/) determina la salida de error. Conservar avisos menores para evaluación y fallar si la auditoría no se puede completar. No ejecutar correcciones automáticas.
3. Ejecutar `npm ci` con dependencias de desarrollo, comprobar el árbol instalado con `npm ls --all` y verificar que el bloqueo permanece intacto. `npm ci` acepta un bloqueo que no refleja un override del manifiesto; `npm ls --all` lo rechaza. Incorporar `@fission-ai/openspec@1.13.1` exacto como devDependency y un script `npm run validate:specs` con `openspec validate --all --strict`. El paquete publicado requiere Node >=20.19.0. La versión local con bloqueo evita resolver el CLI global o descargar versiones flotantes en cada ejecución. Ver [override de cross-spawn](#override-de-cross-spawn).
4. Ejecutar el script de especificaciones en un paso propio y después `npm run lint`, `npm run typecheck`, `npm run build` y `npm test` con el mismo árbol de trabajo. Reutilizar [la prueba HTTP](../../../tests/smoke.test.mjs) que controla su servidor. El puerto 3100 queda reservado para uso local manual. Al terminar, comprobar de nuevo que el manifiesto y el bloqueo no han cambiado.

### Override de cross-spawn

OpenSpec 1.13.1 fija `cross-spawn@7.0.6`, afectado por [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) (Critical), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) y [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) (High). Son inyecciones de comandos o argumentos en Windows. En Linux el código que se ejecuta no cambia entre 7.0.6 y 7.1.2. Las versiones desde la 1.4.0 hasta la 2.2.0 fijan la versión afectada y las anteriores no dependen de `cross-spawn`. La 2.3.0 adopta la 7.1.2.

El propietario aprobó mantener OpenSpec 1.13.1 y forzar `cross-spawn@7.1.2` solo para ese paquete. Se usa la clave acotada `"@fission-ai/openspec@1.13.1"` en `overrides`. La 7.1.2 ya estaba en el bloqueo por ESLint con la misma integridad, así que no entra ningún artefacto nuevo. Si cambia la versión de OpenSpec, el override deja de aplicarse y la auditoría vuelve a decidir sobre la nueva versión. Se descarta la 2.x en este cambio porque es una versión mayor, añade dependencias y desalinea el CLI global y las skills del proyecto.

- Regenerar el bloqueo con npm 11.19.1: eliminar la entrada anidada `node_modules/@fission-ai/openspec/node_modules/cross-spawn` y ejecutar `npm install --package-lock-only`. npm no reaplica un override sobre una entrada ya bloqueada. npm 10 elimina además los campos `libc` del bloqueo.
- Verificar que `npm ls cross-spawn` muestra la 7.1.2 como `overridden` bajo OpenSpec y `deduped` bajo ESLint, que `npm ls --all` termina sin error y que `npm audit --audit-level=high` informa cero vulnerabilidades.
- Retirar el override y regenerar el bloqueo al actualizar OpenSpec a 2.3.0 o posterior, o a cualquier versión que declare `cross-spawn` >=7.1.1. La deuda queda registrada en la [guía de arquitectura](../../../docs/ARCHITECTURE.md), que se conserva tras archivar este cambio.

### Límites de confianza

Tratar el código de PR y los scripts npm como no confiables. Solicitar solo `contents: read`, desactivar la persistencia de credenciales de checkout, excluir secretos y permisos de escritura, evitar `pull_request_target` y fijar las acciones de checkout y Node por SHA completo verificado en sus repositorios oficiales. Seguir la [guía de seguridad de GitHub Actions](https://docs.github.com/en/actions/reference/security/secure-use). Evitar registrar entornos completos o ejecutar texto de títulos de PR. Next solo desactiva su telemetría con `NEXT_TELEMETRY_DISABLED`. OpenSpec la omite con `CI` activo y respeta `OPENSPEC_TELEMETRY=0` y `DO_NOT_TRACK=1`, y `OPENSPEC_NO_UPDATE_CHECK` evita su consulta de versiones. Definir todas en el trabajo.

## Risks / Trade-offs

- Una caída del registro deja la auditoría pendiente. Reintentar tras recuperar el servicio y conservar la evidencia del fallo.
- El resultado puede variar al publicarse nuevos avisos aunque el bloqueo sea idéntico. Revisar el aviso original antes de cambiar dependencias. El fin de soporte de ESLint 9 sigue documentado en [arquitectura](../../../docs/ARCHITECTURE.md).
- Una ejecución verde no demuestra aislamiento multiempresa ni reemplaza la revisión del propio flujo. Solicitar revisión previa de seguridad del diseño y comprobar permisos efectivos al implementar.
- El repositorio es público y `pull_request` ejecuta el flujo y los scripts de la propia PR. Una PR que modifique el flujo, el manifiesto, el bloqueo, `.npmrc`, `.nvmrc`, las pruebas, `openspec/config.yaml` o la configuración de lint, tipos, Next.js y PostCSS puede obtener una ejecución verde por sí misma. Revisar manualmente esos archivos en cada PR. La protección de rama, CODEOWNERS y la aprobación obligatoria de contribuidores externos quedan para una decisión posterior del propietario.

## Migration Plan

Tras la aprobación, verificar primero la secuencia local y luego solicitar autorización para publicar la rama de implementación y probar una PR. La validación de push a main requiere integración autorizada. Mantener pendiente la evidencia remota hasta observar los eventos. Ante regresión, proponer retirar solo el flujo y los ajustes de herramientas de este cambio conservando los controles locales anteriores.

## Revisión previa de seguridad

El propietario aprobó un único trabajo secuencial, los eventos de PR hacia main y push a main, OpenSpec como dependencia de desarrollo, el bloqueo de avisos High y Critical, los permisos mínimos con acciones fijadas por SHA y la cancelación limitada a la misma PR. La revisión de diseño de security_reviewer no encontró bloqueantes. Para evitar reutilizar datos de una PR, desactivar explícitamente la caché automática de setup-node. Validar las versiones antes de usarlas, comparar el bloqueo con el SHA probado y auditar contra el registro público incluyendo desarrollo. Aislar cada push por identificador de ejecución. Verificar los permisos efectivos y la concurrencia en GitHub antes del cierre.

Al aplicar la tarea 1.2, la auditoría detectó el aviso descrito en [override de cross-spawn](#override-de-cross-spawn). La nueva revisión de diseño de security_reviewer emitió PASS con un hallazgo Medium y tres Low, resueltos así:

- SR-01, Medium. `npm ci` no detecta un override sin aplicar al bloqueo. Se añaden `npm ls --all` tras la instalación y el procedimiento de regeneración.
- SR-02, Low. Faltaban avisos, verificación y criterio de retirada. Se documentan en este diseño y en la guía de arquitectura, con clave acotada a la versión de OpenSpec.
- SR-03, Low. La validación de versiones debía cubrir la cadena completa y el shell debía usar `pipefail`. Se incorpora en [entorno y controles](#entorno-y-controles).
- SR-04, Low. Una PR puede alterar sus propios controles. Se registra como riesgo residual.

Tras implementar, qa_engineer y security_reviewer revisaron en paralelo y ambos emitieron PASS para la implementación local, sin hallazgos Critical, High ni Medium. QA señaló cinco defectos Low de documentación, ya corregidos. Seguridad señaló tres Low:

- SEC-IMPL-01. El rango `[0-9]` de bash depende del locale y admitía dígitos no ASCII. Se usan dígitos ASCII explícitos.
- SEC-IMPL-02. La auditoría se ejecutaba después de instalar y de ejecutar OpenSpec. El propietario aprobó auditar el bloqueo antes de instalar.
- SEC-IMPL-03. La lista de revisión manual de SR-04 omitía `.npmrc` y la configuración de Next.js, PostCSS y OpenSpec. Se completa.
