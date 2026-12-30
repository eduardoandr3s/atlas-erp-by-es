import assert from "node:assert/strict";
import test from "node:test";

import { assertAllowedStatement } from "../../src/server/sql-guard.ts";
import { runInContext, setContextSql, type SqlClient } from "../../src/server/transaction.ts";

const ana = "00000000-0000-4000-8000-00000000000a";
const company = "00000000-0000-4000-8000-0000000000e5";

function fakeClient({ role = "authenticated", failOn }: { role?: string; failOn?: string[] } = {}) {
  const log: { text: string; params?: unknown[]; extended: boolean }[] = [];
  const client: SqlClient = {
    async query(query, values) {
      const text = typeof query === "string" ? query : query.text;
      const params = typeof query === "string" ? values : query.values;
      if (typeof query !== "string") assert.equal(query.queryMode, "extended");
      log.push({ text, params, extended: typeof query !== "string" });
      if (failOn?.includes(text)) throw new Error(`fallo en ${text}`);
      if (text.startsWith("select current_user")) return { rows: [{ role }] };
      return { rows: [{ value: 1 }] };
    },
  };
  return { client, log };
}

test("fija rol y contexto locales al inicio y restablece la conexión al terminar", async () => {
  const { client, log } = fakeClient();
  const outcome = await runInContext(client, { userId: ana, companyId: company }, (db) => db.query("select 1 as value", []));
  assert.deepEqual(outcome, { result: [{ value: 1 }], healthy: true });
  assert.deepEqual(
    log.map((entry) => entry.text),
    [
      "begin isolation level read committed",
      "set local role authenticated",
      setContextSql,
      "select 1 as value",
      "select current_user::text as role",
      "commit",
      "reset all",
      "reset role",
    ],
  );
  assert.deepEqual(log[2].params, [JSON.stringify({ sub: ana, role: "authenticated" }), company, ""]);
  assert.match(setContextSql, /'request\.jwt\.claims', \$1, true\)/);
  assert.match(setContextSql, /'request\.jwt\.claim\.sub', '', true\)/);
  assert.match(setContextSql, /'app\.company_id', \$2, true\)/);
  assert.match(setContextSql, /'app\.correlation_id', \$3, true\)/);
});

test("sin sociedad fija app.company_id vacío", async () => {
  const { client, log } = fakeClient();
  await runInContext(client, { userId: ana, companyId: null }, async () => null);
  assert.deepEqual(log[2].params?.[1], "");
});

test("fija la correlación de la petición y descarta la que no es un UUID", async () => {
  const correlationId = "00000000-0000-4000-8000-0000000000c1";
  for (const [given, expected] of [[correlationId, correlationId], ["x', true) --", ""], [undefined, ""]] as const) {
    const { client, log } = fakeClient();
    await runInContext(client, { userId: ana, companyId: company, correlationId: given }, async () => null);
    assert.equal(log[2].params?.[2], expected);
  }
});

test("rechaza usuario o sociedad que no son UUID sin abrir transacción", async () => {
  const { client, log } = fakeClient();
  const badUser = await runInContext(client, { userId: "ana", companyId: null }, async () => null);
  const badCompany = await runInContext(client, { userId: ana, companyId: "x' or 1=1" }, async () => null);
  assert.ok("error" in badUser && "error" in badCompany);
  assert.equal(log.length, 0);
});

test("revierte ante un error de la operación y deja la conexión limpia", async () => {
  const { client, log } = fakeClient();
  const outcome = await runInContext(client, { userId: ana, companyId: company }, async () => {
    throw new Error("fallo de negocio");
  });
  assert.ok("error" in outcome);
  assert.equal(outcome.healthy, true);
  assert.deepEqual(log.slice(-3).map((entry) => entry.text), ["rollback", "reset all", "reset role"]);
});

test("destruye la conexión si no puede revertir o restablecer", async () => {
  const rollbackFails = fakeClient({ failOn: ["rollback"] });
  const failed = await runInContext(rollbackFails.client, { userId: ana, companyId: null }, async () => {
    throw new Error("x");
  });
  assert.equal(failed.healthy, false);
  const resetFails = fakeClient({ failOn: ["reset role"] });
  const committed = await runInContext(resetFails.client, { userId: ana, companyId: null }, async () => "hecho");
  assert.deepEqual(committed, { result: "hecho", healthy: false });
});

test("revierte si el rol cambió durante la operación", async () => {
  const { client, log } = fakeClient({ role: "atlas_app" });
  const outcome = await runInContext(client, { userId: ana, companyId: null }, async () => "x");
  assert.ok("error" in outcome);
  assert.ok(!log.some((entry) => entry.text === "commit"));
  assert.ok(log.some((entry) => entry.text === "rollback"));
});

test("la operación no puede controlar la transacción ni los ajustes", async () => {
  for (const text of [
    "commit",
    "COMMIT",
    "  rollback",
    "set role postgres",
    "SET LOCAL app.company_id = 'x'",
    "reset all",
    "select 1; commit",
    "select pg_catalog.set_config('app.company_id', $1, false)",
    "select set_config('role', 'postgres', false)",
    "select 1 -- comentario",
    "do $$ begin end $$",
    "savepoint a",
    "discard all",
  ]) {
    assert.throws(() => assertAllowedStatement(text), Error, text);
    const { client } = fakeClient();
    const outcome = await runInContext(client, { userId: ana, companyId: null }, (db) => db.query(text, []));
    assert.ok("error" in outcome, text);
  }
  assert.doesNotThrow(() => assertAllowedStatement("select code from public.companies where id = $1"));
});

test("las consultas exigen un array de parámetros", async () => {
  const { client } = fakeClient();
  const outcome = await runInContext(client, { userId: ana, companyId: null }, (db) =>
    db.query("select 1", undefined as unknown as unknown[]),
  );
  assert.ok("error" in outcome);
});

test("la conexión no se puede usar después de terminar", async () => {
  const { client } = fakeClient();
  let leaked: { query: (text: string, params: unknown[]) => Promise<unknown> } | undefined;
  await runInContext(client, { userId: ana, companyId: null }, async (db) => {
    leaked = db;
  });
  await assert.rejects(() => leaked!.query("select 1", []), /ya terminó/);
});

test("las consultas de la operación se envían en modo extendido", async () => {
  const { client, log } = fakeClient();
  await runInContext(client, { userId: ana, companyId: null }, (db) => db.query("select 1 as value", []));
  const work = log.find((entry) => entry.text === "select 1 as value");
  assert.equal(work?.extended, true, "pg usaría el protocolo simple con un array vacío");
});
