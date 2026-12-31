# Tasks

## 1. Diseño y aprobación

- [x] 1.1 Revisión de diseño de security_reviewer (autorización, base de datos, RLS, API y auditoría). Registrar los hallazgos y su resolución en design.md y repetir la revisión hasta que no queden Critical, High ni Medium abiertos. Primera ronda FAIL (2 Medium, 10 Low, 2 Info) y segunda ronda PASS (4 Low y 2 Info), todo incorporado al diseño.
- [x] 1.2 Aprobación del propietario. Decisiones 1 a 5 aprobadas el 22 de diciembre de 2026. Decisión 6 (idempotencia por estado), rol sin permisos en la semilla y propuesta completa aprobados el 26 de diciembre de 2026.

## 2. Base de datos

- [x] 2.1 Migración `20261223000000_access_administration.sql` con las políticas de lectura administrativa y `private.list_member_emails()`. Verificar con pgTAP los escenarios «Lectura administrativa» y «Permiso retirado» de tenancy-foundation y contextual-authorization, Atlas CL sin filas ajenas y la ausencia de escritura directa.
- [x] 2.2 Tabla `access_events` con claves compuestas, triggers de instante, de inmutabilidad y de `TRUNCATE`, y política de lectura. Verificar los escenarios «Evidencia inalterable» y «Lectura de eventos».
- [x] 2.3 Preámbulo común (contexto, bloqueo `FOR NO KEY UPDATE`, `access.manage`, comprobación final) y las siete funciones con sus códigos de error. Verificar con pgTAP cada operación en positivo y en negativo, otra sociedad, sin contexto, `anon`, autoadministración, destinos no válidos, estado ya alcanzado y privilegios de `EXECUTE`.
- [x] 2.4 Reglas contra la autoescalada en asignación y autorización de delegación. Verificar con permisos y roles de prueba los escenarios «Rol con permisos que no tiene», «Ámbito más amplio que el propio» y «Ampliación por delegación».
- [x] 2.5 Eventos de auditoría desde las funciones con correlación. Verificar los escenarios «Evento confirmado», «Revocación en cascada», «Reintento idéntico» y «Fallo del evento» (trigger temporal).
- [x] 2.6 Semilla: añadir a Atlas ES un rol ficticio sin permisos y ampliar la comprobación de recuentos.

## 3. Servidor y aplicación

- [x] 3.1 Correlación en `setContextSql` y `withContext`, con prueba unitaria del orden de sentencias y de la correlación vacía.
- [x] 3.2 Módulo `src/server/access.ts`: lista cerrada de acciones, validación de entrada y traducción de errores. Pruebas unitarias de entradas no válidas, códigos conocidos y desconocidos y mensajes por categoría.
- [x] 3.3 Eventos `access.denied`, `access.rejected` y `access.error` y campos `action`, `target`, `role` y `branch` en el registro de seguridad, con prueba unitaria sin correos.
- [x] 3.4 Manejador `POST /access/actions`. Verificar origen ajeno, sesión ausente, sociedad no válida, entrada no válida, denegación registrada tras la reversión y redirección con un código fijo.
- [x] 3.5 Página `/access` con `notFound()` sin permiso, `no-store`, formularios por miembro, la propia membresía sin formularios, aviso de ampliación y eventos recientes. Enlace condicional en `/workspace`.
- [x] 3.6 Mantener `test:container` en verde: la nueva página falla cerrada sin configuración.

## 4. Verificación automatizada

- [x] 4.1 `tests/access-scenarios.mjs` invocado desde el arnés de `test:session`, con los escenarios de la pantalla, el permiso retirado con el formulario abierto, la correlación del evento y las denegaciones sin correos.
- [x] 4.2 Prueba de concurrencia con dos conexiones `atlas_app`: escenario «Administradores que se revocan entre sí».
- [x] 4.3 Mutaciones del diseño en copias desechables. Cada una debe hacer fallar alguna prueba. Registrar los resultados.

## 5. Documentación y revisión

