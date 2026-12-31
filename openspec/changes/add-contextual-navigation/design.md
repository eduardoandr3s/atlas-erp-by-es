# Design

## Context

`/workspace` y `/access` repiten la misma secuencia: validar la sesión, leer la cookie `atlas_company`, abrir una transacción con ese contexto, comprobar la membresía y, si no es válida, registrar el rechazo y descartar la cookie. Cada una escribe después sus propios enlaces. Ver los diseños de la [sesión](../archive/2026-12-21-add-authenticated-session/design.md) y de los [accesos](../archive/2026-12-31-add-access-administration/design.md), y los ADR [0003](../../../docs/adr/0003-multi-company-architecture.md) y [0004](../../../docs/adr/0004-authorization-model.md).

Las pantallas son componentes de servidor sin JavaScript propio. El único permiso del catálogo es `access.manage`.

## Goals / Non-Goals

**Goals**
- Que la persona sepa siempre quién es, en qué sociedad está y adónde puede ir.
- Que el menú y el acceso real no puedan divergir.
- Que un módulo nuevo se añada con una entrada de menú, sin copiar comprobaciones.

**Non-Goals**
- Sustituir la autorización de la base y la RLS por la de la aplicación.
- Preparar menús configurables o con varios niveles.

## Decisions

### 1. El marco lo pinta cada página, no un *layout*

El marco es un componente de servidor, `src/app/app-frame.tsx`, que cada página incluye y al que pasa el contexto obtenido en su propia transacción.

La convención de Next.js sería un `layout.tsx` compartido. Se descarta por tres motivos:

- **No se vuelve a generar al navegar** entre páginas que lo comparten, así que podría mostrar la sociedad o los permisos anteriores.
- **No controla la página.** Ambos se ejecutan por separado, y la documentación de Next.js desaconseja comprobar permisos en él. Tendría además su propia transacción: el marco podría ser de un estado y el contenido, de otro.
- **Cambia el 404.** Se comprobó el 31 de diciembre de 2026 con un prototipo desechable, compilado con Next.js 16.5.2 y abierto en Firefox:

| Caso | Página resultante |
|---|---|
| Ruta inexistente | 404 sin menú |
| `notFound()` en una página con el marco en un *layout* | 404 **con menú** |
| `notFound()` en una página sin *layout* propio | 404 sin menú, igual que una ruta inexistente |

El segundo caso incumple la especificación vigente, que exige la misma página. El coste de la decisión es que cada página debe incluir el marco. Lo exige una prueba (tarea 3.2).

### 2. Cada pantalla se declara, y el permiso se comprueba antes de consultar

`src/server/screens.ts` contiene la lista de pantallas de sociedad, con su dirección, su texto de menú y su permiso:

| Pantalla | Texto | Permiso |
|---|---|---|
| `/workspace` | Área de trabajo | `null`: basta la membresía activa |
| `/access` | Accesos | `access.manage` |

El permiso es un campo obligatorio, sin valor por defecto: hay que escribir `null` para no exigir ninguno. **La lista es la fuente de la autorización de la pantalla, y el menú se deriva de ella**, no al revés.

`src/server/company-page.ts` ofrece `companyPage(pantalla, consulta)`, que reúne la secuencia repetida:

1. `requireSession()`. Sin sesión, redirige a `/login`.
2. Lectura única de la cookie con `parseUuid`. Si falta o está mal formada, redirige a `/company`.
3. En la transacción, membresía activa y sociedad **en una sola sentencia**, y después los permisos efectivos.
4. Comprobación del permiso de la pantalla. Si falta, la consulta de la página **no se ejecuta**.
5. Consulta propia de la página, en la misma transacción.
6. Fuera de la transacción, según el resultado:
   - sin membresía o sin sociedad visible: evento `company.rejected` y redirección a `/company/reset`, como ahora;
   - sin permiso: evento `access.denied` con `reason: "page"` y `notFound()`, como ahora en `/access`.

Las redirecciones y `notFound()` se lanzan siempre después de la transacción, porque funcionan mediante excepciones y dentro la revertirían como si fuera un error.

Todo ocurre en cada petición y no depende de lo que el menú mostrara antes. Las políticas RLS y las funciones de administración siguen evaluando el permiso por su cuenta en cada sentencia.

Los pasos 3 a 5 viven en un módulo sin dependencias de Next.js, `src/server/company-context.ts`, que devuelve un resultado y se prueba con `node:test`. `company-page.ts` solo lo traduce a eventos, redirecciones o `notFound()`. La consulta de permisos es la que ya usa `/workspace`. Para un permiso de sociedad llama a `private.has_permission` sin delegación, igual que `/access` ahora, así que un rol asignado solo a una delegación tampoco abre la pantalla.

