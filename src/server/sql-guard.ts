// Filtro de las sentencias que una operación puede ejecutar dentro de withContext. Es una ayuda, no la
// frontera: la frontera es el protocolo extendido de pg (una sola sentencia por llamada, porque siempre se
// envían parámetros) y que el adaptador fija y comprueba el contexto (SR-D-07, SR-R-03).

const forbiddenStart =
  /^\s*(begin|start|commit|end|rollback|abort|savepoint|release|prepare|set|reset|discard|do|copy|listen|notify|unlisten|lock|call|grant|revoke|alter|create|drop|truncate|vacuum|analyze|load)\b/i;

export function assertAllowedStatement(text: string): void {
  if (typeof text !== "string" || text.trim() === "") throw new Error("Sentencia vacía.");
  if (text.includes(";")) throw new Error("Solo se admite una sentencia sin punto y coma.");
  if (text.includes("--") || text.includes("/*")) throw new Error("No se admiten comentarios en las sentencias.");
  if (forbiddenStart.test(text)) throw new Error("Sentencia de control de transacción o de sesión no permitida.");
  if (/\bset_config\b|\bcurrent_setting\b|\bpg_catalog\s*\.\s*set_config\b/i.test(text)) {
    throw new Error("Los ajustes de sesión solo los fija el adaptador.");
  }
}
