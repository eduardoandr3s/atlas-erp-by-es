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

1. Obtener la revisión del evento e identificar su SHA en el registro. Resolver Node desde [.nvmrc](../../../.nvmrc) y npm desde el campo `packageManager` del [manifiesto](../../../package.json). Comprobar y registrar versiones efectivas. Validar el formato y usar solo versiones exactas antes de interpolar datos del repositorio en comandos.
2. Ejecutar `npm ci` con dependencias de desarrollo y comprobar que el bloqueo permanece intacto. Incorporar `@fission-ai/openspec@1.13.1` exacto como devDependency y un script `npm run validate:specs` con `openspec validate --all --strict`. El paquete publicado requiere Node >=20.19.0. La versión local con bloqueo evita resolver el CLI global o descargar versiones flotantes en cada ejecución.
3. Ejecutar el script de especificaciones y `npm audit --audit-level=high` en pasos separados. Incluir dependencias de desarrollo. [El umbral de npm](https://docs.npmjs.com/cli/v11/commands/npm-audit/) determina la salida de error. Conservar avisos menores para evaluación y fallar si la auditoría no se puede completar. No ejecutar correcciones automáticas.
4. Ejecutar `npm run lint`, `npm run typecheck`, `npm run build` y `npm test` con el mismo árbol de trabajo. Reutilizar [la prueba HTTP](../../../tests/smoke.test.mjs) que controla su servidor. El puerto 3100 queda reservado para uso local manual.

### Límites de confianza

Tratar el código de PR y los scripts npm como no confiables. Solicitar solo `contents: read`, desactivar la persistencia de credenciales de checkout, excluir secretos y permisos de escritura, evitar `pull_request_target` y fijar las acciones de checkout y Node por SHA completo verificado en sus repositorios oficiales. Seguir la [guía de seguridad de GitHub Actions](https://docs.github.com/en/actions/reference/security/secure-use). Evitar registrar entornos completos o ejecutar texto de títulos de PR. Desactivar telemetría de Next y OpenSpec en CI según soporte comprobado al aplicar.

## Risks / Trade-offs

- Una caída del registro deja la auditoría pendiente. Reintentar tras recuperar el servicio y conservar la evidencia del fallo.
- El resultado puede variar al publicarse nuevos avisos aunque el bloqueo sea idéntico. Revisar el aviso original antes de cambiar dependencias. El fin de soporte de ESLint 9 sigue documentado en [arquitectura](../../../docs/ARCHITECTURE.md).
- Una ejecución verde no demuestra aislamiento multiempresa ni reemplaza la revisión del propio flujo. Solicitar revisión previa de seguridad del diseño y comprobar permisos efectivos al implementar.

## Migration Plan

Tras la aprobación, verificar primero la secuencia local y luego solicitar autorización para publicar la rama de implementación y probar una PR. La validación de push a main requiere integración autorizada. Mantener pendiente la evidencia remota hasta observar los eventos. Ante regresión, proponer retirar solo el flujo y los ajustes de herramientas de este cambio conservando los controles locales anteriores.
