# contextual-navigation Specification

## Purpose
Permitir que cada persona sepa siempre con qué identidad y en qué sociedad trabaja, y que encuentre solo las pantallas que sus permisos vigentes le permiten abrir, sin que el menú sustituya a la autorización del servidor.

## Requirements

### Requirement: Marco común de las pantallas de sociedad
Toda pantalla que trabaje en una sociedad SHALL mostrar un marco común con el nombre de la sociedad activa, la persona que ha iniciado sesión, el menú, el cambio de sociedad y el cierre de sesión. El marco y el contenido SHALL obtenerse en la misma transacción, con la misma sociedad validada. Si la sociedad propuesta falta o no es válida, SHALL NOT mostrarse el marco ni ningún dato de ella, y SHALL prevalecer el tratamiento vigente de la sociedad no válida. Las respuestas SHALL NOT almacenarse en caché.

#### Scenario: Marco en cada pantalla
- **WHEN** Bruno abre el área de trabajo y la administración de accesos con Atlas ES activa
- **THEN** ambas muestran el mismo marco con Atlas ES, su propio correo, el menú, el enlace para cambiar de sociedad y el cierre de sesión

#### Scenario: Cambio de sociedad
- **WHEN** Bruno cambia de Atlas ES a Atlas CL
- **THEN** el marco, el menú y el contenido de la siguiente pantalla son de Atlas CL, sin ningún dato de Atlas ES

#### Scenario: Sociedad ajena
- **WHEN** Ana manipula la cookie para indicar Atlas CL y abre cualquier pantalla de sociedad
- **THEN** no recibe el marco ni el nombre de Atlas CL, la cookie se descarta y se le pide elegir sociedad

#### Scenario: Identidad mostrada
- **WHEN** Ana y Bruno alternan peticiones que comparten la misma conexión a la base
- **THEN** cada uno ve solo su propio correo y su sociedad

#### Scenario: Membresía revocada con la pantalla abierta
- **WHEN** se revoca la membresía en Atlas ES de una persona que tiene abierta la administración de accesos y sigue un enlace del menú
- **THEN** no recibe el marco ni datos de Atlas ES y se le pide elegir sociedad

#### Scenario: Atrás tras cerrar sesión
- **WHEN** Bruno cierra la sesión y pulsa el botón Atrás del navegador
- **THEN** no vuelve a ver el marco ni el contenido de la pantalla anterior

#### Scenario: Nombres con marcado
- **WHEN** el nombre de la sociedad contiene marcado HTML
- **THEN** el marco lo muestra como texto

### Requirement: Menú según permisos efectivos
El menú SHALL ofrecer exactamente las pantallas de menú que la persona puede abrir en la sociedad activa, según sus permisos efectivos evaluados en la base al generar la pantalla. Una pantalla que exija un permiso de delegación SHALL aparecer si se tiene en al menos una delegación autorizada. El menú SHALL señalar la pantalla actual y SHALL NOT anunciar pantallas inexistentes ni denegadas.

#### Scenario: Menú de quien administra
- **WHEN** Bruno abre una pantalla con Atlas ES activa
- **THEN** el menú ofrece «Área de trabajo» y «Accesos», y ambos enlaces responden con su pantalla

#### Scenario: Menú sin permisos
- **WHEN** Ana abre el área de trabajo con Atlas ES activa, o Bruno con Atlas CL activa
- **THEN** el menú solo ofrece «Área de trabajo» y la respuesta no menciona la administración de accesos

#### Scenario: Permiso retirado con la pantalla abierta
- **WHEN** se retira a una persona el rol con `access.manage` mientras tiene abierta una pantalla con «Accesos» en el menú
- **THEN** ese enlace le responde 404 sin datos y la siguiente pantalla ya no lo ofrece

#### Scenario: Permiso concedido
- **WHEN** se asigna a Ana, para toda la sociedad, un rol con `access.manage` en Atlas ES
- **THEN** su siguiente pantalla ofrece «Accesos» sin volver a iniciar sesión

#### Scenario: Pantalla actual
- **WHEN** Bruno abre la administración de accesos
- **THEN** el menú señala «Accesos» como pantalla actual, también para un lector de pantalla

### Requirement: El menú no autoriza
Cada pantalla de sociedad SHALL declarar de forma expresa el permiso que exige, o que no exige ninguno. En cada petición, el servidor SHALL validar la sesión, la membresía y ese permiso antes de consultar los datos de la pantalla, con independencia de lo que mostrara el menú. Si falta el permiso, SHALL responder como una ruta inexistente y registrar la denegación. El menú SHALL derivarse de esas declaraciones y SHALL NOT servir como prueba de autorización ante una pantalla ni ante un manejador.

#### Scenario: Acceso directo
- **WHEN** Ana abre `/access` escribiendo la dirección, sin que el menú se la ofrezca
- **THEN** recibe un 404 sin datos y el registro de seguridad contiene la denegación