**Pantallas con permiso.** Ni ellas ni sus carpetas superiores declaran un título propio (`metadata` o `generateMetadata`), un `loading.tsx` o un `layout.tsx`, salvo el *layout* raíz. El título aparecería en el navegador aunque se responda 404, y empezar a enviar la página antes de autorizar fijaría el estado en 200.

### 3. Menú derivado de las pantallas

Una función pura recibe los permisos efectivos y la pantalla actual y devuelve las entradas visibles.

Un destino con permiso de delegación aparece si se tiene en **alguna** delegación. Eso basta para ofrecer la pantalla, pero no para operar: cada módulo debe exigir el permiso en la delegación del recurso. Combinar delegaciones ampliaría privilegios.

Todas las pantallas actuales tienen entrada de menú. La primera que no la tenga, como una ficha de cliente, hará opcional el texto en `screens.ts`.

**Alternativa descartada:** guardar el menú en la base. Añade una tabla, políticas y datos por sociedad para algo que solo cambia cuando cambia el código.

**Enlaces normales, no `<Link>`.** Cada clic pide la página completa y revalida sesión, sociedad y permisos. `<Link>` añadiría JavaScript, una caché en el navegador y la precarga de pantallas que nadie ha pedido, con eventos de seguridad que no corresponden a una acción de la persona. El coste es una recarga completa por clic, aceptable con las pantallas actuales.

### 4. La sociedad activa sigue en la cookie

*Aprobada por el propietario.* El cambio anterior dejó anotado valorar aquí la sociedad en la dirección, por ejemplo `/atlas-es/access`.

| | Cookie (recomendada) | Dirección |
|---|---|---|
| Dos sociedades a la vez en pestañas distintas | No. La última elegida vale para todas | Sí |
| Pestaña antigua | Muestra datos anteriores hasta recargar | Sigue siendo correcta |
| Enlaces guardados o compartidos | Abren la sociedad activa de quien los usa | Abren la sociedad del enlace |
| Aislamiento entre sociedades | La sociedad es una propuesta que se valida en cada petición | Igual |
| Escribir por error en la otra sociedad propia | **Cada manejador debe comparar la sociedad mostrada.** Hoy solo hay uno, `/access/actions`, y lo hace | La sociedad va en la dirección del formulario. No hay comparación que olvidar |
| Exposición | Nada en la dirección | La sociedad queda en el historial y en los registros de acceso |
| Coste ahora | Una prueba que vigile los manejadores nuevos | Cambia todas las rutas, dos especificaciones ya archivadas y sus pruebas, y deja sin uso la comprobación recién integrada |

La dirección es más segura frente al olvido de esa comparación. Aun así se recomienda la cookie: respeta el modelo de una sola sociedad activa ya aprobado, el marco mostrará siempre la sociedad con la que se generó la pantalla y el olvido puede vigilarse. Por eso, si se mantiene, este cambio añade una prueba estática que falla si un archivo nuevo lee la sociedad activa sin comparar la mostrada (tarea 3.3), y `SECURITY.md` lo fija como condición para el hito 3. La prueba detecta que falta la comparación, no que se ignore su resultado: cada manejador nuevo necesita además la suya.

La dirección compensa si trabajar en ambas sociedades a la vez va a ser habitual. En ese caso debe ser un cambio propio y anterior al hito 3.

### 5. Persona en el marco

*Aprobada por el propietario.* El marco muestra el correo que Supabase Auth ya devuelve al validar cada petición. No hay consultas nuevas.

- **Qué aporta:** permite ver con qué cuenta se generó la pantalla, útil en un equipo compartido.
- **Qué no aporta:** no avisa si otra pestaña cambia de usuario. La antigua conserva el correo anterior hasta recargar, y sus formularios se envían a nombre de la cuenta nueva. Ya era una limitación aceptada y no amplía privilegios.
- **Alcance mínimo:** una función de `auth-core.ts` obtiene la sesión y el correo de la misma llamada a `getUser()`, y `requireSession()` lo devuelve aparte. Los manejadores siguen usando `validateSession`, que solo da la sesión. `ValidatedSession`, el tipo que exige el adaptador de la base, sigue conteniendo solo `userId`. El marco recibe únicamente ese texto.
- **Privacidad:** solo aparece en las pantallas de su titular, que no se almacenan en caché. No llega al registro de seguridad ni interviene en la autorización.
- Si la cuenta no tiene correo, o está vacío, el marco omite el texto.

