# Design

## Context

D01–D13 de `initialize-project-foundation` orientan este MVP inicial de clientes (D13). La plataforma y la aplicación siguen pendientes. Los nombres de permisos y mecanismos físicos son propuestas técnicas sujetas a revisión.

## Goals / Non-Goals

Mantener una identidad por tercero y sociedad, con perfiles independientes y colaboración controlada entre delegaciones. El módulo prepara la relación con equipos y presupuestos futuros. Se excluyen gestión de proveedores, restricciones financieras, jerarquías de instalaciones y verificación oficial de contribuyentes.

## Decisions

### Dominio y flujo

El dominio `business-partners` controla identidad, direcciones y contactos. `customers` controla perfil, asignaciones e instalaciones y consume las operaciones del primero. El alta compuesta usa una transacción local. Así se evita duplicar datos entre ventas y compras. El coste es que editar identidad compartida exige un permiso independiente.

En el monolito modular, las rutas App Router delegarán en casos de uso de ambos dominios. Las reglas de identidad recaen en terceros y las de estado comercial en clientes. Un adaptador Supabase ejecutará consultas y comandos transaccionales. Concentrarlo en componentes React duplicaría reglas en futuros selectores de presupuestos. Usar Zod en servidor y formularios con React Hook Form, shadcn/ui y TanStack Table. Renderizar texto escapado, parametrizar filtros y permitir solo columnas de ordenación conocidas. Evitar caché compartida de datos privados.


### Propiedad y relaciones

| Entidad propuesta | Responsabilidad e integridad |
|---|---|
| business_partners | UUID, sociedad, persona física o jurídica, nombre legal y comercial, país fiscal, giro y versión |
| partner_tax_identifiers | Tercero, país emisor, tipo, valor canónico textual y principal. Unicidad por sociedad, país, tipo y valor incluso tras archivar |
| partner_addresses | Tercero, tipo, líneas, país, localidad, municipio o comuna, provincia o región, código postal textual. Una predeterminada como máximo por tipo |
| partner_contacts | Tercero, nombre, cargo, correo, teléfono y marca de principal. Distinguir uso común de uso exclusivo por instalación |
| customers | Un perfil por tercero, código único por sociedad, estado, observaciones, versión y metadatos de creación, cambio y archivo |
| customer_branches | Asignación única por sociedad, cliente y delegación. Una principal obligatoria y adicionales opcionales |
| customer_sites | Cliente, código único por sociedad, nombre, dirección, delegación responsable asignada al cliente, estado y versión |
| site_contacts | Relación N:M de instalación y contacto del mismo tercero, función y como máximo un principal por instalación |

Usar claves compuestas con sociedad y, según la relación, tercero y cliente. Cada instalación activa exige asignación vigente. Mantener historial de asignaciones retiradas sin que concedan acceso. Un índice único parcial limita a una principal y una comprobación diferida al cierre de transacción garantiza su existencia. Serializar cambios de asignación por cliente, validar origen y destino, y resolver instalaciones activas antes de retirar una delegación. Varias delegaciones pueden prestar servicio sin duplicar la ficha.

### Autorización

Con Supabase Auth revalidar sesión, sociedad seleccionada y membresía activa por operación. Exigir permiso efectivo en el contexto de la operación y coincidencia con una asignación vigente del cliente. Evitar combinar un permiso de una delegación con el acceso a otra. La principal no concede privilegios implícitos. Para instalaciones exigir además autorización en su delegación responsable. Una identidad común no habilita consultar el perfil proveedor.

| Ámbito | Permisos propuestos |
|---|---|
| Terceros | partners.read, partners.create, partners.update y partners.tax.read/update para datos fiscales |
| Perfil | customers.read, create, update, activate, archive y restore bajo el mismo prefijo |
| Delegaciones | customers.branches.read, assign, remove y change_primary |
| Contactos y direcciones | partners.contacts y partners.addresses con permisos por operación. Exigir permiso fiscal para el domicilio fiscal |
| Instalaciones | customers.sites.read, create, update, archive, restore y reassign |
| Historial | customers.audit.read dentro del ámbito del evento |

