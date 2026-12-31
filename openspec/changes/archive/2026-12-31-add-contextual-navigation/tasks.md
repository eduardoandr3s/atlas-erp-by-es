# Tasks

## 1. Diseño y aprobación

- [x] 1.1 Revisión de diseño de security_reviewer. Registrar los hallazgos y su resolución en design.md. Primera ronda PASS (1 Medium, 6 Low y 2 Info), todo incorporado. Segunda ronda PASS (4 Low y 2 Info), también incorporada.
- [x] 1.2 Aprobación del propietario de las decisiones de proposal.md y de la propuesta completa, el 31 de diciembre de 2026.

## 2. Servidor y aplicación

- [x] 2.1 `screens.ts`: pantallas con permiso obligatorio y función de menú derivada. Pruebas unitarias con cada permiso, con permiso en una sola delegación, con un permiso desconocido y con la pantalla actual.
- [x] 2.2 `company-context.ts` y `company-page.ts`: membresía y sociedad en una sentencia, permisos, comprobación antes de la consulta de la página y respuestas fuera de la transacción. Pruebas unitarias sin membresía, con membresía y sin sociedad visible, y sin permiso, donde la consulta de la página no llega a ejecutarse.
- [x] 2.3 Correo devuelto aparte por `requireSession()`, sin ampliar `ValidatedSession`. Pruebas unitarias con correo, sin él y vacío, y comprobación de que no llega al registro de seguridad.
- [x] 2.4 Marco común en `/workspace` y `/access`, sin los enlaces sueltos anteriores. `/access` sigue sin título propio.
- [x] 2.5 `/company` con marco reducido, sociedad actual señalada y botón «Continuar».
- [x] 2.6 Página 404 común y enlace «Entrar» en la portada.

## 3. Verificación automatizada

- [x] 3.1 Escenarios de `contextual-navigation` en `test:session` con Ana, Bruno y Diego, dos sociedades, conexión compartida, revocación del rol y de la membresía y concesión con la pantalla abierta, rol limitado a una delegación, carga interna de una pantalla denegada y comparación de lo ofrecido y lo accesible con una tabla de resultados escrita a mano. La carga interna sigue la redirección de Next.js, exige `text/x-component` y la marca de 404 de Next.js y se contrasta con la de Bruno, que sí contiene datos.
- [x] 3.2 Prueba unitaria que recorre todas las páginas, con `/`, `/login` y `/company` como únicas excepciones: cada una pasa a `companyPage` la pantalla de su propia ruta, usa el marco y figura entre las rutas `no-store`. Toda pantalla declarada tiene página y figura en la tabla de resultados. Las que exigen permiso no tienen, ni en sus carpetas superiores, `metadata`, `generateMetadata`, `loading.tsx`, `layout.tsx` ni página de error o 404 propia, salvo las raíz. Ninguna consulta fuera de `companyPage`.
- [x] 3.3 Prueba unitaria: todo archivo de `src` que lea la sociedad activa es `company-page.ts`, la página `/company` o un manejador que compara la sociedad mostrada. Solo las pantallas usan `companyPage`, y no hay acciones de servidor.
- [x] 3.4 Actualizar las pruebas de `/access` y `/workspace` que comprueban los enlaces anteriores y el texto del 404, sin debilitarlas.
- [x] 3.5 Mutaciones en copias desechables: ofrecer siempre «Accesos», no ofrecerlo nunca, quitar el permiso de `/access` de la lista, pasar a `companyPage` desde `/access` la pantalla de `/workspace`, ejecutar la consulta de la página antes de comprobar el permiso, denegar sin registrar el evento, marco con la sociedad de la cookie sin validar, sociedad actual tomada de la cookie, correo de otra persona en el marco, correo en el registro, título propio en una pantalla con permiso, marco en el 404 y manejador sin comparar la sociedad. Cada una debe hacer fallar alguna prueba. Resultado: 28 mutaciones, con las añadidas tras la revisión, todas detectadas: 20 por las pruebas unitarias y 8 con la aplicación en marcha. El control sin cambios pasa.
- [x] 3.6 Recorrido en Firefox a 320 y 1280 píxeles: teclado, foco, salto al contenido, textos largos, 404 en ambos casos y botón Atrás tras cerrar sesión. Registrar el resultado. Firefox 162.0.2 sin ventana, el 31 de diciembre de 2026: sin desbordamiento ni elementos superpuestos en ambos anchos, orden de foco correcto y visible, salto al contenido, misma página en los dos 404 y botón Atrás en `/login` sin datos. Descubrió que un correo largo ensanchaba `/access` a 320 píxeles, ya corregido. La evidencia vale solo para ese navegador y no forma parte del CI.

## 4. Documentación y revisión

- [x] 4.1 Actualizar README, ARCHITECTURE, SECURITY y la hoja de ruta. Explicar cómo añade un módulo su pantalla y fijar en SECURITY la comparación de sociedad como condición para el hito 3. Verificar enlaces.
- [x] 4.2 Ejecutar la secuencia completa de controles y registrar los resultados. En local, el 31 de diciembre de 2026, sin fallos ni omisiones: lint, tipos, compilación, 76 unitarias, 1 de humo, 3 de base de datos, 56 de sesión, 1 de contenedor y OpenSpec estricto. Después de la de sesión solo cambiaron una prueba unitaria y la documentación.
- [x] 4.3 Solicitar en paralelo la revisión de qa_engineer y security_reviewer, consolidar, corregir, añadir regresiones y solicitar una nueva revisión. Dos rondas con PASS de ambos. Detalle en design.md.
- [x] 4.4 Con autorización, publicar la rama, abrir la PR y registrar la ejecución remota.
- [x] 4.5 Con autorización, integrar, verificar en main y solicitar aprobación para archivar.

| Evento | Evidencia |
|---|---|
| PR abierta (4.4) | [PR #17](https://github.com/eduardoandr3s/atlas-erp-by-es/pull/17), run [53011252522](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/53011252522) sobre `9babd64`. `quality` y `session` terminaron con éxito en 253 s, con 76 pruebas unitarias, 1 de humo, 1 de contenedor, 3 de base de datos y 56 de sesión, sin fallos ni omisiones. |
| Push a main (4.5) | Tras integrar por squash, la run [53012194456](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/53012194456) probó `aab36b1`. Los dos trabajos terminaron con éxito en 282 s, con las mismas pruebas y sin fallos ni omisiones. |

- El contenido integrado en `aab36b1` es idéntico al de `9babd64`.
- El propietario aprobó archivar el cambio el 31 de diciembre de 2026, con el CI de main en verde.
