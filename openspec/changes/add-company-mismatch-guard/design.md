# Design

## Context

`POST /access/actions` lee la sociedad activa de la cookie `atlas_company`, valida la membresía dentro de la transacción y llama a las funciones de administración. La pantalla `/access` se genera con la sociedad activa en ese momento, pero sus formularios no la recuerdan. Ver el [diseño anterior](../archive/2026-12-31-add-access-administration/design.md) y el [ADR 0004](../../../docs/adr/0004-authorization-model.md).

## Goals / Non-Goals

**Goals**
- Que ningún formulario de `/access` se aplique en una sociedad distinta de la que mostraba.
- Que la persona sepa que no se ha cambiado nada, por qué y cómo continuar.

**Non-Goals**
- Cambiar el modelo de sociedad activa o las funciones de la base.
- Sincronizar pestañas en el navegador.

## Decisions

### 1. Comparar en el manejador la sociedad mostrada

Los formularios incluyen el campo oculto `expected_company_id`, con la sociedad usada para generar la página. El orden en el manejador es:

1. Origen, sesión y presencia de la sociedad activa, como ahora.
2. Lectura del formulario. Un cuerpo demasiado grande o de otro tipo da `invalid`, como ahora.
3. Comparación de `expected_company_id`, leído con `parseUuid`, con la sociedad activa. Un valor ausente o mal formado cuenta como distinto.
4. Si coinciden y el resto de campos no es válido, `invalid`, como ahora. Si no coinciden, prevalece el aviso, porque explica mejor la causa.
5. Dentro de la transacción, comprobación de la membresía, como ahora. Si la sociedad de la cookie no es válida, se mantiene el tratamiento actual: `reason: "company"` y `/company/reset`, que descarta la cookie. Así no se pierde la señal de una cookie manipulada (SR-D-02).
6. Si no coincidían, se termina sin ejecutar la operación. Si coincidían, se ejecuta.
7. Si la base falla y no coincidían, se registra `access.error` y se muestra el mismo aviso. Es cierto, porque la operación no llegó a ejecutarse. El mensaje «Inténtalo de nuevo» de `/access` llevaría a repetirla en la sociedad equivocada (SR-MM-01).

La cookie se lee **una sola vez** por petición. El mismo valor se compara y se pasa a `withContext`, así que un cambio de sociedad simultáneo no puede colarse entre ambos pasos.

`expected_company_id` nunca llega al contexto ni a la base. Falsificarlo solo permite que el formulario propio se rechace o que se procese como hasta ahora, en la sociedad activa y con sus permisos. Así se respeta la regla de no confiar en identificadores del cliente.

**Alternativas descartadas**
- **Ejecutar en la sociedad enviada por el formulario.** Daría autoridad a un dato del cliente y contradiría la sociedad activa única.
- **Pasar la sociedad esperada a las funciones de la base.** La base no puede saber qué mostraba la pantalla: ampliaría siete firmas sin aportar garantías.
- **Proteger solo «Añadir miembro».** Es la única acción que se aplica por error, pero las demás seguirían con un mensaje confuso, y una acción futura podría olvidarlo.
- **Sociedad en la URL.** Resuelve también las lecturas, pero afecta a toda la navegación. Puede valorarse en `add-contextual-navigation`.

### 2. Aviso en la elección de sociedad

La redirección 303 lleva a `/company?notice=changed`. No puede ser `/access`, porque quien no administra la sociedad activa recibiría un 404 sin explicación.

> **El formulario no se aplicó** porque no correspondía a la sociedad activa. Ahora estás en **Atlas CL**. Elige con cuál quieres continuar.

- `/company` ya exige sesión, lista solo las sociedades propias, permite elegir y no se almacena en caché.
- El nombre de la sociedad activa se toma de esa misma lista. Si la cookie falta o no corresponde a una sociedad propia, se omite esa frase.
- `notice` es un código cerrado: con cualquier otro valor no se muestra nada. No se reutiliza `error`, que muestra su mensaje con cualquier valor.
- El texto sigue siendo cierto si otra pestaña vuelve a la sociedad inicial antes de cargar el aviso (SR-D-01).

**Alternativa: página propia** `/company/changed?from=<uuid>`, que nombra también la sociedad de origen y ahorra un clic. Añade una ruta, un identificador en la URL, la resolución de nombres, reglas de caché y varias redirecciones, con la misma garantía de integridad (SR-D-09). No compensa.

**Alternativa descartada:** pedir solo que se cierre la pestaña. No dice si la operación se aplicó y deja a la persona sin forma de continuar.

### 3. Registro de seguridad

