import { checkStartup } from "./config-rules.ts";

// Termina el proceso si la configuración del entorno no es admisible. Solo en el runtime de Node.
export function enforceStartup(): void {
  try {
    checkStartup(process.env);
  } catch (error) {
    console.error(`Atlas ERP no arranca: ${(error as Error).message}`);
    process.exit(1);
  }
}
