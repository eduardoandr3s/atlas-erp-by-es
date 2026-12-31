import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import test from "node:test";

import { authTimeoutMs, sessionCookieOptions, validateIdentity, validateSession } from "../../src/server/auth-core.ts";
import type { AppConfig } from "../../src/server/config-rules.ts";

async function listen(handler: Parameters<typeof createServer>[1]): Promise<{ server: Server; url: string }> {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("sin dirección");
  return { server, url: `http://127.0.0.1:${address.port}` };
}

function config(url: string): AppConfig {
  return {
    supabaseUrl: url,
    supabaseAnonKey: "aaa.bbb.ccc",
    databaseUrl: "postgres://atlas_app:x@127.0.0.1:1/postgres",
    appOrigin: "http://127.0.0.1:3100",
    secureCookies: false,
    hmacKey: "a".repeat(43),
  };
}

// Sesión con un token de acceso aún no caducado: getUser() consulta /auth/v1/user sin intentar renovar.
function storeWithSession() {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: "00000000-0000-4000-8000-00000000000a", exp: now + 600 })}.firma`;
  const session = { access_token: token, refresh_token: "r", token_type: "bearer", expires_in: 600, expires_at: now + 600, user: { id: "00000000-0000-4000-8000-00000000000a" } };
  return {
    getAll: () => [{ name: "sb-127-auth-token", value: `base64-${encode(session)}` }],
    setAll: () => {},
  };
}

const quiet = { info: console.info, error: console.error };
test.beforeEach(() => {
  console.info = () => {};
  console.error = () => {};
});
test.afterEach(() => {
  console.info = quiet.info;
  console.error = quiet.error;
});

test("un 500 de Auth equivale a no autenticado", async () => {
  const { server, url } = await listen((_request, response) => {
    response.writeHead(500, { "content-type": "application/json" });
    response.end(JSON.stringify({ code: 500, msg: "fallo" }));
  });
  try {
    assert.equal(await validateSession(config(url), storeWithSession()), null);
  } finally {
    server.close();
  }
});

test("Auth sin respuesta agota el tiempo máximo y equivale a no autenticado", async () => {
  const { server, url } = await listen(() => {});
  const started = Date.now();
  try {
    assert.equal(await validateSession(config(url), storeWithSession()), null);
    const elapsed = Date.now() - started;
    assert.ok(elapsed >= authTimeoutMs - 100 && elapsed < authTimeoutMs + 5000, `espera de ${elapsed} ms`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("Auth inaccesible equivale a no autenticado", async () => {
  assert.equal(await validateSession(config("http://127.0.0.1:1"), storeWithSession()), null);
});

test("un usuario confirmado por Auth produce la sesión validada", async () => {
  const { server, url } = await listen((request, response) => {
    assert.equal(request.url, "/auth/v1/user");
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ id: "00000000-0000-4000-8000-00000000000a", aud: "authenticated", role: "authenticated" }));
  });
  try {
    assert.deepEqual(await validateSession(config(url), storeWithSession()), { userId: "00000000-0000-4000-8000-00000000000a" });
  } finally {
    server.close();
  }
});

test("el correo acompaña a la sesión sin formar parte de ella", async () => {
  const id = "00000000-0000-4000-8000-00000000000a";
  for (const [email, expected] of [["ana@atlas.test", "ana@atlas.test"], ["", null], ["  ", null], [undefined, null]]) {
    const { server, url } = await listen((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ id, aud: "authenticated", role: "authenticated", email }));
    });
    try {
      assert.deepEqual(await validateIdentity(config(url), storeWithSession()), { session: { userId: id }, email: expected });
      assert.deepEqual(await validateSession(config(url), storeWithSession()), { userId: id });
    } finally {
      server.close();
    }
  }
});

test("las cookies de sesión son HttpOnly, Lax y sin caducidad persistente", () => {
  const options = sessionCookieOptions(config("http://127.0.0.1:1"), { maxAge: 34560000, expires: new Date(), httpOnly: false, sameSite: "none" });
  assert.deepEqual(options, { path: "/", sameSite: "lax", httpOnly: true, secure: false });
  assert.equal(sessionCookieOptions(config("http://127.0.0.1:1"), { maxAge: 0 }).maxAge, 0);
  assert.equal(sessionCookieOptions({ ...config("http://127.0.0.1:1"), secureCookies: true }).secure, true);
});
