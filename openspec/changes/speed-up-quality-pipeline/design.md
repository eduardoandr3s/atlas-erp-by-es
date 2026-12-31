# Design

## Context

`quality.yml` tiene un único trabajo con 21 pasos declarados en serie. Sus garantías están en la [especificación](../../specs/quality-pipeline/spec.md) y sus riesgos en el [diseño original](../archive/2026-12-20-setup-quality-pipeline/design.md). `test:session` crea un proyecto de Docker, secretos y puertos propios, y solo necesita `node_modules` y la compilación.

## Goals / Non-Goals

**Goals**
- Reducir la espera por ejecución sin debilitar ninguna prueba ni control de origen.
- Mantener un registro que identifique el paso fallido.
- Evitar que el límite de un registro de imágenes haga fallar revisiones correctas.

**Non-Goals**
- Cambiar las pruebas existentes, sus esperas o las condiciones de ejecución del flujo.

## Decisions

### 1. Dos trabajos independientes

| Trabajo | Pasos |
|---|---|
| `quality` | Preparación, OpenSpec, lint, tipos, compilación, humo, unitarias, contenedor, base de datos y comprobación final del bloqueo |
| `session` | Preparación, compilación, sesión y comprobación final del bloqueo |

La preparación es la actual, completa y en el mismo orden: revisión, versiones, **origen del bloqueo y del manifiesto**, Node y npm, **auditoría**, instalación, árbol y bloqueo intacto. Repetirla cuesta unos 25 s y permite que cada trabajo sea seguro sin confiar en otro.

**Alternativas**
- **Trabajo previo con `needs`.** Evita iniciar la sesión si falla el lint, pero encadena su duración y ahorra menos. Los trabajos no comparten disco, así que habría que instalar de nuevo o pasar `node_modules` como artefacto, que la especificación no permite publicar.
- **Tres trabajos, con la base o el contenedor aparte.** No reduce el total, porque la sesión es el más largo.
- **Pasos simultáneos en un solo trabajo (`parallel`).** Evita repetir la preparación y vigilar dos trabajos, pero la sesión competiría por CPU con la construcción de la imagen y la base, y sus aserciones de tiempo podrían fallar sin defecto real. No se ha medido.
- **Matriz con pasos condicionales.** Evita repetir texto, pero un error en una condición omitiría un control obligatorio con resultado verde.

**Consecuencia:** un fallo de lint ya no evita ejecutar la sesión. A cambio, una sola ejecución muestra ambos resultados.

### 2. Preparación compartida sin duplicar el texto

Los pasos comunes se definen una vez y se reutilizan en el segundo trabajo con anclas y alias de YAML. Así ambos trabajos muestran cada paso por separado, y un cambio en un control de seguridad no puede aplicarse solo a uno. GitHub los [admite oficialmente](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations). Se usa un ancla por paso, porque el alias de una lista entera no se aplana, y sin claves de fusión. La propia PR confirmará que el flujo se acepta.

**Alternativa de reserva:** repetir los pasos de forma literal, con una comprobación que falle si difieren. Una acción compuesta local queda descartada, porque agrupa sus pasos y dificulta localizar el fallo.

### 3. Resultado global y concurrencia

El resultado global es el de la ejecución del flujo, que falla si falla cualquiera de los trabajos. No hace falta un trabajo resumen: `main` no tiene reglas de protección que exijan un nombre concreto. Si se activan, deberán exigir **los dos** trabajos.

GitHub da por correcto un trabajo omitido por una condición, y `continue-on-error` permite un resultado verde con un fallo. Por eso ningún trabajo ni paso obligatorio usa `if`, `continue-on-error` ni `needs` (SR-CI-01).

La cancelación de ejecuciones obsoletas se define para todo el flujo, así que sigue afectando a ambos. Cada trabajo registra el SHA probado, y los dos deben coincidir.

### 4. Seguridad

Se mantienen `contents: read`, las acciones fijadas por SHA, `persist-credentials: false` y la ausencia de secretos y artefactos. Los dos trabajos usan el mismo ejecutor fijado, el mismo límite de tiempo y las mismas variables que desactivan telemetría y avisos, que pasan al nivel del flujo. El límite se declara en cada trabajo, porque no se hereda y el predeterminado es de 6 horas.

Cada trabajo usa una máquina y un daemon de Docker propios, de modo que la sesión deja de compartirlos con la base y el contenedor.

### 5. Origen de las imágenes (ampliación)

| Imagen | Origen actual | Origen propuesto | Digest |
|---|---|---|---|
| PostgreSQL 17.12.0.009 (735 MB comprimida) | `public.ecr.aws/supabase/postgres` | `ghcr.io/supabase/postgres` | El mismo, `sha256:28415…` |
| GoTrue v2.199.0 (31 MB comprimida) | `public.ecr.aws/supabase/gotrue` | `ghcr.io/supabase/gotrue` | El mismo, `sha256:85c83…` |
| nginx 1.30.9-alpine | `public.ecr.aws/nginx/nginx` | `docker.io/library/nginx` | Distinto, `sha256:83cc1…`, con el mismo contenido en amd64 |

