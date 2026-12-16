# Proposal

## Why

El grupo industrial de España y Chile necesita identificar al tercero que contrata ventas, alquileres, instalaciones y mantenimiento. Una misma sociedad puede atenderlo desde varias delegaciones sin duplicar su identidad ni exponer instalaciones ajenas.

## What Changes

- Compartir identidad, identificadores fiscales, direcciones y contactos mediante `business_partners`. Mantener independientes los perfiles de cliente y proveedor.
- Gestionar clientes potenciales, activos y archivados, con código comercial, observaciones y fiscalidad progresiva. Validar NIF y RUT cuando se informen.
- Asignar una delegación principal y cero o más adicionales. Gestionar instalaciones con código, dirección, contactos y delegación responsable.
- Ofrecer tabla y ficha accesibles en español con búsqueda, filtros, ordenación, paginación y formularios validados.
- Aplicar RBAC configurable, contexto empresarial, RLS y auditoría híbrida de negocio y seguridad.
- Dejar para otros cambios la gestión completa de proveedores, restricciones comerciales, presupuestos, equipos, órdenes, alquileres, facturación simulada, cobros, IA, CRM, importación, exportación e integración tributaria.

## Capabilities

### New Capabilities

- `customer-management` — MVP inicial de clientes para el sector industrial (D13), con terceros, perfiles de cliente, contactos, direcciones, delegaciones, instalaciones, seguridad y auditoría.

### Modified Capabilities

## Impact

El alcance sigue D01–D13 de `initialize-project-foundation`. Depende de la documentación y de una plataforma operativa con sesión, sociedades, delegaciones, membresías, autorización, auditoría e interfaz base. La propuesta documental no instala esa plataforma. El MVP industrial completo integrará esta cartera con el flujo de presupuesto a cobro mediante cambios posteriores.

Afectará a los dominios de terceros y clientes del monolito, rutas de Next.js, persistencia PostgreSQL, políticas RLS y pruebas. Los futuros presupuestos podrán seleccionar potenciales y activos del ámbito permitido. Sin dependencias adicionales previstas.
