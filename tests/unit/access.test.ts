import assert from "node:assert/strict";
import test from "node:test";

import { accessActions, accessResultMessage, accessResults, checkExpectedCompany, describeAccessError, executeAccessCommand, parseAccessForm } from "../../src/server/access.ts";
import { readUrlEncodedForm } from "../../src/server/form-body.ts";
import { formatSecurityEvent, logSecurityEvent } from "../../src/server/security-log.ts";
import { assertAllowedStatement } from "../../src/server/sql-guard.ts";

const membership = "00000000-0000-4000-8000-00000000000a";
const branch = "00000000-0000-4000-8000-00000000000b";
const role = "00000000-0000-4000-8000-00000000000c";
const assignment = "00000000-0000-4000-8000-00000000000d";
const all = { membership_id: membership, branch_id: branch, role_id: role, assignment_id: assignment, email: " ANA@Atlas.test " };
const parse = (fields: Record<string, string>) => parseAccessForm(new URLSearchParams(fields));

test("cada acción usa solo sus campos y una sentencia parametrizada", () => {
  const expected = {
    add_membership: { params: ["ana@atlas.test"], log: {} },
    revoke_membership: { params: [membership], log: { target: membership } },
    reactivate_membership: { params: [membership], log: { target: membership } },
    authorize_branch: { params: [membership, branch], log: { target: membership, branch } },
    remove_branch: { params: [membership, branch], log: { target: membership, branch } },
    assign_role: { params: [membership, role, branch], log: { target: membership, role, branch } },
    revoke_assignment: { params: [assignment], log: { target: assignment } },
  };
  assert.deepEqual(Object.keys(expected), [...accessActions]);
  for (const action of accessActions) {
    // Los campos sobrantes, como la sociedad, el actor o la correlación, se ignoran.
    const { command, log } = parse({ ...all, operation: action, company_id: branch, actor: role, correlation_id: role });
    assert.ok(command, action);
    assert.deepEqual(command.params, expected[action].params, action);
    assert.ok(command.text.includes(`private.admin_${action}(`), action);
    assert.doesNotThrow(() => assertAllowedStatement(command.text));
    assert.deepEqual(JSON.parse(JSON.stringify(log)), { action, ...expected[action].log });
  }
});

test("la sociedad mostrada solo coincide si es la activa", () => {
  const other = "00000000-0000-4000-8000-0000000000ff";
  const check = (query: string) => checkExpectedCompany(new URLSearchParams(query), membership);
  assert.deepEqual(check(`expected_company_id=${membership}`), { matches: true, expected: membership });
  assert.deepEqual(check(`expected_company_id=${membership.toUpperCase()}`), { matches: true, expected: membership });
  assert.deepEqual(check(`expected_company_id=${other}`), { matches: false, expected: other });
  // El campo de otro nombre no la sustituye, y un valor no válido no llega al registro.
  for (const query of ["", `company_id=${membership}`, "expected_company_id=", "expected_company_id=ana@atlas.test", `expected_company_id=%20${membership}`, `expected_company_id=${membership}%0A`]) {
    assert.deepEqual(check(query), { matches: false, expected: undefined }, query);
  }
});

test("la sociedad mostrada no forma parte de la operación", () => {
  for (const operation of accessActions) {
    const fields = { ...all, operation };
    assert.deepEqual(parse({ ...fields, expected_company_id: branch }), parse(fields), operation);
  }
});

test("rechaza entradas no válidas y solo registra identificadores validados", () => {
  assert.deepEqual(parseAccessForm(null), { command: null, log: { action: "unknown" } });
  for (const operation of ["", "drop", "ADD_MEMBERSHIP", "constructor", "__proto__"]) {
    assert.deepEqual(parse({ ...all, operation }), { command: null, log: { action: "unknown" } }, operation);
  }
  for (const action of accessActions) assert.equal(parse({ operation: action }).command, null, `${action} sin campos`);
  for (const email of ["", "   ", "ana\u0000@atlas.test", "ana\n@atlas.test", `${"a".repeat(250)}@atlas.test`]) assert.equal(parse({ operation: "add_membership", email }).command, null);
  for (const field of ["membership_id", "role_id", "branch_id"]) {
    const { command, log } = parse({ ...all, operation: "assign_role", [field]: "ana@atlas.test" });
    assert.equal(command, null, field);
    assert.ok(!JSON.stringify(log).includes("@"), field);
  }
});

test("asignar para toda la sociedad exige pedirlo de forma expresa", () => {
  const base = { operation: "assign_role", membership_id: membership, role_id: role };
  assert.deepEqual(parse({ ...base, branch_id: "company" }).command?.params, [membership, role, null]);
  assert.equal(parse(base).command, null, "un ámbito ausente no equivale a toda la sociedad");
  for (const scope of ["", " ", "Company"]) assert.equal(parse({ ...base, branch_id: scope }).command, null, scope);
});

