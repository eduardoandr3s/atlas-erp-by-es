import "server-only";

import { Pool, type QueryConfig } from "pg";

import { getConfig } from "./config.ts";
import type { ValidatedSession } from "./session-types.ts";
import { runInContext, type Queryable, type SqlClient } from "./transaction.ts";

let pool: Pool | undefined;
let poolUrl: string | undefined;

function poolSize(): number {
  const value = Number(process.env.ATLAS_DATABASE_POOL_MAX ?? "5");
  return Number.isInteger(value) && value >= 1 && value <= 20 ? value : 5;
}

function getPool(url: string): Pool {
  if (!pool || poolUrl !== url) {
    pool = new Pool({
      connectionString: url,
      max: poolSize(),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      application_name: "atlas-erp",
    });
    poolUrl = url;
    // Sin este manejador, la caída de una conexión inactiva terminaría el proceso.
    pool.on("error", (error: Error & { code?: string }) => {
      console.error(JSON.stringify({ type: "database", event: "pool.error", code: error.code ?? "unknown" }));
    });
  }
  return pool;
}

export class DatabaseUnavailableError extends Error {
  constructor() {
    super("La base de datos no está configurada.");
  }
}

// Ejecuta work en una transacción corta con la identidad validada y la sociedad propuesta. Las políticas RLS
// deciden qué ve; la sociedad se comprueba con private.active_membership_id() en quien la use.
export async function withContext<T>(
  session: ValidatedSession,
  companyId: string | null,
  work: (db: Queryable) => Promise<T>,
  correlationId?: string,
): Promise<T> {
  const config = getConfig();
  if (!config) throw new DatabaseUnavailableError();
  const client = await getPool(config.databaseUrl).connect();
  const sqlClient: SqlClient = {
    // queryMode existe en pg 8.23 aunque @types/pg no lo declare.
    query: (query, params) => (typeof query === "string" ? client.query(query, params) : client.query(query as QueryConfig)),
  };
  const outcome = await runInContext(sqlClient, { userId: session.userId, companyId, correlationId }, work);
  // Una conexión que no pudo revertirse o restablecerse se destruye en lugar de volver al pool.
  client.release(outcome.healthy ? undefined : true);
  if ("error" in outcome) throw outcome.error;
  return outcome.result;
}
