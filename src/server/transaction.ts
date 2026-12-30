// Núcleo del adaptador transaccional, independiente de pg para poder probarlo con un cliente simulado.
// Ver openspec/changes/archive/2026-12-21-add-authenticated-session/design.md, «Adaptador transaccional».
import { assertAllowedStatement } from "./sql-guard.ts";

export type SqlResult = { rows: Record<string, unknown>[] };

// Las consultas de una operación se envían en modo extendido: pg usaría el protocolo simple, que admite varias
// sentencias, con un array de parámetros vacío (SR-R-03).
export type ExtendedQuery = { text: string; values: unknown[]; queryMode: "extended" };

export interface SqlClient {
  query(text: string | ExtendedQuery, params?: unknown[]): Promise<SqlResult>;
}

// Lo único que recibe una operación: consultas parametrizadas de una sola sentencia.
export interface Queryable {
  query<Row extends Record<string, unknown>>(text: string, params: unknown[]): Promise<Row[]>;
}

export type TransactionContext = {
  readonly userId: string;
  readonly companyId: string | null;
  // Identificador que proxy.ts fija en la petición, para los eventos de auditoría. Sin él queda vacío.
  readonly correlationId?: string;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const setContextSql =
  "select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', '', true), set_config('app.company_id', $2, true), set_config('app.correlation_id', $3, true)";

// Ejecuta work en una transacción con el contexto fijado. Devuelve si la conexión sigue sana para volver al
// pool: una conexión que no pudo revertirse o restablecerse se destruye.
export async function runInContext<T>(
  client: SqlClient,
  context: TransactionContext,
  work: (db: Queryable) => Promise<T>,
): Promise<{ result: T; healthy: boolean } | { error: unknown; healthy: boolean }> {
  if (!uuidPattern.test(context.userId)) return { error: new Error("Usuario no válido."), healthy: true };
  if (context.companyId !== null && !uuidPattern.test(context.companyId)) {
    return { error: new Error("Sociedad no válida."), healthy: true };
  }

  let healthy = true;
  let open = false;
  let outcome: { result: T } | { error: unknown };
  let closed = false;
  const db: Queryable = {
    async query<Row extends Record<string, unknown>>(text: string, params: unknown[]) {
      if (closed) throw new Error("La transacción ya terminó.");
      if (!Array.isArray(params)) throw new Error("Las consultas exigen un array de parámetros.");
      assertAllowedStatement(text);
      const { rows } = await client.query({ text, values: params, queryMode: "extended" });
      return rows as Row[];
    },
  };

  try {
    await client.query("begin isolation level read committed");
    open = true;
    await client.query("set local role authenticated");
    await client.query(setContextSql, [
      JSON.stringify({ sub: context.userId, role: "authenticated" }),
      context.companyId ?? "",
      uuidPattern.test(context.correlationId ?? "") ? context.correlationId : "",
    ]);
    const result = await work(db);
    closed = true;
    const { rows } = await client.query("select current_user::text as role", []);
    if (rows[0]?.role !== "authenticated") throw new Error("El contexto de la transacción cambió.");
    await client.query("commit");
    open = false;
    outcome = { result };
  } catch (error) {
    closed = true;
    if (open) {
      try {
        await client.query("rollback");
      } catch {
        healthy = false;
      }
    }
    outcome = { error };
  }

  // RESET ALL no restablece el rol de sesión: RESET ROLE es imprescindible (SR-R-03).
  if (healthy) {
    try {
      await client.query("reset all");
      await client.query("reset role");
    } catch {
      healthy = false;
    }
  }
  // Una confirmación ya hecha se devuelve aunque la conexión deba destruirse: repetirla duplicaría efectos.
  return "error" in outcome ? { error: outcome.error, healthy } : { result: outcome.result, healthy };
}