Los comandos compuestos exigen todos los permisos aplicables. Derivar actor y contexto en servidor. Aplicar RLS a tablas y enlaces con comprobaciones de lectura y escritura, sin service role ni BYPASSRLS para operaciones ordinarias. Restringir escrituras directas y cambios de campos protegidos. Filtrar antes de contar o paginar. Consultar contactos y direcciones exclusivos solo mediante instalaciones visibles, incluso desde el tercero. Invalidar selecciones y respuestas pendientes al cambiar sociedad. Indexar membresías y asignaciones por sociedad, delegación y cliente.

### Ciclo de vida y auditoría

Alta comercial como potencial, activación autorizada y archivo de potenciales o activos. Proponemos restaurar el estado previo. Las instalaciones se archivan y reactivan por separado. Bloquear modificaciones ordinarias de fichas archivadas. Dejar para futuros cambios la activación automática al aceptar presupuestos, las condiciones de archivo ante contratos vigentes y los bloqueos comerciales.

La aplicación aporta motivo, solicitud y correlación. PostgreSQL persiste un único evento por acción con sociedad, ámbito, actor e instante UTC junto con el cambio. Conservar valores anteriores y posteriores solo para campos justificados como estado o asignación. Para datos personales registrar nombres de campos. Proteger los eventos contra edición ordinaria y registrar denegaciones relevantes por vía independiente de la transacción fallida.

### Reglas territoriales y consistencia

Normalizar solo separadores admitidos, preservar ceros significativos y comprobar el control según el tipo. Para España cubrir DNI, NIE, NIF especiales K/L/M y entidades. Para Chile usar módulo 11 con K en mayúscula. Referencias de diseño en la [AEAT sobre personas físicas](https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/anexos/anexo-01-solicitud-nif-documentacion-aportar/modelos-utilizar-documentacion-aportar/personas-fisicas.html) y el [SII](https://www.sii.cl/factura_electronica/Webservice_Registro_Reclamo_DTE_V1.1.pdf). El país de la dirección es independiente. Cada operación determinará la documentación exigible. La futura facturación simulada conservará la identidad al emitir.

Permitir alta sin identificador y exigirlo al requerirlo la operación. Separar país fiscal, ubicación de servicio y configuración de la sociedad. Guardar ficha, relaciones y evento en una transacción PostgreSQL. Comparar e incrementar la versión del agregado afectado incluso al editar hijos. Registrar clave de idempotencia por sociedad, ámbito autorizado, actor y operación con huella de la petición. Revalidar acceso antes de devolver un resultado previo y rechazar la reutilización con contenido distinto. Una comprobación previa de duplicados por sí sola fallaría ante altas simultáneas.

## Risks / Trade-offs

- Inferencia de existencia por colisión fiscal → mensaje genérico, límites de frecuencia y auditoría de intentos sin identificadores. Persiste una señal indirecta por el rechazo.
- Fuga entre solicitudes en conexiones reutilizadas → contexto transaccional, denegación sin contexto y pruebas alternando usuarios sobre la misma conexión.
- Exposición de datos personales → minimizar campos visibles, excluir valores de logs y acordar conservación antes de usar datos operativos. Usar exclusivamente datos ficticios.
- Una ficha sin identificación puede duplicarse por nombre → admitir homónimos y evitar fusiones automáticas.

## Migration Plan

Tras aprobar las bases y revisar seguridad, aplicar migraciones aditivas en Supabase local con restricciones, RLS y permisos antes de habilitar rutas. Validar con dos sociedades y varias delegaciones. Ante fallos, retirar las rutas y revocar acceso al módulo conservando tablas y auditoría. Cualquier despliegue o retirada destructiva requerirá autorización independiente.
