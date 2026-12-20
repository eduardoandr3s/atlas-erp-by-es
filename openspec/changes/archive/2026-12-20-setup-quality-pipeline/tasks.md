# Tasks

## 1. Preparación

- [x] 1.1 Confirmar aprobación de alcance y dependencia con el propietario. Obtener revisión de diseño de seguridad y documentar la resolución de riesgos relevantes antes de implementar.
- [x] 1.2 Incorporar el CLI exacto de OpenSpec y el script validate:specs. Validar en copia limpia con npm ci sin CLI global, verificar bloqueo intacto y comprobar rechazo de una especificación inválida en copia aislada.

## 2. Integración continua

- [x] 2.1 Configurar el flujo quality para PR hacia main y push a main con identificación de revisión, límite temporal y cancelación solo por PR. Revisar sintaxis, filtros y grupos de concurrencia frente a los tres escenarios de eventos.
- [x] 2.2 Fijar acciones por SHA completo y configurar lectura mínima, checkout sin credenciales persistentes y entorno Node/npm del repositorio. Contrastar referencias oficiales, permisos y versiones efectivas sin imprimir secretos. Probar el rechazo de versiones vacías, multilínea o con prefijo.
- [x] 2.3 Añadir instalación limpia, validación de especificaciones y auditoría con umbral High. Probar bloqueo inconsistente, override sin aplicar al bloqueo, informe grave y servicio no disponible en entorno controlado sin incorporar dependencias vulnerables al proyecto.
- [x] 2.4 Encadenar lint, typecheck, build y prueba HTTP. Comprobar el recorrido local desde cero y repetir con un error de tipos aislado para confirmar salida no satisfactoria.
- [x] 2.5 Por SEC-IMPL-12, validar también los orígenes del manifiesto y probar dependencias y overrides externos. Por SEC-IMPL-04, comprobar antes de cualquier comando npm que cada paquete del bloqueo procede del registro público con la URL de su ruta y versión e integridad sha512, sin alias, enlaces ni `hasShrinkwrap`, y rechazar `npm-shrinkwrap.json`, `yarn.lock` y `.npmrc`. Instalar con `--prefer-online`. Probar el bloqueo actual, variantes manipuladas y el recorrido completo.

## 3. Evidencia y entrega

- [x] 3.1 Actualizar README y ROADMAP con ejecución local equivalente, lectura de fallos y límites de la automatización. Verificar enlaces, vigencia de ADR y validación estricta de todos los elementos OpenSpec.
- [x] 3.2 Tras controles iniciales solicitar revisiones independientes de QA y seguridad en paralelo. Resolver hallazgos confirmados, añadir regresiones aplicables y obtener nueva verificación de correcciones.
- [x] 3.3 Con autorización de publicación, observar una PR de prueba y su actualización. Registrar enlaces, SHA, permisos, cancelación, fallo controlado y posterior ejecución verde. Confirmar que no se duplican trabajos en la rama de origen.
- [x] 3.4 Tras autorización de integración, verificar la ejecución propia del push a main. Presentar resultados por escenario, distinguir pruebas locales y remotas y solicitar aprobación de cierre antes de archivar.

## Evidencia local de aceptación

Pruebas del 17 de diciembre de 2026 con Node 24.22.1 y npm 11.19.1 en Linux, en copias limpias del árbol de trabajo y sin el CLI global de OpenSpec en el PATH. La regla de origen del bloqueo se probó con jq 1.8.1. Los pasos `run:` del flujo se ejecutaron tal cual con `bash -eo pipefail`. Checkout y setup-node se emularon con la copia y la versión local de Node. Ningún servicio de negocio configurado.

