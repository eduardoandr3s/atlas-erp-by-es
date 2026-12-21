# Tasks

## 1. Diseño y aprobación

- [x] 1.1 Revisión de diseño de security_reviewer (autorización, base de datos y RLS). Registrar hallazgos y resolución en design.md.
- [x] 1.2 Aprobación del propietario de las decisiones señaladas en la propuesta.

## 2. Modelo y evaluación

- [x] 2.1 Migración con `permissions`, `roles`, `role_permissions` y `membership_roles`, restricciones, claves compuestas e índices. Verificar los escenarios de integridad.
- [x] 2.2 Funciones `private.has_permission`, `private.own_assignment_ids` y `private.own_role_ids`, triggers de alta, guardia y revocación, RLS, políticas y privilegios. Verificar los escenarios de evaluación, lectura propia, escritura y anónimo.
- [x] 2.3 Ampliar la semilla con el rol `ADMIN` de cada sociedad.

## 3. Verificación automatizada

- [x] 3.1 `supabase/tests/authorization.test.sql` con los casos del diseño. Ejecutar `npm run test:db`.
- [x] 3.2 Comprobar en copia desechable que una evaluación permisiva o una política de lectura amplia hacen fallar la prueba.

## 4. Documentación y revisión

- [x] 4.1 Actualizar DATABASE, SECURITY, ADR 0004 y la hoja de ruta. Verificar enlaces.
- [x] 4.2 Ejecutar la secuencia completa de controles y registrar resultados por escenario.
- [x] 4.3 Solicitar en paralelo revisión de qa_engineer y security_reviewer, consolidar, corregir, añadir regresiones y solicitar nueva revisión.
- [x] 4.4 Con autorización, publicar la rama, abrir la PR y registrar la ejecución remota.
- [x] 4.5 Con autorización, integrar, verificar en main y solicitar aprobación para archivar.

## Nota sobre el orden

Tras integrar las PR #4 y #5, el propietario pidió continuar con la hoja de ruta. Este cambio se prepara en un worktree desde `main`, sin commits, antes de la aprobación formal (1.2). Si el propietario rechaza alguna decisión, basta descartar la rama.

## Evidencia local · 21 de diciembre de 2026

Docker 29.10.1, Compose 5.8.1, Node 24.22.1, npm 11.19.1, PostgreSQL 17.12 de `supabase/postgres:17.12.0.009`.

| Escenario | Comprobación y resultado |
|---|---|
| Revisión de diseño | FAIL con 3 Medium y 4 Low. Resueltos en el diseño y la migración antes de las pruebas. Ver [diseño](design.md#revisión-previa-de-seguridad) |
| Migración | Se aplica sobre la de pertenencia y las 53 y 5 aserciones existentes siguen pasando, incluidas las comprobaciones genéricas de catálogo sobre las tablas y funciones nuevas |
| Autorización | `authorization.test.sql`, 122 aserciones tras las revisiones: evaluación en contexto, lectura propia, cambios de configuración, revocación duradera y sus vías alternativas, asignaciones como evidencia, altas sin efecto latente, integridad, `anon`, autoescalada y catálogo de funciones, claves, comprobaciones y triggers. `npm run test:db` termina con 0 |
| Verificación · Fallo detectable | En copias desechables, cada una de estas 29 mutaciones de la migración hace fallar `test:db` con la aserción afectada y sin dejar contenedores ni volúmenes `atlas-erp-db-test-*`. En `has_permission`: M01 quitar la comprobación de delegación autorizada; M02 aceptar permisos de sociedad desde asignaciones con delegación; M03 sustituir `p_branch_id is null` por `true`; M04 y M05 quitar el rol activo en cada ámbito; M07 quitar `revoked_at is null` en el ámbito delegación; M08 devolver NULL en lugar de `false`. M06 quitar el rol activo en `own_assignment_ids`. M09 política de asignaciones `using (true)`. M10 quitar el trigger de retirada de delegación; M11 que la retirada revoque las asignaciones de cualquier membresía; M12 quitar el trigger de revocación de membresía. M13 quitar la guardia de asignaciones; M14, M21 y M22 que la guardia no compare membresía, delegación o rol; M15 que no fije la fecha de revocación. M16 quitar el trigger de alta posterior; M17 que no exija la delegación autorizada; M26 ejecutar como `BEFORE` el trigger con privilegios; M27 no fijar `created_at`; M28 admitir `revoked_at` en el alta. M18 y M19 quitar las guardias de `membership_branches` y `memberships`. M20, M23 y M29 quitar el bloqueo de `TRUNCATE` en `membership_roles`, `memberships` y `membership_branches`. M24 que la guardia de `memberships` no compare la sociedad. M25 quitar la comprobación de fechas. Al ampliar la lista sobrevivieron M14 y M28, porque sus pruebas fallaban por otra causa, y se corrigieron las pruebas |
| Revisión de la implementación | Primera ronda: QA y seguridad FAIL (3 Medium de QA por pruebas que no podían fallar y 1 Medium de seguridad por revocación eludible con `UPDATE`). Segunda ronda: PASS de ambos, con 3 Low de QA y 1 Low de seguridad cerrados en la misma rama. Ver [diseño](design.md#revisión-de-la-implementación) |

## Evidencia remota, integración y archivo · 21 de diciembre de 2026

El propietario autorizó publicar la rama, abrir la PR e integrarla, y aprobó el archivo del cambio, con lo que quedan aprobadas las decisiones de la propuesta (1.2), incluida la granularidad de asignación del ADR 0004.

| Escenario | Ejecución y resultado |
|---|---|
| PR abierta | [PR #6](https://github.com/eduardoandr3s/atlas-erp-by-es/pull/6), run [50762117848](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50762117848) sobre `c9d1db5`. Los 23 pasos (19 del flujo y 4 del sistema) terminaron con éxito en 1 min 23 s, incluida «Verificar la base de datos» con las 122 aserciones de autorización. |
| Push a main | Tras integrar por squash, la run [50762935738](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/50762935738) probó `2c9d63d`. Los 23 pasos terminaron con éxito en 1 min 24 s. |
