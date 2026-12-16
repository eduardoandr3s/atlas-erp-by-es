# Atlas ERP

Proyecto formativo de un grupo industrial ficticio que vende, alquila, instala y mantiene maquinaria y ascensores en España y Chile.

**Estado actual · Primera aplicación local.** La página inicial en español muestra el estado del proyecto. Funciona sin credenciales ni servicios de negocio. La base de datos, la autenticación, los módulos empresariales y la integración continua siguen pendientes. Ver [fundamentos](openspec/specs/project-foundation/spec.md) y [criterios de arranque](openspec/specs/local-web-app/spec.md).

## Arranque desde una copia limpia

Usa Node.js 24.22.1 (indicado en `.nvmrc`) y npm 11.19.1. Comprueba con `node -v` y `npm -v`. Desde la raíz, con acceso al registro de npm para la instalación inicial, ejecuta

```sh
npm ci
npm run dev
```

Abre <http://127.0.0.1:3100> y comprueba que aparece Atlas ERP. Ambos servidores escuchan solo en la interfaz local. Para probar otro puerto añade `-- -p 3101`. Detén el servidor con Ctrl+C antes de seguir.

## Validación local

```sh
npm run lint
npm run typecheck
npm run build
npm test
```

La comprobación de tipos genera primero los tipos de rutas de Next.js. La prueba de humo requiere una compilación actualizada. Arranca el servidor de producción en un puerto efímero, comprueba la respuesta HTTP y lo cierra. Para revisar manualmente la compilación, ejecuta `npm run start` y abre la misma dirección local. No se publica nada.

Si npm ci detecta discrepancias, revisa el manifiesto y el bloqueo juntos. No omitas los controles de dependencias. Consulta [versiones y limitaciones](docs/ARCHITECTURE.md#primer-arranque-local).

## Rutas de lectura

| Objetivo | Punto de entrada |
|---|---|
| Entender el negocio y localizar los once ADR | [Proyecto y matriz de decisiones](docs/PROJECT.md#decisiones) |
| Seguir un alta de cliente | [Arquitectura y herramientas previstas](docs/ARCHITECTURE.md) |
| Comprobar relaciones e integridad | [Modelo conceptual](docs/DATABASE.md) y [reglas de negocio](docs/BUSINESS_RULES.md) |
| Evaluar un acceso entre delegaciones | [Seguridad y auditoría](docs/SECURITY.md) |
| Planificar una entrega | [Hoja de ruta](docs/ROADMAP.md) y [criterios de revisión](AGENTS.md) |

## Trabajar con las propuestas

Con OpenSpec CLI disponible, estas consultas permiten revisar la planificación desde la raíz.

```sh
openspec list --json
openspec validate project-foundation --type spec --strict
openspec validate add-customer-management --strict
```

La validación comprueba los artefactos de planificación. El comportamiento de los módulos se demostrará con pruebas cuando se implementen.

Partir de `main` en una rama por cambio. Consultar las especificaciones, presentar la propuesta y obtener aprobación del propietario antes de implementar. Seguir las [revisiones y controles](docs/ROADMAP.md#calidad) y presentar evidencias para la aprobación final. El archivo, los commits, la publicación, la integración y los despliegues requieren autorización.