**Alternativa:** no mostrar a la persona. Evita el dato en pantalla, pero quien comparte equipo no sabe con qué cuenta trabaja.

### 6. Elección de sociedad, 404 y portada

**`/company`** usa el marco sin menú ni sociedad, porque puede no haber ninguna válida. La sociedad actual sale de la lista de sociedades propias, como ya hace el aviso de formulario rechazado, así que una cookie ajena no revela nada. Su botón dice «Continuar» y envía el mismo formulario que las demás.

**`src/app/not-found.tsx`** es una página estática, sin sesión ni marco. Su texto vale para todos los casos:

> **Página no encontrada.** La dirección no existe o no tienes acceso a ella con la sociedad activa.

Ofrece «Ir al área de trabajo» y «Cambiar de sociedad». Sin sesión, ambos llevan al inicio de sesión. No declara título, como las pantallas con permiso (decisión 2).

La igualdad con una ruta inexistente es la de la página visible. No pretende ocultar que una pantalla existe: sin sesión, `/access` ya redirige al inicio, y las cabeceras y la carga interna de Next.js difieren. Tampoco se filtran datos por esas vías.

**La portada** añade «Entrar», un enlace fijo a `/workspace`, que ya redirige según falte sesión o sociedad. La portada sigue siendo estática.

### 7. Pruebas y Playwright

*Aprobada por el propietario.* El menú es HTML generado en servidor, así que el arnés HTTP de `test:session` comprueba permisos, aislamiento, revocación y 404. Necesitan un navegador el foco, el ancho de 320 píxeles, la igualdad visible del 404 y el botón Atrás tras cerrar sesión. En este cambio se verifican a mano en Firefox, con evidencia en `tasks.md`.

La propuesta de accesos asignaba Playwright a este cambio. Se recomienda un cambio propio, `add-browser-tests`, antes del hito 3:

- Añade dependencias y descarga navegadores de un origen que los controles actuales del CI no cubren. Necesita su propia revisión de seguridad.
- Modifica el flujo de calidad y su duración, recién ajustados.
- Un problema de infraestructura no debe retrasar la navegación, ni al revés.

La consecuencia es que, hasta entonces, un cambio que rompa alguna de esas cuatro cosas no hará fallar el CI. Las dos últimas afectan a la seguridad.

## Risks / Trade-offs

- [Tomar el menú por un control de acceso] → La especificación lo prohíbe, y una prueba compara, para cada persona y sociedad, lo ofrecido y lo accesible con una tabla de resultados escrita a mano. Así detecta también un permiso mal declarado, que abriría a la vez el menú y la pantalla.
- [Una página nueva olvida la comprobación, el marco o la caché privada] → Una prueba unitaria recorre **todas** las páginas, no solo las del menú. Exige que usen `companyPage` y el marco y que figuren entre las rutas `no-store`, con una lista cerrada de excepciones: `/`, `/login` y `/company`.
- [Permiso revocado mientras se genera la pantalla] → En `READ COMMITTED` cada sentencia ve lo último confirmado: el menú puede ofrecer un enlace que ya no abre. La pantalla responde 404 sin datos.
- [Pestaña abierta con otra sociedad o permisos] → Se conserva hasta la siguiente petición, como ahora. El marco indica la sociedad con la que se generó.
- [404 sin JavaScript] → Next.js entrega vacío el cuerpo de una pantalla denegada y lo completa en el navegador. Ya ocurre hoy y el prototipo lo confirma. Una ruta inexistente sí llega completa. Limitación aceptada: no expone datos.
- [Se puede averiguar que una pantalla existe] → Riesgo aceptado: las direcciones no son secretas. La página visible no indica cuál de los dos motivos se cumple, y ninguna variante de la respuesta contiene datos.
- [Membresía revocada entre dos sentencias] → Membresía y sociedad se leen juntas. Después, la RLS deja de devolver filas. Según el momento, la petición termina en 404 o en una pantalla sin más datos que los leídos antes de la revocación. La siguiente se rechaza. Hoy `/access` puede fallar con un error 500 en esa ventana.
- [`/access` evalúa todos los permisos del catálogo en lugar de uno] → El número de consultas no cambia. El catálogo es pequeño. Revisar si crece.

## Migration Plan

Sin migración de base de datos ni cambios de cookies: las sesiones abiertas siguen siendo válidas. Para revertir basta con retirar el cambio de la aplicación.

## Revisión de seguridad del diseño

