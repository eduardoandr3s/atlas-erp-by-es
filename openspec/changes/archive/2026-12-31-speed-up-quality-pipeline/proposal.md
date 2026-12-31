# Proposal

## Why

Cada ejecución del flujo `quality` tarda unos 5 minutos y cada cambio la espera unas cuatro veces: la PR, `main` y las dos del archivo. Todos los controles van en un único trabajo, uno detrás de otro. En las tres últimas ejecuciones correctas (308, 313 y 336 s) el reparto fue:

| Paso | Duración |
|---|---|
| Verificar la sesión | 184 a 190 s |
| Verificar la base de datos | 54 a 67 s |
| Verificar el contenedor | 31 a 42 s |
| Cada uno de los demás | menos de 10 s |

La sesión ocupa más de la mitad del tiempo y no necesita ningún resultado de la base ni del contenedor: crea su propia base desechable. Solo requiere la aplicación compilada.

Además, el flujo falla por causas ajenas al código. El 30 y el 31 de diciembre de 2026, dos de tres ejecuciones consecutivas con el mismo contenido fallaron al descargar imágenes de `public.ecr.aws`: una con `toomanyrequests: Rate exceeded` y otra con `toomanyrequests: Data limit exceeded`. Ese registro limita las descargas sin cuenta a [1 por segundo y 500 GB al mes](https://docs.aws.amazon.com/AmazonECR/latest/public/public-service-quotas.html), y probablemente los ejecutores de GitHub comparten ese cupo. Dividir el flujo aumentaría las descargas y, con ellas, el riesgo.

## What Changes

- El flujo se divide en dos trabajos simultáneos: `quality`, con todos los controles actuales salvo la sesión, y `session`, con la prueba de sesión.
- Cada trabajo comprueba por sí mismo el origen del bloqueo y la auditoría antes de instalar. Ningún trabajo ejecuta dependencias sin verificar.
- El resultado global solo es correcto si lo son los dos.
- No se elimina, acorta ni omite ninguna prueba.
- **Ampliación:** las imágenes dejan de descargarse de `public.ecr.aws`. PostgreSQL y Auth pasan a `ghcr.io/supabase`, con el mismo digest y, por tanto, el mismo contenido. nginx pasa a la imagen oficial de Docker Hub, con otro digest de índice pero el mismo contenido en `linux/amd64`.
- **Ampliación:** la descarga pasa a ser un paso explícito de la recreación de la base, con reintentos acotados. Solo se reintenta la descarga, nunca una prueba.

**Ahorro esperado:** entre 60 y 100 s, hasta unos 4 minutos por ejecución. Es una estimación: el trabajo `session` tendrá que descargar la imagen de PostgreSQL, que hoy reutiliza del paso anterior. Se medirá antes de integrar.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `quality-pipeline`: requisito nuevo sobre los trabajos simultáneos. La verificación de la sesión deja de depender de la de la base de datos. Requisito nuevo sobre la descarga de imágenes.

## Impact

- **Flujo:** `.github/workflows/quality.yml`.
- **Entorno local:** `supabase/compose.yaml` (origen de tres imágenes) y `scripts/local-database.mjs` (descarga con reintentos). También cambia `npm run db:reset`: la primera vez descargará nginx y podría descargar de nuevo las otras dos.
- **Pruebas:** nuevas pruebas unitarias de la descarga, los reintentos y el origen de las imágenes. De las existentes solo cambia la aserción estática que fija la orden del trabajo de usuarios, que ahora exige también `--pull never`.
- **Documentación:** README y ARCHITECTURE.
- **Aplicación, esquema de la base y dependencias de npm:** sin cambios.
- **Coste:** se repite la preparación, de unos 25 s. El repositorio es público y los ejecutores estándar de GitHub no se facturan.
- **Dependencia:** `add-access-administration` (PR #10) modifica el mismo requisito de la sesión. Debe integrarse antes de implementar este cambio y archivarse antes que él. El texto propuesto ya parte de su versión.

## Fuera de alcance

- Solapar o reducir las esperas de la prueba de sesión. Es el siguiente paso con más recorrido, porque ese trabajo seguirá marcando la duración total.
- Caché de imágenes Docker en GitHub Actions. Valorada y no recomendada por ahora (decisión 5 de design.md).
- La imagen de Node, que ya procede de Docker Hub y no ha fallado.
- Acortar el limitador en las pruebas: dejarían de verificar la configuración real.
- Omitir pasos en cambios documentales: contradice un escenario vigente.
- Los retrasos de GitHub al asignar ejecutores.

## Decisiones

**Acordado con el propietario (30 de diciembre de 2026):** preparar esta propuesta antes de implementar `add-company-mismatch-guard`.

**Aprobado por el propietario (30 de diciembre de 2026), tras la revisión de diseño:**

1. Dos trabajos independientes que repiten la preparación, en lugar de uno previo del que dependan los demás.
2. Integrar solo si la mediana de tres ejecuciones baja al menos 60 s respecto a la de tres ejecuciones del flujo actual **con la PR #10 integrada**, que amplía las pruebas. Se mide desde el inicio del primer trabajo hasta el final del último, sin la espera de asignación. Si no hay tres ejecuciones, se usan las disponibles y se indica.
3. Implementación de la propuesta completa.

**Aprobado por el propietario (ampliación, 31 de diciembre de 2026), tras la revisión de diseño:** el propietario pidió preparar la ampliación con caché de imágenes y reintentos. Al comprobar su viabilidad apareció una opción más sencilla, que sustituye a la caché:

4. Cambiar el origen de las imágenes a `ghcr.io` y Docker Hub, en lugar de guardarlas en la caché de GitHub Actions.
5. Añadir reintentos acotados solo a la descarga.
6. Aplicar el criterio de los 60 s únicamente a la división en trabajos. Para no mezclar efectos, la referencia pasa a ser el flujo de un solo trabajo **con las descargas ya cambiadas**, en lugar del flujo actual. Si no se cumple, se retiran la división y sus requisitos y se conserva la mejora de las descargas, porque resuelve otro problema.
