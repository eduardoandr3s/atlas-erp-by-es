import assert from "node:assert/strict";
import test from "node:test";

import { openScreen } from "../../src/server/company-context.ts";
import { canOpen, menuFor, screens, type Screen } from "../../src/server/screens.ts";
import type { Queryable } from "../../src/server/transaction.ts";

const manage = { code: "access.manage", branch_code: null };
// Pantalla ficticia con un permiso de delegación, como las del módulo de clientes.
const customers: Screen = { path: "/customers", label: "Clientes", permission: "customers.read" };
const paths = (entries: { path: string }[]) => entries.map(({ path }) => path);

test("el menú ofrece solo las pantallas permitidas y señala la actual", () => {
  assert.deepEqual(menuFor([], screens.workspace), [{ path: "/workspace", label: "Área de trabajo", current: true }]);
  assert.deepEqual(menuFor([manage], screens.access), [
    { path: "/workspace", label: "Área de trabajo", current: false },
    { path: "/access", label: "Accesos", current: true },
  ]);
  assert.deepEqual(paths(menuFor([{ code: "otro.permiso", branch_code: null }], screens.workspace)), ["/workspace"]);
  assert.deepEqual(paths(menuFor([{ code: "access.manage.extra", branch_code: null }], screens.workspace)), ["/workspace"]);
});

test("un permiso de delegación ofrece la pantalla si se tiene en alguna", () => {
  const all = [...Object.values(screens), customers];
  assert.deepEqual(paths(menuFor([{ code: "customers.read", branch_code: "MAD" }], customers, all)), ["/workspace", "/customers"]);
  assert.deepEqual(paths(menuFor([{ code: "customers.update", branch_code: "MAD" }], customers, all)), ["/workspace"]);
  assert.equal(canOpen(customers, []), false);
});

type Row = Record<string, unknown>;
const member = { membership_id: "m", id: "c", code: "ATLAS-ES", name: "Atlas ES" };

// Base simulada: responde por orden y guarda las sentencias.
function database(...results: Row[][]) {
  const statements: string[] = [];
  const db: Queryable = {
    query: async <T>(text: string) => {
      statements.push(text);
      return (results.shift() ?? []) as T[];
    },
  };
  return { db, statements };
}

test("sin membresía o sin sociedad visible no se consulta nada más", async () => {
  for (const rows of [[], [{ ...member, membership_id: null }]]) {
    const { db, statements } = database(rows, [manage]);
    const outcome = await openScreen(db, screens.workspace, () => assert.fail("La consulta de la página no debe ejecutarse."));
    assert.deepEqual(outcome, { status: "no_company" });
    assert.equal(statements.length, 1);
  }
});

test("sin el permiso de la pantalla su consulta no llega a ejecutarse", async () => {
  for (const permissions of [[], [{ code: "otro.permiso", branch_code: null }]]) {
    const { db } = database([member], permissions);
    assert.deepEqual(await openScreen(db, screens.access, () => assert.fail("La consulta de la página no debe ejecutarse.")), { status: "no_permission" });
  }
});

test("con el permiso la página recibe el contexto validado y la misma conexión", async () => {
  const { db } = database([member], [manage]);
  const context = { membershipId: "m", company: { id: "c", code: "ATLAS-ES", name: "Atlas ES" }, permissions: [manage] };
  const outcome = await openScreen(db, screens.access, async (connection, received) => {
    assert.equal(connection, db);
    assert.deepEqual(received, context);
    return "datos";
  });
  assert.deepEqual(outcome, { status: "open", context, data: "datos" });
});
