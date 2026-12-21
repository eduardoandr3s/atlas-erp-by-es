// Comprobación de arranque: la aplicación no arranca con secretos ajenos ni fuera del bucle local sin las
// condiciones previas al despliegue. Sin configuración arranca igualmente y las rutas protegidas fallan cerradas.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { enforceStartup } = await import("./server/startup.ts");
    enforceStartup();
  }
}
