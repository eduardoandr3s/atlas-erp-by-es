# Design

## Context

El repositorio ya contiene documentación y OpenSpec. No hay manifiesto de paquetes, código web ni pruebas ejecutables. Aplican [ADR 0001](../../../../docs/adr/0001-modular-monolith.md) y [ADR 0002](../../../../docs/adr/0002-technology-stack.md).

## Goals / Non-Goals

Reproducir la primera ejecución local y verificar un artefacto de producción sin publicarlo. Evitar rutas de negocio, persistencia, autenticación, secretos y componentes sin uso. Sin datos ni mutaciones empresariales, RLS, auditoría transaccional y concurrencia quedan para cambios posteriores.

## Decisions

- **Inicialización controlada.** Configurar en la raíz y colocar layout, estilos y página en `src/app`. Un generador en un directorio vacío facilita comparar los valores por defecto, pero copiar la plantilla completa podría sobrescribir README o crear otra raíz Git. Mantener el monolito sin paquetes internos ni capas vacías.
- **Entorno propuesto.** npm ya está disponible y evita exigir otro gestor. Usar una única versión documentada de Node compatible y mantenida, declarar la versión de npm y confirmar `package-lock.json`. Contrastar versiones estables y dependencias pares al aplicar con la [guía de instalación de Next.js](https://nextjs.org/docs/app/getting-started/installation). No fijar versiones por intuición.
- **Dependencias mínimas.** Next.js, React y React DOM para renderizado. TypeScript y tipos para validación estática, ESLint y configuración de Next para análisis y Tailwind con el adaptador de compilación compatible para estilos. Justificar cualquier paquete adicional. Posponer shadcn/ui hasta el primer componente que lo necesite.
- **Verificación.** Proponer scripts npm `dev`, `lint`, `typecheck`, `build`, `start` y `test`. Una prueba con el ejecutor integrado de Node y HTTP verifica la respuesta del servidor compilado sin añadir un navegador a esta entrega. Complementar con inspección visual manual. Vitest y Playwright entrarán al abordar reglas e interacciones. Acordar estas elecciones con el propietario antes de aplicar.

## Risks / Trade-offs

- Dependencias vulnerables o incompatibles → revisar procedencia, versiones y análisis de dependencias antes de aceptar. Aplicar los bloqueos de AGENTS.md.
- Servidor visible en la red o recursos remotos al compilar → escuchar en la interfaz local de bucle y usar fuentes y recursos locales. Verificar sin variables privadas.
- Pruebas que dejan procesos abiertos → usar puerto aislado, espera acotada y cierre garantizado incluso al fallar. HTTP no acredita diseño responsive por sí solo.
- Cambios sensibles sobrevenidos → detener la ampliación y solicitar aprobación y revisión de seguridad previa según AGENTS.md.

## Migration Plan

Comparar el inventario antes y después de inicializar. Validar en una copia limpia sin copiar secretos. Para revertir, retirar solo los archivos de arranque introducidos y restaurar las secciones documentales afectadas con autorización. No hay datos que migrar.
