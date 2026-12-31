# Tasks

## 1. Diseño y aprobación

- [x] 1.1 Revisión de diseño de security_reviewer, porque el flujo aplica los controles de origen y auditoría. Registrar los hallazgos y su resolución en design.md. PASS con 5 Low, incorporados.
- [x] 1.2 Aprobación del propietario de las decisiones de proposal.md y de la propuesta completa, el 30 de diciembre de 2026.
- [x] 1.3 Confirmar que la PR #10 está integrada y partir de esa revisión.
- [x] 1.4 Revisión de diseño de security_reviewer de la ampliación (decisiones 5 y 6). Registrar los hallazgos y su resolución en design.md. PASS con 4 Low, incorporados.
- [x] 1.5 Aprobación del propietario de la ampliación (decisiones 4 a 6 de proposal.md), el 31 de diciembre de 2026.

## 2. Implementación

- [x] 2.1 Antes de cambiar el flujo, registrar la duración de las ejecuciones con la PR #10 integrada.
- [x] 2.2 Después de 2.3 a 2.5 y en un commit aparte, dividir `quality.yml` en los trabajos `quality` y `session`. Verificar que entre los dos conservan los 21 pasos declarados, comparados por nombre y contenido, que ninguno usa `if`, `continue-on-error` ni `needs`, y que ambos declaran ejecutor y límite de tiempo.
- [x] 2.3 Cambiar el origen de las tres imágenes en `supabase/compose.yaml`, fijadas por digest. Verificar que los digests de PostgreSQL y GoTrue no cambian y que no quedan referencias vigentes a `public.ecr.aws` fuera del archivo histórico. Corregir el comentario de `compose.yaml` que indica que PostgreSQL solo existe para `linux/amd64`.
- [x] 2.4 Añadir a `reset()` la descarga previa con reintentos y arrancar los servicios y el trabajo de usuarios con `--pull never`. Pruebas unitarias con ejecutor y esperas simulados: todas las imágenes presentes sin contactar con el registro, solo la ausente descargada, éxito tras un error transitorio, intentos agotados, intento colgado, límite total con mensaje propio, error desconocido sin reintento y «not found» con el digest de GoTrue sin reintento. Usar mensajes reales, incluidos los dos `toomanyrequests` del CI.
- [x] 2.5 Validar en `reset()`, antes de descargar, el digest y el repositorio de la lista resuelta por Compose. Prueba unitaria sobre `compose.yaml` y casos rechazados: sin digest, otro registro, otro repositorio de `ghcr.io` y prefijo engañoso (`ghcr.io.ejemplo/…`).

## 3. Verificación

- [x] 3.1 Ejecutar en local la secuencia completa de controles y `test:session` desde una copia limpia con solo la preparación y la compilación.
- [x] 3.2 En copias desechables, comprobar que un bloqueo con origen ajeno detiene ambos trabajos antes de npm.
- [x] 3.3 Comprobar en local que `db:reset` funciona sin las imágenes nuevas descargadas y que un registro inaccesible produce un error de descarga identificable. No borrar imágenes ni bases del propietario sin autorización.

## 4. Documentación y revisión

- [x] 4.1 Actualizar README (registros necesarios, arquitecturas de PostgreSQL y conexiones lentas) y ARCHITECTURE. Verificar enlaces.
- [x] 4.2 Solicitar en paralelo la revisión de qa_engineer y security_reviewer, consolidar, corregir y solicitar una nueva revisión.
- [ ] 4.3 Con autorización, publicar la rama, abrir la PR y registrar la ejecución remota.
- [ ] 4.4 En la misma PR, medir tres ejecuciones con las descargas cambiadas y un solo trabajo, y otras tres con el flujo dividido. Registrar las medianas y la duración de cada paso, y compararlas con el criterio de integración. Si no se cumple, retirar la división y, de `spec.md`, los requisitos de trabajos simultáneos y de la sesión. Registrar también la duración de las descargas y si hubo reintentos.
- [ ] 4.5 Con autorización, provocar en una PR temporal un fallo solo en `session` y comprobar que el resultado global es fallido.
- [ ] 4.6 Con autorización, integrar, verificar en main y solicitar aprobación para archivar, después de `add-access-administration`.

## Evidencias

Ejecución local del 31 de diciembre de 2026, con Node 24.22.1, npm 11.19.1, Docker 29.10.1 y Compose 5.8.1.

**Referencia del flujo de un trabajo con `public.ecr.aws` (2.1).** Desde el inicio hasta el final del trabajo, sin la espera de asignación:

| Ejecución | Revisión | Total | Contenedor | Base de datos | Sesión |
|---|---|---|---|---|---|
| 52845875859 (segundo intento) | `744eb11` | 345 s | 37 s | 62 s | 205 s |
| 52956394816 (segundo intento) | `fc14ace` | 316 s | 30 s | 55 s | 196 s |
| 52960375050 | `da271f0` | 318 s | 37 s | 55 s | 194 s |
| 52962996592 | `f09ed75` | 338 s | 34 s | 61 s | 203 s |

Mediana: 328 s. El criterio de integración no usa esta referencia, sino la del flujo de un trabajo con las descargas ya cambiadas (4.4).

| Control | Resultado |
|---|---|
| Flujo (2.2) | 21 pasos originales: 20 en `quality` y 14 en `session`, con el mismo contenido y orden. Sin `if`, `needs` ni `continue-on-error` |
| `validate:specs`, `lint`, `typecheck`, `build`, `test`, `test:container` | Correctos |
| `test:unit` | 65 pruebas correctas, 20 de ellas nuevas |
| `test:db` | 3 correctas, también con Compose 2.38.2, la versión del ejecutor |
| Trabajos completos desde copias limpias y a la vez (3.1) | `quality` y `session` correctos, con 37 pruebas de sesión |
| Origen ajeno en el bloqueo (3.2) | Los dos trabajos se detienen en el control de origen, sin `node_modules` |
| `db:reset` (3.3) | Correcto con las referencias nuevas. Con un digest inexistente falla sin reintentos y conserva los contenedores y los datos de la base anterior |
| Errores reales de registro (3.3) | Digest inexistente: un intento. Dominio inexistente y dirección sin respuesta: cuatro intentos y error que nombra la descarga |
| Volumen de imagen, perfil oculto e imagen con variables (SR-CI-10) | Rechazados antes de retirar la base y sin descargar, con Compose 5.8.1 y 2.38.2 |
| Mutaciones | 43 aplicadas y 43 detectadas; el control sin mutar pasa |

La descarga de PostgreSQL en local reutilizó las capas ya presentes. La descarga completa desde `ghcr.io` se comprobará en la PR.