Primera ronda, 31 de diciembre de 2026: **PASS**, con 1 Medium, 6 Low y 2 Info.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-D-01 El acceso común no obligaba a comprobar el permiso, y la prueba no detectaría uno mal declarado | Medium | `companyPage` lo comprueba antes de la consulta. Las pantallas son la fuente y el menú se deriva. Tabla de resultados escrita a mano y mutación nueva |
| SR-D-02 La comparación omitía una ventaja de seguridad de la dirección | Low | Tabla corregida y prueba estática de los manejadores |
| SR-D-03 La igualdad del 404 es solo visual | Low | Requisito acotado a la página visible, con escenario de la carga interna sin datos |
| SR-D-04 Título y estado 404 solo resueltos en `/access` | Low | Regla para toda pantalla con permiso, comprobada en la tarea 3.2 |
| SR-D-05 Faltaban casos negativos y la prueba del marco | Low | Escenarios, tareas 3.1 y 3.2 y mutaciones ampliados |
| SR-D-06 El correo no avisa del cambio de usuario | Low | Descripción corregida en la decisión 5 |
| SR-D-07 Revocación entre dos sentencias | Low | Membresía y sociedad en una sola sentencia, con prueba unitaria |
| SR-D-08 El correo ampliaba el tipo de la sesión | Info | `requireSession()` lo devuelve aparte |
| SR-D-09 Separar Playwright deja comprobaciones de seguridad fuera del CI | Info | Indicado en la decisión 7 y en la propuesta |

Segunda ronda, 31 de diciembre de 2026: **PASS**. Confirma las resoluciones anteriores y añade 4 Low y 2 Info:

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-D-10 Una página podía declarar la pantalla equivocada | Low | La tarea 3.2 exige la de su propia ruta y que todas figuren en la tabla de resultados. Mutación nueva |
| SR-D-11 La prueba de los manejadores se limitaba a `POST` | Low | Recorre todo archivo que lea la sociedad activa. Condición del hito 3 en la tarea 4.1 |
| SR-D-12 Dos pruebas unitarias no podían ejecutarse donde estaba el código | Low | Los pasos 3 a 5 y la lectura del correo pasan a módulos sin dependencias de Next.js |
| SR-D-13 El escenario de carga interna podía pasar sin comprobar nada | Low | La tarea 3.1 exige seguir la redirección y contrastar con una respuesta que sí contiene datos |
| SR-D-14 El riesgo de la revocación no siempre termina en denegación | Info | Riesgo corregido |
| SR-D-15 Precisiones de texto | Info | Objetivos, requisito del menú y regla del título corregidos |

## Revisión de la implementación

Primera ronda, 31 de diciembre de 2026: `qa_engineer` **PASS** (1 Medium, 1 Low y 5 Info) y `security_reviewer` **PASS** (3 Low y 1 Info). No encontraron defectos en la aplicación: lo principal eran huecos de las pruebas.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| QA-CN-01 y SR-CN-02 El texto del 404 va en la carga de todas las páginas, y buscarlo no probaba nada | Medium | Las pruebas exigen la marca de 404 de Next.js en la denegada y su ausencia en la permitida. Una pantalla con permiso no puede tener `not-found`, `error` ni similares propios |
| QA-CN-02 y SR-CN-01 La vigilancia de los manejadores se eludía con `companyPage`, una acción de servidor o un `import` con otro nombre | Low | La prueba unitaria rechaza los tres casos. Frase de SECURITY corregida |
| QA-CN-02 y SR-CN-03 Una página podía consultar fuera de `companyPage` | Low | La prueba unitaria impide a las pantallas importar la sesión, la base o las cookies |
| QA-CN-03 El evento de una denegación podía ser de un escenario anterior | Info | Se cuenta el de la propia petición |
| QA-CN-04 Nombre accesible de los botones sin prueba | Info | Comprobado con el nombre de la sociedad |
| QA-CN-05 Lista de sociedades demasiado ancha y salto que desplazaba la página | Info | Ancho limitado y enlace superpuesto |
| QA-CN-06 y SR-CN-04 Tareas sin marcar y dos riesgos imprecisos | Info | Corregidos |

Segunda ronda, 31 de diciembre de 2026: **PASS** de ambos. Confirma las correcciones y añade 1 Low y 1 Info:

| Hallazgo | Severidad | Resolución |
|---|---|---|
| QA-CN-08 La prueba unitaria rechazaba importar tipos y los grupos de rutas | Low | Admite ambos y sigue rechazando el uso real |
| SR-CN-05 Un módulo intermedio podía abrir otra transacción, y un archivo `.js` quedaba sin vigilar | Info | Lista cerrada de los archivos que abren la base. La prueba recorre también JavaScript |
