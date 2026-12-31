# Proposal

## Why

La aplicación ya tiene sesión, sociedades, permisos y administración de accesos, pero cada pantalla enlaza por su cuenta con las demás:

- **La portada** no lleva a ninguna parte. Hay que conocer la dirección `/login`.
- **`/company`** solo permite elegir sociedad o cerrar sesión. No indica en cuál se está.
- **`/access`** solo vuelve al área de trabajo, y la condición que muestra su enlace está escrita a mano en `/workspace`.
- **Sin permiso** se recibe el 404 de Next.js, en inglés y sin salida. Le ocurre, por ejemplo, a Bruno si abre `/access` tras cambiar a Atlas CL en otra pestaña.
- **La persona** que ha iniciado sesión no aparece en ninguna pantalla.

El módulo de clientes (hito 3) añadirá varias pantallas y permisos. Sin un marco común, cada una repetiría enlaces, condiciones y comprobaciones de sociedad. Es también lo que falta para cerrar el hito 2 de la [hoja de ruta](../../../docs/ROADMAP.md).

## What Changes

- **Marco común** en `/workspace` y `/access`, con la sociedad activa, el correo de la persona, el menú, el cambio de sociedad y el cierre de sesión.
- **Menú según permisos.** «Área de trabajo» aparece con cualquier membresía activa, y «Accesos», solo con `access.manage` en la sociedad activa. No se anuncian módulos que no existen.
- **El menú no autoriza.** Cada pantalla declara su permiso, que se comprueba en cada petición antes de consultar sus datos. El menú se deriva de esa declaración, y la RLS sigue limitando los datos.
- **Elección de sociedad** con un marco reducido, sin menú, que señala la sociedad actual y permite continuar en ella.
- **Página 404 propia**, en español y con salida, la misma para una ruta inexistente y para una pantalla sin permiso.
- **Enlace «Entrar»** en la portada.

## Capabilities

### New Capabilities

- `contextual-navigation`: marco común, menú según permisos efectivos, elección de sociedad, página no encontrada y entrada desde la portada.

### Modified Capabilities

- `access-administration`: el enlace a la pantalla deja de ser propio de `/workspace` y pasa al menú. El resto del requisito no cambia.

## Impact

- **Aplicación:** las pantallas `/`, `/workspace`, `/access` y `/company`, y una página 404 nueva. La lectura de sesión, sociedad y permisos, hoy repetida en `/workspace` y `/access`, pasa a un único módulo.
- **Sesión:** las pantallas reciben el correo que Supabase Auth ya devuelve en la validación actual. La identidad que usa la base no cambia.
- **Pruebas:** escenarios nuevos en `test:session` y pruebas unitarias del menú.
- **Base de datos, rutas de escritura y dependencias:** sin cambios.
- **Documentación:** README, ARCHITECTURE, SECURITY y la hoja de ruta.

## Fuera de alcance

- Volver a la dirección pedida tras iniciar sesión, o elegir sola la sociedad cuando solo hay una.
- Actualizar al instante las pestañas abiertas al cambiar de sociedad o de permisos.
- Tema oscuro, componentes shadcn/ui, buscador, migas de pan y menús con varios niveles.
- Selector de delegación. Ninguna pantalla actual trabaja en una sola delegación.
- El contenido de `/workspace` y de `/access`, salvo los enlaces que pasan al marco.

## Decisiones

**Aprobado por el propietario (31 de diciembre de 2026), con las recomendaciones indicadas y tras la revisión de diseño:**

1. **La sociedad activa sigue en la cookie**, común a todas las pestañas. La alternativa es llevarla en la dirección, con una sociedad por pestaña. Con la dirección no se puede escribir por error en la otra sociedad; con la cookie, cada manejador nuevo debe comprobarlo, y este cambio añade una prueba que lo vigila. Recomendación: mantener la cookie, salvo que se prevea trabajar a menudo en dos sociedades a la vez. Conviene decidirlo ahora, porque cada módulo nuevo encarece el cambio. Ver la [comparación](design.md#4-la-sociedad-activa-sigue-en-la-cookie).
2. **Playwright, en un cambio propio** antes del hito 3. La propuesta de [accesos](../archive/2026-12-31-add-access-administration/proposal.md) lo asignaba a este cambio. Recomendación: separarlo, porque añade dependencias, descarga navegadores y modifica el CI. Hasta entonces se comprueban a mano el teclado, el ancho de pantalla, la igualdad del 404 y el botón Atrás tras cerrar sesión. Ver el [motivo](design.md#7-pruebas-y-playwright).
3. **Mostrar en el marco el correo** de la persona que ha iniciado sesión. Permite ver con qué cuenta se generó la pantalla, aunque no avisa si otra pestaña cambia de usuario. Recomendación: sí. Ver el [detalle](design.md#5-persona-en-el-marco).
4. **Implementación de la propuesta completa.**
