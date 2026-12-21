# Tasks

## 1. Diseño y aprobación

- [x] 1.1 Revisión de diseño de security_reviewer (base de datos y RLS). Registrar hallazgos y resolución en design.md.
- [x] 1.2 Aprobación del propietario de las decisiones señaladas en la propuesta.

## 2. Base de datos local

- [x] 2.1 Crear `supabase/compose.yaml` con la imagen fijada por digest, publicación en 127.0.0.1 y volumen con nombre. Verificar salud y que el puerto no se publica en otras interfaces.
- [x] 2.2 Crear `scripts/local-database.mjs` con `reset` y `stop` y sus scripts npm. Verificar recreación desde cero y fallo identificable ante una migración defectuosa sin aplicación parcial.

## 3. Modelo y RLS

- [x] 3.1 Migración con las cuatro tablas, restricciones, claves compuestas e índices. Verificar los escenarios de integridad.
- [x] 3.2 Funciones `private`, RLS, políticas y privilegios. Verificar los escenarios de lectura aislada, anónimo, escritura y conexión reutilizada.
- [x] 3.3 Semilla ficticia con Atlas ES y Atlas CL y sus delegaciones, sin usuarios.

## 4. Verificación automatizada

- [x] 4.1 Pruebas pgTAP en `supabase/tests/` y `tests/database.test.mjs` con `npm run test:db`. Comprobar limpieza de contenedores, redes y volúmenes.
- [x] 4.2 Comprobar en copia desechable que una política permisiva y una migración defectuosa hacen fallar la prueba.
- [x] 4.3 Añadir el paso al flujo `quality`.

## 5. Documentación y revisión

- [x] 5.1 Actualizar README, DATABASE, SECURITY, ARCHITECTURE y la hoja de ruta. Verificar enlaces.
- [x] 5.2 Ejecutar la secuencia completa de controles y registrar resultados por escenario.
- [x] 5.3 Solicitar en paralelo revisión de qa_engineer y security_reviewer, consolidar, corregir, añadir regresiones y solicitar nueva revisión.
- [x] 5.4 Con autorización, publicar la rama, abrir la PR y registrar la ejecución remota.
- [x] 5.5 Con autorización, integrar, verificar en main y solicitar aprobación para archivar.

## Nota sobre el orden

El propietario pidió preparar el siguiente cambio en otra rama y aplicarlo para subirlo por separado. Se implementó en un worktree desde `main`, sin commits, antes de la aprobación formal (1.2). Si el propietario rechaza alguna decisión, basta descartar la rama.

## Evidencia local · 20 de diciembre de 2026

Docker 29.10.1, Compose 5.8.1, Node 24.22.1, npm 11.19.1, PostgreSQL 17.12 de `supabase/postgres:17.12.0.009`.

| Escenario | Comprobación y resultado |
|---|---|
| Base · Recreación | `npm run db:reset` deja la base sana en `127.0.0.1:54322` (`ss` muestra solo esa interfaz), con migración y semilla: `ATLAS-CL`, `ATLAS-ES` y 3 delegaciones leídas desde el equipo con `psql`. `db:stop` conserva el volumen. |
| Base · Migración defectuosa | En una copia, un índice sobre una tabla inexistente hace fallar `test:db` con código 1, el nombre del archivo y `relation "nonexistent" does not exist`. Cada archivo se aplica con `--single-transaction`. |
| Base · Puerto no válido | `ATLAS_DB_PORT=0.0.0.0:54322` se rechaza antes de invocar Compose con «ATLAS_DB_PORT debe ser un número de puerto». |
| Pertenencia | `tenancy.test.sql`: delegación de otra sociedad y `company_id` nulo rechazados, código único por sociedad, coherencia de revocación, una membresía por usuario y sociedad, y borrado de usuario o membresía con dependencias rechazado. |
| Lectura aislada | `tenancy.test.sql`, 53 aserciones: Ana, Bruno en ambas sociedades, sin contexto, contexto no válido, revocada, sin membresías, reclamaciones ausentes o no válidas, ajuste heredado, delegación inactiva, `anon`, escrituras, `TRUNCATE`, `FOR UPDATE` y catálogo de privilegios. |
| Conexión reutilizada | `context-reuse.test.sql`, 5 aserciones: tras `COMMIT` no se heredan usuario ni sociedad. Un ajuste de sesión sí persiste y queda documentado como límite. |
| Verificación · Fallo detectable | En copias: política de `companies` con `using (true)`, `INSERT` concedido a `authenticated` y RLS desactivado en `branches` hacen fallar `test:db` con salida 1 y la aserción afectada. Sin contenedores, redes ni volúmenes `atlas-erp-db-test-*` tras cada ejecución. |
| Regresiones de la revisión | En copias: un archivo con `plan(3)` y una aserción, y `tenancy.test.sql` sin una aserción, hacen fallar `test:db` con «no cumple su plan». La prueba unitaria del analizador cubre plan mayor, menor, `1..0`, sin plan, plan al final como el de `no_plan()`, `# SKIP`, `# TODO`, `not ok` y numeración repetida. Cada archivo debe llamar a `finish(true)`. Con la política permisiva, `finish(true)` informa «15 tests failed of 53». |
| Regresiones de la verificación | En copias: archivos con `no_plan()`, con `skip()` y sin `finish(true)` con una línea `ok` impresa por una consulta hacen fallar `test:db` con salida 1 y sin restos. |
| Secuencia completa | Repetida tras cada corrección. Comprobación de origen, regla del manifiesto, auditoría (0 vulnerabilidades), `npm ci`, `npm ls --all`, OpenSpec estricto, lint, typecheck, build, `npm test`, `npm run test:db` y bloqueo intacto: todos con salida 0. |

## Evidencia remota, integración y archivo · 21 de diciembre de 2026

El propietario autorizó publicar la rama, abrir la PR, actualizarla con `main` e integrarla, y el 21 de diciembre de 2026 aprobó el archivo del cambio, con lo que quedan aprobadas las decisiones de la propuesta (1.2).

| Escenario | Ejecución y resultado |
|---|---|
| PR abierta | [PR #5](https://github.com/eduardoandr3s/atlas-erp-by-es/pull/5), run [50750642639](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50750642639) sobre la cabecera `9b2ec93`, aún sin el cambio del contenedor. Los 22 pasos (18 del flujo y 4 del sistema) terminaron con éxito en 1 min 15 s, incluido «Verificar la base de datos». |
| PR actualizada | Tras integrar la PR #4 se fusionó `main` en la rama (`93c1afe`) resolviendo conflictos documentales, del manifiesto y del flujo. La secuencia local completa, con `test:container` y `test:db`, terminó con 0. La run [50754767288](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50754767288) superó los 23 pasos (19 del flujo y 4 del sistema) en 1 min 36 s. |
| Push a main | Tras integrar por squash, la run [50755053218](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50755053218) probó `fd0af0d`. Los 23 pasos terminaron con éxito en 1 min 39 s. |

El aislamiento entre sociedades se verificó con las pruebas pgTAP en local y en cada ejecución remota.
