# Proposal

## Why

La sociedad activa vive en una cookie que comparten todas las pestañas del navegador. Si Bruno abre `/access` en Atlas ES, cambia a Atlas CL en otra pestaña y vuelve a la primera, los formularios que ve son de Atlas ES, pero el servidor los procesa con Atlas CL. La revisión del cambio anterior lo registró como [QA-02](../archive/2026-12-31-add-access-administration/design.md), de severidad Low.

- **«Añadir miembro»** solo envía un correo. Si Bruno también administra la sociedad nueva, da de alta a la persona en la sociedad equivocada, sin ningún aviso.
- **Las demás acciones** envían identificadores propios de una sociedad. La base ya las rechaza sin efectos, pero sin explicar la causa: la persona ve «No se puede realizar esa operación» o, si no administra la sociedad nueva, vuelve al área de trabajo sin ningún mensaje.

El aislamiento entre sociedades no se rompe: la operación siempre exige `access.manage` en la sociedad activa. Se trata de evitar un error de quien administra.

## What Changes

- Cada formulario de `/access` envía la sociedad que mostraba la pantalla.
- El servidor la compara con la sociedad activa antes de ejecutar la operación. Si no coinciden, o si falta o está mal formada, no aplica nada y lo anota en el registro de seguridad.
- El dato recibido **solo sirve para rechazar**. La sociedad sobre la que se actúa sigue saliendo del contexto validado.
- La persona llega a la pantalla de elección de sociedad con un aviso: el formulario no se aplicó, en qué sociedad está ahora y con cuál puede continuar.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `access-administration`: se añade el rechazo de formularios de otra sociedad con su aviso, y se precisa el tratamiento de los campos enviados.

## Impact

- **Aplicación:** formularios de `/access`, su manejador, el registro de seguridad y la pantalla `/company`. Sin rutas nuevas.
- **Pruebas:** los envíos del arnés de sesión deben incluir la sociedad mostrada.
- **Base de datos y dependencias:** sin cambios.
- **Dependencia:** requiere [add-access-administration](../archive/2026-12-31-add-access-administration/proposal.md) integrado, y archivado antes que este cambio, porque modifica su especificación.

## Fuera de alcance

- Detectar el cambio de sociedad al instante en las pestañas abiertas. Requiere JavaScript en el navegador y no sustituye la comprobación del servidor.
- Una sociedad activa distinta por pestaña o incluida en la URL.
- El cambio de usuario en otra pestaña. El formulario se procesaría con los permisos y a nombre del usuario nuevo, sin ampliar privilegios.
- Formularios de otros módulos. Los de clientes (hito 3) podrán adoptar el mismo patrón en su propio cambio.

## Decisiones

**Acordado con el propietario (30 de diciembre de 2026):** rechazar la operación y avisar a la persona de que su sesión está en otra sociedad, en un cambio separado.

**Aprobado por el propietario (30 de diciembre de 2026), tras la revisión de diseño:**

1. Aviso en `/company`, en lugar de una página propia que además nombre la sociedad de origen. Ver la [comparación](design.md#2-aviso-en-la-elección-de-sociedad).
2. Un formulario sin la sociedad mostrada, o con ella mal formada, se rechaza con el mismo aviso.
3. Implementación de la propuesta completa.