#### Scenario: Correspondencia entre menú y acceso
- **WHEN** Bruno con Atlas ES activa, Bruno con Atlas CL activa y Ana con Atlas ES activa abren `/access`
- **THEN** responde con la pantalla solo a Bruno en Atlas ES y con 404 a los demás, y el menú la ofrece exactamente en el mismo caso

#### Scenario: Rol limitado a una delegación
- **WHEN** Ana tiene un rol con `access.manage` asignado solo a Madrid
- **THEN** el menú no le ofrece «Accesos» y `/access` le responde 404

### Requirement: Elección de sociedad con contexto
La pantalla de elección de sociedad SHALL mostrar la persona que ha iniciado sesión y el cierre de sesión, sin el menú. SHALL señalar la sociedad actual solo si figura entre las propias y SHALL permitir continuar en ella.

#### Scenario: Volver sin cambiar
- **WHEN** Bruno, con Atlas ES activa, abre la elección de sociedad
- **THEN** Atlas ES aparece señalada como actual y puede continuar en ella, y Atlas CL aparece como alternativa

#### Scenario: Sociedad actual no válida
- **WHEN** Ana abre la elección de sociedad con una cookie que indica Atlas CL o un valor mal formado
- **THEN** ninguna sociedad aparece como actual y la respuesta no contiene Atlas CL

#### Scenario: Sin sociedades
- **WHEN** Diego, sin membresías, inicia sesión
- **THEN** ve que no tiene acceso a ninguna sociedad y puede cerrar sesión, sin menú

### Requirement: Página no encontrada común
En una navegación normal del navegador, la aplicación SHALL responder 404 y mostrar la misma página en español, con el mismo título, a una ruta inexistente y a cualquier pantalla sin permiso. La página SHALL ofrecer enlaces fijos para continuar. Ninguna variante de la respuesta SHALL contener el marco ni datos de la sesión, de la sociedad o de la pantalla denegada, incluido su título. La igualdad se refiere a la página visible y no pretende ocultar que una pantalla existe.

#### Scenario: Misma página en ambos casos
- **WHEN** Ana abre en un navegador `/access` y después una ruta inexistente
- **THEN** ve en ambas el mismo título, el mismo texto y los mismos enlaces

#### Scenario: Carga interna de una pantalla denegada
- **WHEN** Ana pide `/access` con la cabecera que usa Next.js para la carga interna de una página
- **THEN** la respuesta no contiene correos, sociedades, miembros, el marco ni un título propio de la pantalla

#### Scenario: Otra sociedad activa
- **WHEN** Bruno, con Atlas CL activa, sigue el enlace «Accesos» de una pantalla que abrió en Atlas ES
- **THEN** recibe esa página, que le indica que quizá no tenga acceso con la sociedad activa y le permite cambiar de sociedad

#### Scenario: Sin sesión
- **WHEN** alguien sin sesión abre una ruta inexistente y sigue un enlace de la página
- **THEN** llega al inicio de sesión sin recibir datos

### Requirement: Entrada desde la portada
La portada SHALL ofrecer un enlace para entrar en la aplicación, sin leer la sesión ni necesitar servicios.

#### Scenario: Con y sin sesión
- **WHEN** se sigue el enlace de la portada sin sesión, con sesión y sin sociedad, y con sesión y sociedad activa
- **THEN** se llega al inicio de sesión, a la elección de sociedad y al área de trabajo, respectivamente

#### Scenario: Entorno sin servicios
- **WHEN** se sigue el enlace en un entorno sin configuración de sesión
- **THEN** la pantalla de inicio de sesión informa de que no está disponible

### Requirement: Navegación accesible
El marco SHALL poder usarse solo con el teclado, con foco visible y un enlace inicial para saltar al contenido, SHALL identificar el menú y el contenido principal para las ayudas técnicas y SHALL leerse sin desplazamiento horizontal desde 320 píxeles de ancho. El menú, el cambio de sociedad y el cierre de sesión SHALL funcionar sin JavaScript en el navegador.

#### Scenario: Teclado
- **WHEN** se recorre una pantalla de sociedad con el tabulador
- **THEN** el primer control permite saltar al contenido, y cada enlace y botón del marco recibe el foco de forma visible y en el orden en que se lee

#### Scenario: Pantalla estrecha y textos largos
- **WHEN** se abre una pantalla de sociedad a 320 y a 1280 píxeles de ancho con un nombre de sociedad y un correo largos
- **THEN** el marco se lee completo, sin desplazamiento horizontal ni textos superpuestos

#### Scenario: Sin JavaScript
- **WHEN** se abre el área de trabajo sin ejecutar JavaScript
- **THEN** la respuesta contiene el marco completo, y sus enlaces y formularios funcionan