- [x] 5.1 Actualizar README (demostración con Bruno), ARCHITECTURE, DATABASE, SECURITY (administración y auditoría), ADR 0004 y 0011 y la hoja de ruta. Verificar enlaces.
- [x] 5.2 Ejecutar la secuencia completa de controles (`validate:specs`, lint, typecheck, build, `test`, `test:unit`, `test:container`, `test:db`, `test:session`) y registrar los resultados por escenario.
- [x] 5.3 Solicitar en paralelo la revisión de qa_engineer y security_reviewer, consolidar, corregir, añadir regresiones y solicitar una nueva revisión.
- [x] 5.4 Con autorización, publicar la rama, abrir la PR y registrar la ejecución remota.
- [x] 5.5 Con autorización, integrar, verificar en main y solicitar aprobación para archivar.

## Evidencias

Ejecución local del 26 de diciembre de 2026, con Node 24.22.1 y npm 11.19.1.

| Control | Resultado |
|---|---|
| `validate:specs`, `lint`, `typecheck`, `build`, `test`, `test:container` | Correctos |
| `test:unit` | 45 pruebas correctas |
| `test:db` | Correcto. `access-administration.test.sql`: 217 aserciones. `access-isolation.test.sql`: 2. `shadowing.test.sql`: 5. Las pruebas anteriores siguen en verde. |
| `test:session` | 37 pruebas correctas, con 10 escenarios de administración de accesos |
| Mutaciones (4.3) | 61 aplicadas y 61 detectadas: 47 de la base con pgTAP y 14 de aplicación y concurrencia. El control sin mutar pasa. Tras las correcciones de la revisión se repitieron las 47 de la base y se añadieron 3 de aplicación; las otras 11 se ejecutaron antes de ellas. |

El 30 de diciembre de 2026 se repitió la secuencia completa sobre el mismo código, sin fallos y con los mismos recuentos de `test:unit` y `test:session`. No se repitieron las mutaciones. La auditoría de dependencias muestra un aviso moderado, por debajo del umbral del CI. Las correcciones posteriores son solo documentales.

Cambios de pruebas y de alcance menor durante la implementación:

- `authorization.test.sql`: el administrador de Atlas CL ve ahora todos los roles de su sociedad, y vaciar `membership_roles` exige `cascade` porque los eventos la referencian.
- `/workspace` filtra las delegaciones por la membresía propia. Sin ese filtro, la lectura administrativa mostraría como autorizadas todas las de la sociedad. La primera versión de su prueba no detectaba filas ajenas repetidas; una mutación lo reveló y ahora compara la lista exacta.
- El 404 de `/access` sin permiso muestra la misma página que una ruta inexistente, pero su HTML inicial no es idéntico (comportamiento de `notFound()` en Next.js). El escenario «Acceso sin permiso» se precisó.

## Evidencia remota, integración y archivo · 31 de diciembre de 2026

El propietario autorizó relanzar las dos ejecuciones fallidas, integrar la PR y preparar este archivo.

| Escenario | Ejecución y resultado |
|---|---|
| PR abierta, primer intento | [PR #10](https://github.com/eduardoandr3s/atlas-erp-by-es/pull/10), run [52845875859](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/52845875859) sobre `744eb11`. Falló en «Verificar la base de datos» al descargar las imágenes de Auth y de la pasarela: `toomanyrequests: Rate exceeded` de `public.ecr.aws`. «Verificar la sesión» no se ejecutó. |
| PR abierta, segundo intento | La misma ejecución, relanzada sin cambios, terminó con éxito en 5 min 45 s: 45 pruebas unitarias, 3 de base de datos y 37 de sesión, sin fallos ni omisiones. |
| Push a main, primer intento | Tras integrar por squash, la run [52956394816](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/52956394816) probó `fc14ace`. Falló en el mismo paso al descargar PostgreSQL: `toomanyrequests: Data limit exceeded`. |
| Push a main, segundo intento | La misma ejecución, relanzada sin cambios, terminó con éxito en 5 min 16 s, con los mismos recuentos y sin fallos ni omisiones. |

Los dos fallos proceden del registro de imágenes, no del cambio. La mejora de las descargas se trata en el cambio `speed-up-quality-pipeline`. Queda por revisar el aspecto de `/access` en un navegador: las pruebas verifican su comportamiento.