El rechazo registra `access.denied` con `reason: "company_mismatch"`, la acción si es conocida, los identificadores recibidos que sean UUID válidos, el usuario, la sociedad activa, la correlación y un campo nuevo `expected_company`, solo si es un UUID válido. Lo lleva también `access.error` si la base falla durante el rechazo. `expected_company` es un valor declarado por el cliente. No se registra el correo. No hay evento de auditoría de negocio, porque no cambia nada.

## Risks / Trade-offs

- [Falsa sensación de seguridad] → La comprobación evita errores de uso y no sustituye a los permisos ni a la RLS. Se documenta en `SECURITY.md`.
- [Un formulario nuevo olvida el campo] → `ActionForm` lo incluye siempre, y el servidor rechaza su ausencia.
- [Páginas abiertas antes de actualizar la aplicación] → Su primer envío se rechaza con el mismo aviso, y basta con volver a abrir la pantalla.
- [Aviso abierto desde el historial o un enlace] → Muestra un texto fijo aunque no haya habido un rechazo, como los códigos de resultado de `/access`. Riesgo aceptado.
- [Lecturas en la pestaña antigua] → Siguen mostrando la sociedad anterior hasta recargar. Al recargar `/access?result=applied` puede verse «Cambio aplicado» bajo la sociedad nueva (SR-D-07). Riesgo aceptado: no producen cambios.
- [La base sigue caída tras el rechazo] → `/company` también la consulta y falla. El aviso aparece al recargar cuando se recupera (QA-MM-06). Riesgo aceptado: no hay efectos.
- [Sin sociedad activa] → Si otra pestaña vuelve a iniciar sesión o se revoca la membresía, el envío termina en `/company` sin este aviso. No tiene efectos y es el tratamiento vigente (QA-MM-04). Limitación aceptada.

## Migration Plan

Sin migración de base de datos. Para revertir basta con retirar el cambio de la aplicación.

## Revisión de seguridad del diseño

Primera ronda, 30 de diciembre de 2026: **PASS**, con 6 Low y 4 Info.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-D-01 El rechazo puede quedar sin aviso | Low | Aviso con texto válido en cualquier estado, sin comparar de nuevo |
| SR-D-02 Cookie no válida registrada como discrepancia | Low | La membresía se comprueba antes de resolver la discrepancia |
| SR-D-03 Mutación equivalente | Low | Tarea 3.2 corregida |
| SR-D-04 Comportamiento actual mal descrito | Low | Propuesta corregida. La ausencia del campo lleva al mismo aviso |
| SR-D-05 Precedencia sin especificar | Low | Fijada en la decisión 1 y en los escenarios |
| SR-D-06 Caché del aviso | Low | Se reutiliza `/company`, ya cubierta, con escenario |
| SR-D-07 Resultado anterior bajo otra sociedad | Info | Riesgo aceptado |
| SR-D-08 Cambio de usuario | Info | Fuera de alcance |
| SR-D-09 Solución más simple | Info | Adoptada y aprobada por el propietario |
| SR-D-10 Orden de archivo y metadatos | Info | Dependencia declarada y `.openspec.yaml` añadido |

Segunda ronda, 30 de diciembre de 2026: **PASS**. Confirma las resoluciones anteriores y añade dos precisiones de la especificación:

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-D-11 El requisito general contradecía «Sociedad activa no válida» | Low | Prevalencia escrita en el requisito |
| SR-D-12 Cuerpo ilegible sin precedencia | Info | «Entrada no válida» separa ambos casos |

## Revisión de la implementación

Primera ronda, 31 de diciembre de 2026: **PASS** de `qa_engineer` y de `security_reviewer`, sin hallazgos Critical, High ni Medium.

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-MM-01 y QA-MM-03 Un fallo de la base durante el rechazo ocultaba el aviso | Low | Mismo aviso, con `access.error` y la sociedad declarada en el registro. Prueba de regresión |
| QA-MM-01 Una prueba nueva dejaba sin efecto la comprobación del registro sin sociedad activa | Low | Exige un evento nuevo y sin sociedad. Mutación detectada |
| SR-MM-02 y QA-MM-02 `SECURITY.md` atribuía la comprobación a la base | Low | Descrita como propia del manejador |
| SR-MM-03 «Después de revertir la transacción» no era exacto | Info | Texto y comentario corregidos |
| QA-MM-04 Sin sociedad activa no hay explicación | Info | Limitación aceptada en los riesgos |

Segunda ronda, 31 de diciembre de 2026: **PASS** de ambos. Confirman las correcciones y que el aviso nunca aparece tras una operación ejecutada, tampoco si falla la confirmación de la transacción. Añaden dos precisiones de texto:

| Hallazgo | Severidad | Resolución |
|---|---|---|
| SR-MM-04 y QA-MM-05 `access.error` también lleva la sociedad declarada | Info | Añadido en `SECURITY.md` y en la decisión 3 |
| QA-MM-06 Con la base caída, `/company` tampoco carga | Info | Escenario precisado y riesgo anotado |
