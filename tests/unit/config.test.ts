import assert from "node:assert/strict";
import test from "node:test";

import { checkStartup, parseOrigin, readConfig } from "../../src/server/config-rules.ts";
import { accountKey, formatSecurityEvent } from "../../src/server/security-log.ts";
import { createHash } from "node:crypto";

const key = "a".repeat(43);
const complete = {
  ATLAS_APP_ORIGIN: "http://127.0.0.1:3100",
  ATLAS_SUPABASE_URL: "http://127.0.0.1:54321",
  ATLAS_SUPABASE_ANON_KEY: "aaa.bbb.ccc",
  ATLAS_DATABASE_URL: "postgres://atlas_app:x@127.0.0.1:54322/postgres",
  ATLAS_HMAC_KEY: key,
};

test("rechaza arrancar con secretos de Auth o de la base", () => {
  for (const name of ["ATLAS_AUTH_JWT_SECRET", "GOTRUE_JWT_SECRET", "SUPABASE_SERVICE_ROLE_KEY", "POSTGRES_PASSWORD"]) {
    assert.throws(() => checkStartup({ ...complete, [name]: "x" }), new RegExp(name));
  }
  assert.doesNotThrow(() => checkStartup(complete));
  assert.doesNotThrow(() => checkStartup({}));
});

test("fuera del bucle local no arranca sin las condiciones de despliegue", () => {
  assert.throws(() => checkStartup({ ATLAS_APP_ORIGIN: "https://erp.example.test" }), /almacén compartido/);
  assert.throws(() => checkStartup({ ATLAS_APP_ORIGIN: "http://erp.example.test" }), /no es un origen válido/);
});

test("solo admite orígenes canónicos y http en el bucle local", () => {
  assert.equal(parseOrigin("http://127.0.0.1:3100")?.origin, "http://127.0.0.1:3100");
  assert.equal(parseOrigin("http://127.0.0.1:3100/"), null);
  assert.equal(parseOrigin("http://user:pw@127.0.0.1:3100"), null);
  assert.equal(parseOrigin("http://10.0.0.1:3100"), null);
  assert.equal(parseOrigin("https://erp.example.test")?.protocol, "https:");
});

test("sin configuración completa no hay configuración", () => {
  assert.ok(readConfig(complete));
  assert.equal(readConfig(complete)?.secureCookies, false);
  for (const name of Object.keys(complete)) {
    assert.equal(readConfig({ ...complete, [name]: undefined }), null, name);
  }
  assert.equal(readConfig({ ...complete, ATLAS_DATABASE_URL: "postgres://postgres:x@127.0.0.1/postgres" }), null);
});

test("la cuenta se identifica con un HMAC estable que no es el SHA-256 del correo", () => {
  const first = accountKey(" Ana@Atlas.test ", key);
  assert.equal(first, accountKey("ana@atlas.test", key));
  assert.notEqual(first, createHash("sha256").update("ana@atlas.test").digest("base64url"));
  assert.notEqual(first, accountKey("ana@atlas.test", "b".repeat(43)));
});

test("el evento solo contiene los campos permitidos", () => {
  const line = formatSecurityEvent("login.failure", {
    account: "abc",
    code: "invalid_credentials\nforjado",
    ...({ password: "secreta", email: "ana@atlas.test" } as object),
  });
  const record = JSON.parse(line);
  assert.deepEqual(Object.keys(record).sort(), ["account", "code", "event", "time", "type"]);
  assert.equal(record.code, "invalid_credentials forjado");
  assert.ok(!line.includes("secreta") && !line.includes("ana@atlas.test"));
});