test("traduce solo la pareja exacta de SQLSTATE y mensaje", () => {
  const error = (code: string, message: string) => Object.assign(new Error(message), { code });
  for (const code of ["no_context", "not_admin", "not_found", "self", "escalation"]) {
    assert.deepEqual(describeAccessError(error("42501", `atlas.access:${code}`)), { result: "denied", event: "access.denied", reason: code });
  }
  for (const code of ["no_account", "membership_revoked", "inactive_target", "branch_not_authorized"]) {
    assert.deepEqual(describeAccessError(error("23514", `atlas.access:${code}`)), { result: code, event: "access.rejected", reason: code });
  }
  assert.deepEqual(describeAccessError(error("23514", "atlas.access:last_admin")), { result: "error", event: "access.error", reason: "last_admin" });
  for (const unknown of [
    error("42501", "permission denied for function admin_add_membership"),
    error("23514", "atlas.access:not_admin"),
    error("42501", "atlas.access:no_account"),
    error("42501", "atlas.access:self "),
    error("23514", "membership_roles: la membresía no está activa"),
    error("55P03", "canceling statement due to lock timeout ana@atlas.test"),
    new Error("ana@atlas.test"),
    null,
    "texto",
  ]) {
    const described = describeAccessError(unknown);
    assert.equal(described.result, "error");
    assert.equal(described.event, "access.error");
    assert.equal(described.reason, "unexpected");
    assert.ok(!JSON.stringify(described).includes("@"));
  }
  assert.equal(describeAccessError(error("55P03", "x")).code, "55P03");
  assert.equal(describeAccessError(error("ana@atlas.test", "x")).code, undefined);
});

test("solo acepta los resultados previstos de la base", async () => {
  const db = (rows: unknown[]) => ({ query: async () => rows }) as unknown as Parameters<typeof executeAccessCommand>[0];
  assert.equal(await executeAccessCommand(db([{ outcome: "applied" }]), { text: "x", params: [] }), "applied");
  assert.equal(await executeAccessCommand(db([{ outcome: "unchanged" }]), { text: "x", params: [] }), "unchanged");
  await assert.rejects(executeAccessCommand(db([{ outcome: null }]), { text: "x", params: [] }));
  await assert.rejects(executeAccessCommand(db([]), { text: "x", params: [] }));
});

test("el mensaje de resultado sale de una tabla cerrada", () => {
  for (const result of accessResults) assert.ok(accessResultMessage(result)?.text, result);
  for (const value of ["<script>", "constructor", "__proto__", "", undefined, ["applied"]]) assert.equal(accessResultMessage(value), null);
});

test("el registro admite la acción y sus identificadores, no el correo", () => {
  const line = formatSecurityEvent("access.denied", {
    action: "assign_role",
    target: membership,
    role,
    branch,
    reason: "self",
    ...({ email: "ana@atlas.test" } as object),
  });
  const { time, ...record } = JSON.parse(line);
  assert.ok(time);
  assert.deepEqual(record, { type: "security", event: "access.denied", action: "assign_role", target: membership, role, branch, reason: "self" });
});

test("el registro distingue la sociedad activa de la declarada", () => {
  const line = formatSecurityEvent("access.denied", {
    action: "add_membership",
    reason: "company_mismatch",
    company: membership,
    expected_company: branch,
    ...({ email: "ana@atlas.test" } as object),
  });
  const { time, ...record } = JSON.parse(line);
  assert.ok(time);
  assert.deepEqual(record, { type: "security", event: "access.denied", action: "add_membership", reason: "company_mismatch", company: membership, expected_company: branch });
});

test("un fallo del registro no se propaga a la respuesta", () => {
  assert.doesNotThrow(() =>
    logSecurityEvent("access.denied", { reason: "self" }, () => {
      throw new Error("salida cerrada");
    }),
  );
});

test("el formulario exige su tipo de contenido y un tamaño acotado", async () => {
  const type = "application/x-www-form-urlencoded";
  const request = (body: BodyInit, headers: Record<string, string>) =>
    new Request("http://127.0.0.1/", { method: "POST", body, headers, duplex: "half" } as RequestInit);
  const stream = (size: number) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (let sent = 0; sent < size; sent += 1024) controller.enqueue(new Uint8Array(1024).fill(97));
        controller.close();
      },
    });
  assert.equal((await readUrlEncodedForm(request("a=1", { "content-type": `${type}; charset=UTF-8` }), 4096))?.get("a"), "1");
  assert.equal((await readUrlEncodedForm(request("a".repeat(4096), { "content-type": type }), 4096))?.size, 1);
  assert.equal(await readUrlEncodedForm(request("a".repeat(4097), { "content-type": type }), 4096), null);
  assert.equal(await readUrlEncodedForm(request("a=1", { "content-type": type, "content-length": "4097" }), 4096), null);
  assert.equal(await readUrlEncodedForm(request("a=1", { "content-type": type, "content-length": "x" }), 4096), null);
  // Sin Content-Length el límite se aplica a lo leído.
  assert.equal((await readUrlEncodedForm(request(stream(4096), { "content-type": type }), 4096))?.size, 1);
  assert.equal(await readUrlEncodedForm(request(stream(8192), { "content-type": type }), 4096), null);
  for (const other of ["text/plain", "application/json", "multipart/form-data; boundary=x"]) {
    assert.equal(await readUrlEncodedForm(request("a=1", { "content-type": other }), 4096), null, other);
  }
});