| Escenario | Comprobación y resultado |
|---|---|
| Entorno válido | npm ci instaló 420 paquetes y `npm ls --all` terminó sin error. SHA-256 del manifiesto y del bloqueo sin cambios. `npm run validate:specs` usó el CLI local 1.13.1 y validó 4 de 4 elementos. |
| Override de cross-spawn | Antes, `npm audit` informaba 2 vulnerabilidades Critical. El bloqueo regenerado con npm 11.19.1 coincide byte a byte con una regeneración independiente desde 46ceb60. Respecto al bloqueo anterior solo desaparece la entrada anidada de `cross-spawn` 7.0.6. `npm ls cross-spawn` muestra 7.1.2 `overridden` bajo OpenSpec y `deduped` bajo ESLint, y la auditoría informa cero vulnerabilidades. |
| Especificación inválida | En una copia aislada, sustituir SHALL por «debería» en un requisito produjo salida 1 con 3 elementos válidos y 1 fallido. |
| Instalación incoherente | Declarar TypeScript 6.0.2 frente al bloqueo 6.0.3 produjo EUSAGE con salida 1. El bloqueo quedó intacto y no se creó `node_modules`. |
| Override sin aplicar | Con el override en el manifiesto y un bloqueo desfasado con `cross-spawn` 7.0.6, npm ci terminó con 0 y `npm ls --all` con 1 y ELSPROBLEMS. En el flujo, la auditoría previa ya detiene este caso porque el bloqueo contiene la versión afectada. `npm ls --all` queda como segunda barrera para overrides sin avisos publicados. |
| Vulnerabilidad grave | Sin override, `npm audit` con umbral High e inclusión de desarrollo terminó con 1 e informó 2 vulnerabilidades Critical en una dependencia de desarrollo. Manifiesto y bloqueo intactos. Con el flujo completo, «Auditar dependencias» falló antes de instalar, los nueve pasos posteriores quedaron omitidos y no se creó `node_modules`. |
| Auditoría no disponible | Contra un puerto cerrado, una respuesta HTTP 503 y una respuesta 200 con JSON inválido de un registro simulado, la auditoría terminó con 1 en los tres casos. Con `--package-lock-only`, el puerto cerrado y la respuesta 503 también terminaron con 1. |
| Versiones | De 19 combinaciones de `.nvmrc` y `packageManager`, solo la válida pasó, tanto con `LC_ALL=es_ES.UTF-8` como con `C.UTF-8`. Se rechazaron valores vacíos, ausentes, nulos, numéricos, multilínea, con CRLF, con prefijo «v», parciales, rangos, otro gestor, sufijo de integridad, JSON inválido y dígitos no ASCII, sin escribir salidas del paso. La comprobación de versiones efectivas falló ante una versión esperada distinta. |
| Sintaxis y eventos | Un verificador local analizó el YAML y superó 26 comprobaciones: eventos, ramas y tipos, sin filtros de rutas, permisos, SHA, credenciales, caché, ausencia de expresiones en `run:`, de `continue-on-error` y de `if:`, telemetría y orden de pasos. Detectó cinco defectos introducidos a propósito. No se usó actionlint. |
| Concurrencia | La evaluación del grupo dio el mismo grupo con cancelación para dos ejecuciones de la PR 7, otro grupo para la PR 8 y grupos distintos sin cancelación para dos pushes a main. |
| Origen del bloqueo | La regla final, ejecutada con `jq -n`, se probó en 44 casos. Aceptó el bloqueo real, con 503 entradas verificadas y 6 empaquetadas anidadas sin `resolved` ni `integrity`, y una empaquetada anidada sin origen, que npm descarga del registro por nombre y versión. Rechazó las otras 42. En 32 imprimió la clave afectada, escapada con `tojson`: versión, URL, host, protocolo, query o git distintos; `resolved` o integridad ausentes, no sha512 o con salto final; versiones numéricas, no semver, con salto final o con `../`; `name` en primer nivel o anidado; `link`; `hasShrinkwrap`; claves fuera de `node_modules`, con `..`, con barra final o con salto de línea; empaquetadas con `resolved` o `integrity`, y entrada no objeto. Las 10 estructurales dieron un mensaje general: lockfileVersion 2, `packages` ausente o como lista, documento como lista, vacío, solo con espacios, doble, truncado o ausente, y ejecución sin `-n`. El script común rechazó `.npmrc`, `npm-shrinkwrap.json` y `yarn.lock`, también como enlaces rotos en el caso de `.npmrc` y `yarn.lock`. En el flujo completo detuvieron el paso 4 las evasiones por `inBundle` anidado y por `name`, un `.npmrc` y un `yarn.lock` que daba a una empaquetada anidada sin origen el tarball de la 7.0.6 o un origen http, con los 13 posteriores omitidos y sin `node_modules`. Una integridad de la 7.0.6 en la entrada 7.1.2 superó la regla y la auditoría y falló al instalar con EINTEGRITY pese a la caché caliente. Sin `--prefer-online` se instalaba la 7.0.6. Antes de endurecer la regla, ambos revisores reprodujeron las evasiones por `inBundle` y `name` con la 7.0.6 instalada, y una versión con `../` superaba la auditoría y solo la detenía `npm ci` con `Invalid Version`. Después, seguridad y el implementador reprodujeron la vía de `yarn.lock`: sin rechazarlo, el flujo quedaba en verde con la 7.0.6 instalada aun con `--prefer-online`. |
| Recorrido correcto | Con la regla final, los 15 pasos `run:` de los 17 del trabajo terminaron con éxito en unos 9 segundos, prueba de humo 1 de 1, y manifiesto y bloqueo conservaron su SHA-256. Un análisis con PyYAML confirmó que «Verificar el origen del bloqueo» va cuarto, entre «Resolver versiones de Node y npm» y «Preparar Node», antes del primer comando npm, que `npm ci` usa `--prefer-online` y el registro público, y que no hay expresiones en `run:`, `if:` ni `continue-on-error`, con acciones fijadas por SHA. |
| Fallo de calidad | Con un archivo aislado que asigna 42 a string, «Comprobar tipos» falló con TS2322. Los tres pasos posteriores quedaron omitidos y el resultado global fue fallido. |
| Documentación | Tras la regla de origen, 120 enlaces relativos y anclas verificados en 22 archivos de README, `docs/` y este cambio. Los tres GHSA existen con la severidad documentada. ADR 0002 sigue vigente. `npx --no -- openspec` usa el CLI local y no descarga otro paquete si falta. |