Comprobado el 31 de diciembre de 2026 consultando los registros sin credenciales. El digest identifica el contenido, así que en PostgreSQL y GoTrue solo cambia el servidor que lo entrega. En nginx cambia el digest porque el manifiesto usa otro formato, pero en `linux/amd64` coinciden la configuración (`sha256:4e134…`) y todas las capas. Todas siguen fijadas por digest.

Con esto, el flujo depende de GitHub, del que ya depende para ejecutarse, y de Docker Hub, que ya usa para Node. Docker Hub limita las descargas sin cuenta a [100 cada 6 horas por IP](https://docs.docker.com/docker-hub/usage/). GitHub no documenta un límite para las descargas públicas de `ghcr.io` que se haya podido confirmar, pero hay mensajes publicados por usuarios que indican que existe (`allowed: 44000/minute`). No se ha provocado ni medido.

**Alternativas**
- **Caché de GitHub Actions.** Evita casi todas las descargas, pero:
  - El ejecutor usa Docker 28.0.4 y en local hay 29.10.1. El almacén de imágenes de containerd solo es [el predeterminado desde la versión 29](https://docs.docker.com/engine/storage/containerd/). Con el almacén anterior, se espera que `docker save` y `docker load` no conserven el digest del registro por el que Compose busca la imagen, así que volvería a descargarla. No se ha probado en el ejecutor. Resolverlo exigiría cambiar el almacén del daemon o relajar la referencia por digest.
  - GitHub [no firma ni verifica el contenido](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching) y lo elimina tras 7 días sin uso. Cada caducidad volvería a depender del registro limitado.
  - Añade una acción de terceros que fijar y mantener.
- **Solo reintentos.** Ayudan con el límite por segundo, pero no con el mensual.
- **Iniciar sesión en un registro.** Amplía los límites, pero exige un secreto en el flujo, que la especificación prohíbe.

Si `ghcr.io` también limitara las descargas, la caché sería la siguiente opción.

### 6. Reintentos de la descarga (ampliación)

`reset()` prepara las imágenes antes de retirar la base anterior y de arrancar nada. Así, un fallo de registro se distingue de un fallo de arranque y no deja el equipo sin base:

1. Lee el modelo con `compose --profile "*" config --no-interpolate --format json`, que incluye todos los perfiles, también el del trabajo de usuarios. Sin interpolar, una referencia con variables se rechaza, así que lo validado es lo que arranca, y la salida no contiene secretos. `config --images` no sirve: omite los volúmenes de tipo imagen, que Compose descarga incluso con `--pull never` (SR-CI-10). Se rechazan esos volúmenes, las compilaciones, los modelos, los contenedores previos (`pre_start`, SR-CI-12) y los proveedores externos.
2. Valida cada una: digest `sha256` completo y repositorio exacto entre `ghcr.io/supabase/postgres`, `ghcr.io/supabase/gotrue`, `docker.io/library/nginx` y `docker.io/library/node` (con los nombres cortos normalizados). Al estar en `reset()`, protege también al trabajo `session` (SR-CI-09).
3. Comprueba con `docker image inspect` cuáles faltan y descarga solo esas. Si no falta ninguna, no contacta con ningún registro.
4. Arranca los servicios y el trabajo de usuarios con `--pull never`.

No se usa `compose pull --policy missing`: en Compose 2.38.2, el del ejecutor, no reconoce como presentes las imágenes con etiqueta y digest, y volvería a consultar los registros en cada recreación (SR-CI-06).

- Como máximo 4 intentos por imagen, con esperas de 5, 15 y 45 s. Cada intento se corta a los 5 minutos y el conjunto a los 7, que es el límite actual del arranque de la base. Quedan 3 minutos para el resto dentro del plazo de 10 de cada prueba de base de datos, que en CI tardan menos de 1 (SR-CI-08).
- Solo se reintentan errores transitorios reconocidos: `toomanyrequests`, 429 y 5xx del registro, fallos de DNS, conexiones rechazadas o cortadas y tiempos agotados, incluido el corte de un intento. Un digest inexistente, un acceso denegado o un error desconocido fallan al primer intento.
- Los errores definitivos tienen prioridad. Antes de clasificar se eliminan los digests del mensaje, y los códigos se buscan solo en su contexto HTTP: el digest de GoTrue contiene `513` y `585` y parecería un error 5xx (SR-CI-07).
- Los textos dependen del registro y de la versión de Docker: Docker 29 omite el código `toomanyrequests` y, con el límite de `ghcr.io`, solo muestra `retry-after: …` (QA-CI-01). Un cambio de Docker en el ejecutor puede exigir ampliar la lista.
- La causa se registra en una línea acotada, sin digests, firmas de URL ni sintaxis de órdenes de GitHub Actions (SR-CI-11).
- Cada reintento queda en el registro con su causa. Al agotarlos, el paso falla e indica que el problema es la descarga.
- Las migraciones, las pruebas y el arranque nunca se reintentan: ocultarían fallos intermitentes reales.

La lógica está en el script y no en el flujo, para que `db:reset`, `test:db` y `test:session` se comporten igual en local y en CI. La construcción de la imagen de la aplicación descarga Node por su cuenta y queda fuera.

## Risks / Trade-offs

- [Ahorro menor que el estimado, por la descarga de imágenes en `session`] → Criterio de integración con medición. Si no se cumple, se revisa el cambio con el propietario.
- [Más descargas de imágenes] → Los dos trabajos descargan PostgreSQL a la vez. Lo mitigan las decisiones 5 y 6. Si aun así falla la descarga, la ejecución falla, nunca se aprueba.
- [El nuevo registro es más lento o también limita] → Se compara la duración de la descarga en la medición. La caché queda como siguiente opción.
- [Dos causas de mejora en una medición] → Primero se mide el flujo de un trabajo con las descargas cambiadas y después el dividido.
- [Una conexión lenta no descarga PostgreSQL en 5 minutos] → Necesita unos 20 Mbit/s. Por debajo, hay que descargar antes la imagen con `docker pull`; se documenta en README.
- [`reset()` valida una lista cerrada de repositorios] → Añadir una imagen de otro origen exige cambiar esa lista de forma explícita.
- [Dar por buena una PR mirando solo `quality`] → README explica que deben estar en verde los dos. La integración comprueba la ejecución completa.
- [Un ejecutor tarda en asignarse] → Con dos trabajos cuenta el más lento. No afecta al resultado.

## Migration Plan

La propia PR ejecuta el flujo nuevo. Para revertir la división basta con restaurar `quality.yml` y su especificación. El origen de las imágenes se revierte por separado en `compose.yaml`.

## Revisión de seguridad del diseño

**Ampliación (decisiones 5 y 6),** 31 de diciembre de 2026: **PASS**, con 4 Low. El revisor confirmó los digests, comparó el comportamiento de Compose 2.38.2 y 5.8.1 y provocó errores reales de registro. No comprobó una descarga completa desde `ghcr.io` ni el ejecutor real. Las resoluciones se incorporaron después de su informe y se verificarán en la revisión de la implementación.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-CI-06 `compose pull --policy missing` no omite las imágenes presentes en Compose 2.38.2 | Low | Mecanismo fijado en la decisión 6 y prueba en la tarea 2.4 |
| SR-CI-07 Un digest podría confundirse con un código HTTP al clasificar el error | Low | Reglas de clasificación en la decisión 6 y casos en la tarea 2.4 |
| SR-CI-08 El límite de 10 minutos no cabía en `test:db` y no había límite por intento | Low | 5 minutos por intento y 7 en total |
| SR-CI-09 El control de origen no se ejecutaba en `session` | Low | Validación dentro de `reset()`, compartida con la prueba |

**Propuesta inicial (decisiones 1 a 4),** 30 de diciembre de 2026: **PASS**, con 5 Low. El revisor ejecutó `test:session` de `main` en una copia limpia, solo con la preparación y la compilación: 26 de 26 correctas.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-CI-01 La especificación no prohibía omitir o tolerar un trabajo | Low | Añadido al requisito, a la decisión 3 y a la tarea 2.2 |
| SR-CI-02 Criterio de integración con contenidos distintos | Low | Comparación con la PR #10 integrada y sin esperas de asignación |
| SR-CI-03 Faltaba valorar pasos simultáneos en un trabajo | Low | Alternativa documentada |
| SR-CI-04 Límite de tiempo y variables no heredados | Low | Fijados en la decisión 4 |
| SR-CI-05 Recuento de pasos y orden de tareas | Low | Corregidos |

## Revisión de la implementación

31 de diciembre de 2026. Seguridad: **PASS** con 2 Low. QA: **FAIL acotado** con 1 Medium y 5 Low. Todos corregidos con pruebas de regresión. En la segunda ronda, QA y seguridad dieron **PASS**; seguridad añadió SR-CI-12, también corregido.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| QA-CI-01 Docker 29 muestra el límite de `ghcr.io` con un texto que no se reintentaba | Medium | Reconocido `retry-after`, con los mensajes de Docker 28 y 29 en la prueba |
| QA-CI-02 Un 5xx no estándar al pedir el token se daba por definitivo | Low | La limpieza de la URL conserva los dos puntos que preceden al código |
| QA-CI-03 El corte real por tiempo no tenía prueba | Low | Prueba de `tryDocker` con un `docker` falso que termina, falla o se cuelga |
| QA-CI-04 Pruebas que no protegían lo que indicaban | Low | Aserciones sobre el plazo entero, la prioridad de los errores definitivos, los límites y el recorte |
| QA-CI-05 Nada protegía la definición del flujo | Low | `tests/unit/workflow.test.ts` |
| QA-CI-06 Cortes HTTP/2 y otras esperas sin reconocer | Low | Añadidos a los transitorios. No reproducidos con un registro real |
| SR-CI-10 Un volumen de tipo imagen eludía la lista de repositorios | Low | Validación del modelo completo de Compose sin interpolar |
| SR-CI-11 La causa registrada admitía `##[orden]` de GitHub Actions | Low | Neutralizado en la causa |
| SR-CI-12 La imagen de un `pre_start` de Compose 5 no se validaba | Low | Clave rechazada. Compose 2.38.2 no la admite |
