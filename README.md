# Atlas ERP

Proyecto formativo de un grupo industrial ficticio que vende, alquila, instala y mantiene maquinaria y ascensores en España y Chile.

**Estado actual · Fundamentos documentales aprobados.** Consulta la [especificación vigente](openspec/specs/project-foundation/spec.md). El repositorio contiene las guías, decisiones de arquitectura, instrucciones de agentes y propuestas OpenSpec. La aplicación, la base de datos, el entorno local y la integración continua están pendientes. Todavía no hay servidor que arrancar ni pruebas de aplicación disponibles.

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
