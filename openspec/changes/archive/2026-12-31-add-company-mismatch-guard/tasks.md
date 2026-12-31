# Tasks

## 1. Diseño y aprobación

- [x] 1.1 Revisión de diseño de security_reviewer. Registrar los hallazgos y su resolución en design.md. Primera ronda PASS (6 Low y 4 Info) y segunda ronda PASS (1 Low y 1 Info), todo incorporado.
- [x] 1.2 Aprobación del propietario de las decisiones de proposal.md y de la propuesta completa, el 30 de diciembre de 2026.
- [x] 1.3 Confirmar que `add-access-administration` está integrado en `main` y partir de esa revisión. Integrado en `fc14ace` y archivado en `f09ed75`. Esta rama parte de `9f30ef6`.

## 2. Servidor y aplicación

- [x] 2.1 Lectura de `expected_company_id` y comparación con la sociedad activa. Pruebas unitarias con valor igual, distinto, ausente y mal formado.
- [x] 2.2 Manejador: orden de la decisión 1, con una única lectura de la cookie y redirección 303 al aviso.
- [x] 2.3 Motivo `company_mismatch` y campo `expected_company` en el registro de seguridad, con prueba unitaria sin correos.
- [x] 2.4 Campo oculto en todos los formularios de `/access` desde `ActionForm`.
- [x] 2.5 Aviso en `/company` con código cerrado y el nombre de la sociedad activa solo si es propia.

## 3. Verificación automatizada

- [x] 3.1 Adaptar los envíos del arnés de `test:session` y cubrir todos los escenarios del requisito nuevo y los modificados de la pantalla. El alta cruzada necesita un administrador de ambas sociedades, creado por la propia prueba.
- [x] 3.2 Mutaciones en copias desechables: retirar la comparación, retirarla y además usar la sociedad recibida como activa, comparar después de ejecutar, aceptar el campo ausente y resolver la discrepancia antes que la membresía. Cada una debe hacer fallar alguna prueba. Diez de diez detectadas: las cinco anteriores y, además, aceptar el campo mal formado, dar prioridad a los datos no válidos, un formulario sin el campo, mostrar el aviso con cualquier código y omitir la sociedad declarada en el registro.
- [x] 3.3 Comprobar el recorrido con dos pestañas en un navegador. Firefox 162.0.2 sin ventana, con un perfil temporal: el alta desde la primera pestaña no se aplica, aparece el aviso y, tras elegir Atlas ES, el mismo envío se aplica solo en ella.

## 4. Documentación y revisión

- [x] 4.1 Actualizar README, SECURITY y la hoja de ruta. Verificar enlaces.
- [x] 4.2 Ejecutar la secuencia completa de controles y registrar los resultados.
- [x] 4.3 Solicitar en paralelo la revisión de qa_engineer y security_reviewer, consolidar, corregir, añadir regresiones y solicitar una nueva revisión.
- [x] 4.4 Con autorización, publicar la rama, abrir la PR y registrar la ejecución remota.
- [x] 4.5 Con autorización, integrar, verificar en main y solicitar aprobación para archivar, después de `add-access-administration`.

## Evidencia local · 31 de diciembre de 2026

Node 24.22.1 y npm 11.19.1, sobre `9f30ef6` más los cambios de esta rama.

| Control | Resultado |
|---|---|
| OpenSpec estricto, lint, tipos y compilación | Correctos; 10 de 10 especificaciones y cambios |
| `test:unit` | 68 de 68 |
| Humo y `test:container` | 1 de 1 cada una |
| `test:db` | 3 de 3. Ejecutada antes de las correcciones de la revisión, que no tocan la base |
| `test:session` | 42 de 42, sin omisiones |
| Mutaciones | 14 de 14 detectadas: diez de la tarea 3.2 y cuatro sobre las correcciones |
| Navegador | Recorrido con dos pestañas correcto en Firefox 162.0.2 |
| Enlaces relativos | 265, ninguno roto |

- La primera ejecución de `test:session` falló en un escenario nuevo por un error de la prueba: usaba en Atlas CL un rol que la semilla solo crea en Atlas ES. La aplicación se comportó bien.
- Las dos rondas de `qa_engineer` y `security_reviewer` terminaron en PASS. Los hallazgos y su resolución están en [design.md](design.md#revisión-de-la-implementación).
- Ninguna prueba cubre que la cookie se lea una sola vez por petición. Se comprobó leyendo el código, y seguridad lo sondeó con 60 envíos simultáneos sin efectos en la sociedad equivocada.

## Evidencia remota, integración y archivo · 31 de diciembre de 2026

| Evento | Evidencia |
|---|---|
| PR abierta (4.4) | [PR #15](https://github.com/eduardoandr3s/atlas-erp-by-es/pull/15), run [52996928543](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/52996928543) sobre `40dcada`. `quality` y `session` terminaron con éxito en 279 s, con 68 pruebas unitarias, 1 de humo, 1 de contenedor, 3 de base de datos y 42 de sesión, sin fallos ni omisiones. |
| Push a main (4.5) | Tras integrar por squash, la run [52997701315](https://github.com/eduardoandr3s/atlas-erp-by-es/actions/runs/52997701315) probó `99e381b`. Los dos trabajos terminaron con éxito en 281 s, con las mismas pruebas y sin fallos ni omisiones. |

- El contenido integrado en `99e381b` es idéntico al de `40dcada`.
- El propietario aprobó archivar el cambio el 31 de diciembre de 2026, con el CI de main en verde.
