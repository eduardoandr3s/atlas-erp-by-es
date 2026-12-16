# Arquitectura objetivo

Un único despliegue reúne módulos con límites de escritura explícitos. El dominio expresa reglas de negocio sin depender de React o Supabase. Los casos de uso coordinan operaciones y solicitan persistencia mediante adaptadores. La presentación recoge datos y comunica resultados. Crear abstracciones cuando exista una frontera real de negocio o de infraestructura, evitando replicar cada tabla en todas las capas.

## Recorrido del alta

1. **Presentación.** En Next.js App Router, un formulario React recoge el tercero y la delegación principal. React Hook Form y Zod ofrecen validación inmediata en español. Cambiar de sociedad descarta selecciones y respuestas pendientes.
2. **Entrada en servidor.** Una acción o ruta valida de nuevo con Zod los campos permitidos. Resuelve la sesión de Supabase Auth y comprueba la sociedad y delegación solicitadas contra la membresía vigente. La interfaz nunca asigna el actor ni autoriza la operación.
3. **Aplicación.** El caso de uso exige los permisos de cada acción. Pide al dominio de terceros localizar una identidad accesible o crearla, y al de clientes abrir el perfil y establecer la principal. Un conflicto con una identidad oculta recibe respuesta genérica.
4. **Dominio.** Terceros controla identidad, direcciones y contactos. Clientes controla estado, instalaciones y asignaciones. Si se aporta un identificador, terceros aplica la regla del país emisor. Los módulos futuros consumirán estas operaciones sin escribir directamente en tablas ajenas.
5. **Persistencia.** El adaptador PostgreSQL ejecuta una transacción con contexto autorizado, RLS y restricciones. La escritura de auditoría participa en la misma confirmación. Ante fallo se aplica el [contrato de consistencia](DATABASE.md#consistencia).
6. **Respuesta.** Devolver solo campos autorizados. Tras confirmar, refrescar la cartera del contexto vigente. Evitar caché compartida de información privada.

## Herramientas previstas

| Área | Elección y límite |
|---|---|
| Lenguaje | TypeScript estricto. Código e identificadores en inglés. Validación en ejecución para todas las entradas externas. |
| Interfaz | Tailwind CSS y shadcn/ui para componentes adaptables, teclado, foco y ambos temas. TanStack Table para consultas paginadas. Recharts para futuros informes ya filtrados en servidor. |
| Datos | Supabase Auth para identidad, PostgreSQL para datos relacionales y RLS para aislamiento. Supabase Storage para archivos futuros con políticas propias. |
| Entrega | Docker para reproducir el entorno local, Vitest para reglas, Playwright para recorridos, GitHub Actions para controles y Vercel como destino previsto sujeto a autorización. |
| Asistencia futura | OpenAI API detrás de los [límites de Atlas AI](SECURITY.md#atlas-ai). |

Al preparar el entorno, verificar versiones estables compatibles, documentar cada dependencia adicional y justificar su coste de mantenimiento. Las decisiones [0001](adr/0001-modular-monolith.md) y [0002](adr/0002-technology-stack.md) explican los compromisos.
