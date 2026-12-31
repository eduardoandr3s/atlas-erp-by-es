# Arquitectura objetivo

Un único despliegue reúne módulos con límites de escritura explícitos. El dominio expresa reglas de negocio sin depender de React o Supabase. Los casos de uso coordinan operaciones y solicitan persistencia mediante adaptadores. La presentación recoge datos y comunica resultados. Crear abstracciones cuando exista una frontera real de negocio o de infraestructura, evitando replicar cada tabla en todas las capas.

## Recorrido del alta

1. **Presentación.** En Next.js App Router, un formulario React recoge el tercero y la delegación principal. React Hook Form y Zod ofrecen validación inmediata en español. Cambiar de sociedad descarta selecciones y respuestas pendientes.
2. **Entrada en servidor.** Una acción o ruta valida de nuevo con Zod los campos permitidos. Resuelve la sesión de Supabase Auth y comprueba la sociedad y delegación solicitadas contra la membresía vigente. La interfaz nunca asigna el actor ni autoriza la operación.
3. **Aplicación.** El caso de uso exige los permisos de cada acción. Pide al dominio de terceros localizar una identidad accesible o crearla, y al de clientes abrir el perfil y establecer la principal. Un conflicto con una identidad oculta recibe respuesta genérica.
4. **Dominio.** Terceros controla identidad, direcciones y contactos. Clientes controla estado, instalaciones y asignaciones. Si se aporta un identificador, terceros aplica la regla del país emisor. Los módulos futuros consumirán estas operaciones sin escribir directamente en tablas ajenas.
5. **Persistencia.** El adaptador PostgreSQL ejecuta una transacción con contexto autorizado, RLS y restricciones. La escritura de auditoría participa en la misma confirmación. Ante fallo se aplica el [contrato de consistencia](DATABASE.md#consistencia).
6. **Respuesta.** Devolver solo campos autorizados. Tras confirmar, refrescar la cartera del contexto vigente. Evitar caché compartida de información privada.

## Herramientas previstas

| Área | Elección y límite |
|---|---|
| Lenguaje | TypeScript estricto. Código e identificadores en inglés. Validación en ejecución para todas las entradas externas. |
| Interfaz | Tailwind CSS y shadcn/ui para componentes adaptables, teclado, foco y ambos temas. TanStack Table para consultas paginadas. Recharts para futuros informes ya filtrados en servidor. |
| Datos | Supabase Auth para identidad, PostgreSQL para datos relacionales y RLS para aislamiento. Supabase Storage para archivos futuros con políticas propias. |
| Entrega | Docker para reproducir el entorno local, Vitest para reglas, Playwright para recorridos, GitHub Actions para controles y Vercel como destino previsto sujeto a autorización. |
| Asistencia futura | OpenAI API detrás de los [límites de Atlas AI](SECURITY.md#atlas-ai). |

Al preparar el entorno, verificar versiones estables compatibles, documentar cada dependencia adicional y justificar su coste de mantenimiento. Las decisiones [0001](adr/0001-modular-monolith.md) y [0002](adr/0002-technology-stack.md) explican los compromisos.

## Primer arranque local

La primera entrega utiliza npm y el [manifiesto](../package.json) con versiones exactas del registro público de npm. El bloqueo fija también el árbol transitivo. Se contrastaron los requisitos de Node y las dependencias pares publicadas en el registro con la [instalación oficial](https://nextjs.org/docs/app/getting-started/installation).

- Next.js 16.5.2 requiere Node desde 20.9. El equipo usa Node 24.22.1 y npm 11.19.1. React y React DOM 19.3.1 comparten versión para renderizar la página.
- Tailwind CSS y su adaptador PostCSS 4.3.5 procesan los estilos con PostCSS 8.5.35. Los gráficos son SVG locales. La página es un componente de servidor sin estado interactivo.
- TypeScript 6.0.3 y los tipos de Node 24 y React 19 permiten comprobar el código en modo estricto. La configuración de ESLint de Next 16.5.2 requiere TypeScript anterior a 6.1.
- ESLint 9.39.5 cubre el rango común de la configuración de Next y eslint-plugin-react. npm advierte del fin de soporte de esta versión. Revisar la migración a ESLint 10 cuando el complemento lo admita, sin forzar dependencias pares.
- El ejecutor de pruebas integrado en Node verifica la respuesta del servidor compilado sin dependencias de navegador. La revisión de pantalla es independiente.

## Integración continua

El flujo [`quality`](../.github/workflows/quality.yml) repite en GitHub Actions la validación local con las versiones de `.nvmrc` y `packageManager`. Las decisiones y sus riesgos están en el [diseño del cambio](../openspec/changes/archive/2026-12-20-setup-quality-pipeline/design.md).

- Los trabajos `quality` y `session` son simultáneos e independientes, porque la prueba de sesión ocupa más de la mitad del tiempo. Comparten los pasos comunes mediante alias de YAML: así un cambio en un control de seguridad se aplica a los dos. Ninguno usa `if`, `needs` ni `continue-on-error`, porque GitHub da por correcto un trabajo omitido. Se descartó un trabajo previo del que dependieran los demás: encadena su duración y obliga a instalar de nuevo o a publicar artefactos. Ver el [diseño](../openspec/changes/archive/2026-12-31-speed-up-quality-pipeline/design.md) y las [mediciones](../openspec/changes/archive/2026-12-31-speed-up-quality-pipeline/tasks.md#evidencia-remota-integración-y-archivo--31-de-diciembre-de-2026).
- OpenSpec 1.13.1 es dependencia de desarrollo para validar las especificaciones sin CLI global. Requiere Node desde 20.19. Fija `cross-spawn` 7.0.6, afectado por avisos de inyección de comandos en Windows ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) y [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f)). Un override acotado a OpenSpec 1.13.1 fuerza la 7.1.2, la misma que ya usa ESLint. `npm ls cross-spawn` debe mostrarla como `overridden` y `npm audit` no debe informar avisos High ni Critical.
- Deuda pendiente: retirar el override y regenerar el bloqueo al actualizar a OpenSpec 2.3.0 o posterior, o a cualquier versión que declare `cross-spawn` desde 7.1.1.
- La [regla del manifiesto](../.github/scripts/check-manifest-sources.jq) limita las dependencias y los overrides a especificaciones del registro, incluidas referencias a dependencias en los overrides. La comprobación automática cubre los orígenes declarados en el manifiesto y el bloqueo. Los scripts, el flujo y la configuración requieren revisión manual.
- Antes de cualquier comando npm, el flujo exige que cada paquete del bloqueo proceda de `registry.npmjs.org` con la URL de su ruta y versión e integridad sha512, sin alias, enlaces ni `hasShrinkwrap`, y rechaza `npm-shrinkwrap.json`, `yarn.lock` y `.npmrc`. Después, `npm ci --prefer-online` comprueba que esa integridad sea la del tarball publicado. El control no inspecciona el contenido de las dependencias empaquetadas. Adoptar un registro privado, dependencias de git, alias, workspaces o un `.npmrc` exige ajustar [la regla](../.github/scripts/check-lockfile-sources.jq) en el mismo cambio.
- Modificar el bloqueo solo con npm 11.19.1. Versiones anteriores eliminan campos de plataforma y npm no reaplica un override sobre una entrada ya bloqueada. Seguir el [procedimiento de regeneración](../openspec/changes/archive/2026-12-20-setup-quality-pipeline/design.md#override-de-cross-spawn).
- `actions/checkout` 7.0.1 y `actions/setup-node` 7.2.0 se fijan por SHA completo. Al actualizarlas, contrastar el SHA con la etiqueta de su repositorio oficial y revisar sus entradas, en especial `persist-credentials` y `package-manager-cache`.

## Contenedor local

El [`Dockerfile`](../Dockerfile) y [`compose.yaml`](../compose.yaml) reproducen la compilación de producción sin depender de Node y npm del equipo. Las alternativas descartadas y los riesgos están en el [diseño del cambio](../openspec/changes/archive/2026-12-21-add-container-environment/design.md).

- Imagen oficial `node:24.22.1-trixie-slim`, fijada por digest literal en cada etapa. Incluye npm 11.19.1. Al actualizar Node, cambiar a la vez `.nvmrc`, `packageManager` si procede y ambas líneas `FROM`, contrastando el digest con `docker buildx imagetools inspect`.
- `npm ci --ignore-scripts` contra el registro público explícito. Ningún paquete del bloqueo declara scripts de instalación. Una dependencia que los necesite exige revisar esta opción en su propio cambio.
- `.dockerignore` funciona como lista blanca. Un archivo nuevo necesario para compilar debe añadirse explícitamente.
- La ejecución usa el usuario `node`, solo lectura con `/tmp` temporal, sin capacidades, `no-new-privileges` e `init`, publicada solo en `127.0.0.1`. Funcionalidades que escriban en `.next/cache` necesitarán un volumen temporal propio.
- El flujo `quality` ejecuta `npm run test:container` tras los controles de origen, auditoría y prueba de humo. No inicia sesión en registros ni publica la imagen.

## Base de datos local

`supabase/compose.yaml` ejecuta la imagen PostgreSQL de Supabase fijada por digest y publicada solo en 127.0.0.1. Se descartó el CLI de Supabase porque con Docker publica la base en todas las interfaces. La carpeta `supabase/` sigue su convención (`migrations`, `seed.sql`, `tests`).

- `scripts/local-database.mjs` recrea la base y aplica cada migración en su propia transacción con `psql` dentro del contenedor. No hay seguimiento de migraciones: cada `reset` parte de cero. Antes de cualquier entorno compartido habrá que adoptar uno.
- `scripts/local-images.mjs` descarga antes las imágenes que falten, solo de una lista cerrada de repositorios y fijadas por digest, y los servicios arrancan con `--pull never`. PostgreSQL y Auth proceden de `ghcr.io` porque `public.ecr.aws` limita las descargas sin cuenta y hacía fallar el CI. Solo se reintenta la descarga: repetir el arranque, las migraciones o las pruebas ocultaría fallos intermitentes reales. Añadir una imagen de otro origen exige ampliar esa lista. Ver el [diseño](../openspec/changes/archive/2026-12-31-speed-up-quality-pipeline/design.md#5-origen-de-las-imágenes-ampliación).
- Las pruebas usan pgTAP de la imagen, sin dependencias npm. Cambian al rol `authenticated` para que RLS se aplique.
- El flujo `quality` ejecuta `npm run test:db` después de la verificación del contenedor.
- `db:reset` arranca también Supabase Auth (GoTrue `v2.199.0`, la versión del CLI 3.7.0) sin publicar puertos y una pasarela nginx con una lista blanca de rutas en 127.0.0.1. Los usuarios ficticios se crean desde un contenedor efímero de la imagen de Node ya fijada.

## Sesión en Next.js

Ver el [diseño](../openspec/changes/archive/2026-12-21-add-authenticated-session/design.md) del cambio `add-authenticated-session`. Las decisiones y sus alternativas están allí; aquí, su reparto en el código:

- `src/server/` contiene el código de solo servidor: configuración (`config-rules.ts`), cliente de Auth y validación de la sesión (`auth.ts`), adaptador transaccional (`transaction.ts` y `database.ts` sobre `pg`), límite de intentos (`login-limiter.ts`), registro de eventos de seguridad (`security-log.ts`), administración de accesos (`access.ts`) y lectura acotada de formularios (`form-body.ts`). Los módulos sin dependencias de Next.js se prueban con `node:test` (`npm run test:unit`).
- `src/proxy.ts` solo renueva la sesión. Los manejadores `POST /auth/login`, `POST /auth/logout`, `POST /company/select` y `POST /access/actions` comprueban el origen y, salvo el inicio de sesión, la sesión. Las páginas `/company`, `/workspace` y `/access` validan la sesión, y `/access` exige además `access.manage`; `/`, `/login` y la página 404 no la leen.
- **Pantallas de sociedad.** `screens.ts` declara cada una con su permiso. `companyPage` valida sesión, membresía y permiso antes de ejecutar la consulta de la página, en la misma transacción, y devuelve los datos del marco común (`src/app/app-frame.tsx`). El menú se deriva de `screens.ts`. El marco no está en un *layout* porque quedaría anticuado al navegar y aparecería en el 404 de una pantalla denegada. Ver el [diseño](../openspec/changes/archive/2026-12-31-add-contextual-navigation/design.md).
- **Para añadir una pantalla de sociedad:** declararla en `screens.ts` con su permiso, usar `companyPage` y `AppFrame` en su página, añadir su ruta a las respuestas `no-store` de `next.config.ts` y escribir su resultado esperado por persona en `tests/navigation-scenarios.mjs`. Las pruebas unitarias y de sesión fallan si falta algo.
- La administración de accesos no autoriza en TypeScript: `access.ts` valida la entrada y llama a una función de PostgreSQL por operación, que comprueba permiso, ámbito y estado y escribe el evento. Antes, el manejador compara la sociedad que mostraba el formulario con la activa y, si difieren, redirige al aviso de `/company`. Ver el [diseño](../openspec/changes/archive/2026-12-31-add-access-administration/design.md).
- `src/instrumentation.ts` impide arrancar con secretos ajenos o fuera del bucle local.
- Dependencias nuevas: `@supabase/ssr` 0.12.7 y `@supabase/supabase-js` 2.120.0 para la sesión con cookies, y `pg` 8.23.1 para PostgreSQL. Ninguna declara scripts de instalación y todas superan la espera de 7 días desde su publicación. `supabase-js` incluye clientes de PostgREST, Storage y Realtime que no se usan.
- El flujo `quality` ejecuta `npm run test:unit` tras la prueba de humo y `npm run test:session` en un trabajo simultáneo, que solo necesita la aplicación compilada.