## Evidencia remota en GitHub

Ejecuciones del 17 de diciembre de 2026 en ejecutores ubuntu-24.04 con Node 24.22.1 y npm 11.19.1. En todas, el token tuvo solo los permisos `Contents: read` y `Metadata: read`, y el SHA probado fue el commit de fusión propuesto por GitHub para la PR. En estas ejecuciones GitHub muestra 20 pasos: los 16 que tenía entonces el flujo y 4 del sistema, que preparan y cierran el trabajo. Los recuentos de esta tabla se refieren a los 16 pasos del flujo de entonces, que son 17 desde que se añadió la regla de origen del bloqueo.

| Escenario | Ejecución y resultado |
|---|---|
| PR abierta | [PR #1](https://github.com/eduardoandr3s/atlas-erp-by-es/pull/1), run [49928134094](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/49928134094). Probó la fusión f129c0f con cabecera c3e98f0. Los 16 pasos del flujo terminaron con éxito en 29 segundos. El repositorio no guardó cachés de Actions. |
| PR actualizada | Run [49931812188](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/49931812188) sobre 32c3193 con la auditoría previa a la instalación. Éxito. |
| Cancelación | En la [PR #2](https://github.com/eduardoandr3s/atlas-erp-by-es/pull/2), temporal y cerrada sin fusionar, la run [49931859964](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/49931859964) de 68f5d3d se canceló durante «Preparar Node», entonces cuarto paso del flujo, al llegar 2bbb457. Los 12 pasos posteriores quedaron omitidos. La run de la PR #1 se ejecutaba a la vez y terminó con éxito. |
| Fallo controlado | Run [49931881420](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/49931881420) de 2bbb457. «Comprobar tipos» falló con TS2322, los pasos posteriores quedaron omitidos y la conclusión fue `failure`. |
| Verde posterior | Run [49932005600](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/49932005600) de e2b3ebd, que revierte el error. Los 16 pasos del flujo terminaron con éxito. |
| Cambio documental | Run [49932811109](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/49932811109) de 2c5a022, que solo registra esta evidencia. Los 16 pasos del flujo terminaron con éxito. |
| Rama de origen | Los pushes a `chore/setup-quality-pipeline` y a la rama temporal no generaron ninguna ejecución con evento push. La rama temporal se borró al cerrar la PR #2. |

La [ejecución 50182842053](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50182842053) de 4ddf7cb superó los 17 pasos del flujo (21 con los del sistema). Fue la primera con la regla del bloqueo. El traspaso registró jq 1.7 y la fusión propuesta eda6fad. Esta ejecución es anterior a SEC-IMPL-12.

## Verificación local de SEC-IMPL-12 · 20 de diciembre de 2026

- Con jq 1.8.1 pasaron los 120 casos de [manifiesto](../../../../tests/manifest-sources.sh) y los 44 del bloqueo. En copias limpias con una URL externa en overrides o en devDependencies (casos 17 y 20), el paso 4 falló antes de npm, quedaron 13 pasos omitidos y no se creó node_modules.
- Con el manifiesto real pasaron los 15 pasos de shell, incluidos auditoría, instalación, OpenSpec, lint, tipos, compilación y prueba HTTP. Se emularon checkout y setup-node. Node 24.22.1 y npm 11.19.1. El manifiesto y el bloqueo quedaron intactos.
- QA y seguridad emitieron PASS tras verificar la corrección de QA-15. El diagnóstico de un selector inválido muestra la ruta del padre sin revelar la URL. SEC-IMPL-12 queda resuelto. El aislamiento multiempresa no aplica a este cambio.

## Verificación remota de SEC-IMPL-12 e integración · 20 de diciembre de 2026

- La [ejecución de la PR #1](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50685349814) con cabecera `120edda` probó la fusión propuesta `5e26535`. Pasaron los 21 pasos, incluido el control del manifiesto con jq 1.7.
- Tras integrar por squash, la [ejecución por push a main](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50685769215) probó el commit publicado `2df4196c6ac005d64994f04e42038c8c9b40263a`. El trabajo quality duró 23 segundos. Pasaron los 17 pasos del flujo y los 4 del sistema. El token solo tuvo permisos de lectura de contenido y metadatos.
- El control de origen, auditoría (cero vulnerabilidades), instalación, árbol, OpenSpec (4/4), lint, tipos, compilación, prueba HTTP y comprobación final del bloqueo pasaron. Los casos negativos del manifiesto se verificaron localmente. El propietario aprobó el cierre y el archivo el 20 de diciembre de 2026.
