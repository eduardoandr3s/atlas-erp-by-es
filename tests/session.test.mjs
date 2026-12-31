// Integración de la sesión: Supabase Auth, base y aplicación compilada reales, publicadas solo en 127.0.0.1.
// Requiere `npm run build`. Ver openspec/changes/archive/2026-12-21-add-authenticated-session/design.md, «Pruebas».
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import pg from "pg";

import { composeArgs, docker, psql, reset, root } from "../scripts/local-database.mjs";
import { fictitiousPassword } from "../scripts/local-secrets.mjs";
import { accessScenarios } from "./access-scenarios.mjs";
import { navigationScenarios } from "./navigation-scenarios.mjs";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const project = `atlas-erp-session-test-${process.pid}-${Date.now()}`;
const password = fictitiousPassword;

let secretsDir;
let composeEnv;
let appEnv;
let origin;
let app;
const ids = {};

async function freePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  server.close();
  await once(server, "close");
  return port;
}

function parseEnvFile(text) {
  return Object.fromEntries(
    text
      .split("\n")
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  );
}

async function sql(text) {
  return (await psql(project, text, { label: "consulta de prueba", tuplesOnly: true })).trim();
}

async function startApp(env, port) {
  const child = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: root,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`La aplicación no arrancó.\n${output}`)), 30000);
    const check = () => {
      if (/Ready in|started server on|- Local:/i.test(output)) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout.on("data", check);
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(Object.assign(new Error(`La aplicación terminó con ${code}.\n${output}`), { code, output }));
    });
  });
  return { child, ready, output: () => output };
}

async function stopApp(handle) {
  if (!handle || handle.child.exitCode !== null) return;
  const closed = once(handle.child, "close");
  handle.child.kill();
  await closed;
}

// Almacén de cookies mínimo: aplica Set-Cookie, incluidas las borradas con Max-Age=0.
class Jar {
  cookies = new Map();
  apply(response) {
    for (const header of response.headers.getSetCookie()) {
      const [pair] = header.split(";");
      const name = pair.slice(0, pair.indexOf("="));
      const value = pair.slice(pair.indexOf("=") + 1);
      if (/;\s*max-age=0/i.test(header) || value === "") this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
  header() {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }
  clone() {
    const copy = new Jar();
    copy.cookies = new Map(this.cookies);
    return copy;
  }
  sessionNames() {
    return [...this.cookies.keys()].filter((name) => name.startsWith("sb-"));
  }
}

async function call(path, { jar, method = "GET", form, headers = {}, withOrigin = true } = {}) {
  const init = { method, redirect: "manual", headers: { ...headers }, signal: AbortSignal.timeout(90000) };
  if (jar?.cookies.size) init.headers.cookie = jar.header();
  if (method !== "GET" && withOrigin && !("origin" in headers)) init.headers.origin = origin;
  if (form) {
    init.body = new URLSearchParams(form).toString();
    init.headers["content-type"] = "application/x-www-form-urlencoded";
  }
  const response = await fetch(`${origin}${path}`, init);
  jar?.apply(response);
  return response;
}

const location = (response) => response.headers.get("location") ?? "";

async function login(email, jar = new Jar()) {
  const response = await call("/auth/login", { jar, method: "POST", form: { email, password } });
  assert.equal(response.status, 303, `inicio de sesión de ${email}`);
  assert.equal(location(response), `${origin}/company`, `inicio de sesión de ${email}`);
  return jar;
}

async function choose(jar, companyId) {
  return call("/company/select", { jar, method: "POST", form: { company_id: companyId } });
}

async function workspace(jar) {
  const response = await call("/workspace", { jar });
  return { response, html: response.status === 200 ? await response.text() : "" };
}

// Eventos de seguridad emitidos por la aplicación desde el inicio de la prueba.
function securityEvents() {
  return app
    .output()
    .split("\n")
    .filter((line) => line.startsWith('{"type":"security"'))
    .map((line) => JSON.parse(line));
}

function assertEvent(event, fields = {}) {
  const found = securityEvents().filter((record) => record.event === event && Object.entries(fields).every(([key, value]) => record[key] === value));
  assert.ok(found.length > 0, `Falta el evento ${event} ${JSON.stringify(fields)}`);
  return found;
}

const activeCompany = (html) => html.match(/data-active-company="([^"]+)"/)?.[1];
const branchCodes = (html) => [...html.matchAll(/data-branch-code="([^"]+)"/g)].map((match) => match[1]).sort();
const permissionCodes = (html) => [...html.matchAll(/data-permission="([^"]+)"/g)].map((match) => match[1]).sort();

async function failedLogin(email, pass) {
  const started = performance.now();
  const response = await call("/auth/login", { method: "POST", form: { email, password: pass } });
  const elapsed = performance.now() - started;
  return {
    elapsed,
    signature: JSON.stringify({
      status: response.status,
      location: location(response),
      cookies: response.headers.getSetCookie().map((cookie) => cookie.replace(/expires=[^;]+/i, "")),
      body: await response.text(),
    }),
  };
}


test("sesión autenticada de extremo a extremo", { timeout: 900000 }, async (t) => {
  secretsDir = await mkdtemp(join(tmpdir(), "atlas-session-"));
  const appPort = await freePort();
  origin = `http://127.0.0.1:${appPort}`;
  try {
    const result = await reset(project, { port: 0, authPort: 0, secretsDir, appOrigin: origin });
    composeEnv = result.composeEnv;
    // Secretos solo legibles por su propietario (escenario «Secretos locales»).
    assert.equal((await stat(secretsDir)).mode & 0o777, 0o700);
    for (const file of Object.values(result.files)) assert.equal((await stat(file)).mode & 0o777, 0o600, file);
    appEnv = parseEnvFile(await readFile(result.files.app, "utf8"));
    for (const row of (await sql("select code || '=' || id from public.companies")).split("\n")) {
      const [code, id] = row.split("=");
      ids[code] = id;
    }
    app = await startApp({ ...appEnv, ATLAS_DATABASE_POOL_MAX: "1" }, appPort);
    await app.ready;

    await t.test("la pasarela solo expone la lista blanca de Auth", async () => {
      const gateway = appEnv.ATLAS_SUPABASE_URL;
      assert.equal((await fetch(`${gateway}/auth/v1/health`)).status, 200);
      for (const [method, path] of [
        ["POST", "/auth/v1/signup"],
        ["POST", "/auth/v1/recover"],
        ["POST", "/auth/v1/otp"],
        ["GET", "/auth/v1/settings"],
        ["GET", "/auth/v1/admin/users"],
        ["POST", "/auth/v1/admin/users"],
        ["POST", "/auth/v1/user"],
        ["GET", "/auth/v1/token"],
        ["GET", "/rest/v1/companies"],
      ]) {
        assert.equal((await fetch(`${gateway}${path}`, { method })).status, 404, `${method} ${path}`);
      }
      const ps = await docker([...composeArgs(project), "ps", "--all", "--format", "{{.Service}}"]);
      assert.doesNotMatch(ps, /users/, "El trabajo de usuarios no debe quedar en marcha.");

      // Una petición de una página web (con Origin) se rechaza y Auth no expone cabeceras CORS (SR-I-02).
      const fromBrowser = await fetch(`${gateway}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { origin: "https://evil.example", "content-type": "text/plain" },
        body: JSON.stringify({ email: "ana@atlas.test", password: "x" }),
      });
      assert.equal(fromBrowser.status, 403);
      const direct = await fetch(`${gateway}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "nadie@atlas.test", password: "x" }),
      });
      assert.equal(direct.headers.get("access-control-allow-origin"), null);

      // Una ráfaga de concesiones directas topa con el límite de la pasarela.
      const burst = await Promise.all(
        Array.from({ length: 40 }, () =>
          fetch(`${gateway}/auth/v1/token?grant_type=password`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: "nadie@atlas.test", password: "x" }),
          }).then((response) => response.status),
        ),
      );
      // 503 y no 429: auth-js lo trata como reintentable y no borra la sesión al renovar (SR-V-01).
      assert.ok(burst.includes(503), `Sin límite en la pasarela: ${burst}`);
      assert.ok(!burst.includes(429));
      // El cubo se vacía a 5 por segundo: se espera antes de seguir.
      await new Promise((resolve) => setTimeout(resolve, 6000));
    });

    await t.test("Auth rechaza el registro abierto y los usuarios anónimos", async () => {
      // Directamente desde la red interna, sin la pasarela, con el contenedor efímero de usuarios.
      const script = `Promise.all([{email:"nuevo@atlas.test",password:"una-contraseña-larga"},{}].map((body)=>fetch("http://auth:9999/signup",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}).then(async(r)=>r.status+" "+(await r.json()).error_code))).then((lines)=>console.log(lines.join(",")))`;
      const output = await docker([...composeArgs(project), "--profile", "setup", "run", "--rm", "--no-deps", "-T", "users", "node", "-e", script], {
        env: composeEnv,
        timeout: 120000,
      });
      assert.match(output, /422 signup_disabled,422 (anonymous_provider_disabled|signup_disabled)/);
    });

    await t.test("sin sesión no hay datos", async () => {
      for (const path of ["/workspace", "/company", "/access"]) {
        const response = await call(path);
        assert.ok([303, 307].includes(response.status), path);
        assert.match(location(response), /\/login$/);
      }
      const home = await call("/");
      assert.equal(home.status, 200);
    });

    await t.test("cabeceras de seguridad y caché privada", async () => {
      for (const path of ["/login", "/"]) {
        const response = await call(path);
        assert.match(response.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/, path);
        assert.equal(response.headers.get("x-frame-options"), "DENY", path);
        assert.equal(response.headers.get("x-content-type-options"), "nosniff", path);
        assert.equal(response.headers.get("referrer-policy"), "same-origin", path);
      }
      const page = await call("/login");
      assert.match(page.headers.get("cache-control") ?? "", /no-store/);
      assert.match(page.headers.get("cache-control") ?? "", /private/);
    });

    await t.test("rechaza POST sin origen o de otro origen sin efectos", async () => {
      for (const headers of [{}, { origin: "http://127.0.0.1:1" }, { origin: "https://evil.example" }]) {
        const withOrigin = "origin" in headers;
        for (const path of ["/auth/login", "/auth/logout", "/company/select", "/access/actions"]) {
          const response = await call(path, {
            method: "POST",
            form: { email: "ana@atlas.test", password, company_id: ids["ATLAS-ES"] },
            headers,
            withOrigin,
          });
          assert.equal(response.status, 403, `${path} ${JSON.stringify(headers)}`);
          assert.deepEqual(response.headers.getSetCookie(), []);
        }
      }
      assert.equal((await call("/auth/logout")).status, 405);
      assertEvent("origin.rejected", { reason: "missing" });
      assertEvent("origin.rejected", { reason: "foreign" });
      // El cliente no puede fijar el identificador de correlación: proxy.ts lo sustituye.
      const chosen = "11111111-1111-4111-8111-111111111111";
      await call("/auth/login", { method: "POST", headers: { origin: "https://evil.example", "x-atlas-correlation-id": chosen } });
      assert.ok(!securityEvents().some((record) => record.correlationId === chosen));
    });

    await t.test("un origen ajeno no cierra la sesión ni cambia la sociedad", async () => {
      const jar = await login("bruno@atlas.test");
      await choose(jar, ids["ATLAS-ES"]);
      for (const headers of [{ origin: "https://evil.example" }, {}]) {
        const withOrigin = "origin" in headers;
        assert.equal((await call("/auth/logout", { jar, method: "POST", headers, withOrigin })).status, 403);
        assert.equal(
          (await call("/company/select", { jar, method: "POST", form: { company_id: ids["ATLAS-CL"] }, headers, withOrigin })).status,
          403,
        );
      }
      const view = await workspace(jar);
      assert.equal(view.response.status, 200);
      assert.equal(activeCompany(view.html), "ATLAS-ES");
    });

    let ana;
    await t.test("inicio de sesión con cookies de sesión HttpOnly", async () => {
      const jar = new Jar();
      jar.cookies.set("atlas_company", ids["ATLAS-CL"]);
      const response = await call("/auth/login", { jar, method: "POST", form: { email: "ana@atlas.test", password } });
      assert.equal(response.status, 303);
      assert.equal(location(response), `${origin}/company`);
      const session = response.headers.getSetCookie().filter((cookie) => cookie.startsWith("sb-"));
      assert.ok(session.length > 0, "Falta la cookie de sesión.");
      for (const cookie of session) {
        assert.match(cookie, /;\s*HttpOnly/i);
        assert.match(cookie, /;\s*SameSite=Lax/i);
        assert.doesNotMatch(cookie, /max-age|expires/i);
      }
      assert.ok(!jar.cookies.has("atlas_company"), "El inicio de sesión debe descartar la sociedad anterior.");
      ana = jar;
    });

    await t.test("la redirección no depende de la cabecera Host", async () => {
      const response = await new Promise((resolve, reject) => {
        const body = new URLSearchParams({ email: "nadie@atlas.test", password: "x" }).toString();
        const req = httpRequest(
          `${origin}/auth/login`,
          {
            method: "POST",
            headers: { host: "evil.example", origin, "content-type": "application/x-www-form-urlencoded", "content-length": Buffer.byteLength(body) },
          },
          resolve,
        );
        req.on("error", reject);
        req.end(body);
      });
      response.resume();
      assert.equal(response.headers.location, `${origin}/login?error=1`);
    });

    await t.test("los fallos de inicio de sesión son indistinguibles", async () => {
      await sql("update auth.users set banned_until = now() + interval '1 day' where email = 'carla@atlas.test'");
      const cases = {
        wrong: ["bruno@atlas.test", "contraseña-errónea-1"],
        unknown: ["nadie@atlas.test", password],
        bannedGood: ["carla@atlas.test", password],
        bannedWrong: ["carla@atlas.test", "contraseña-errónea-2"],
      };
      const results = {};
      for (const [name, [email, pass]] of Object.entries(cases)) results[name] = await failedLogin(email, pass);
      results.unknown2 = await failedLogin("otro@atlas.test", password);
      const signatures = new Set(Object.values(results).map((result) => result.signature));
      assert.equal(signatures.size, 1, [...signatures].join("\n"));
      const times = Object.values(results).map((result) => result.elapsed);
      assert.ok(Math.min(...times) >= 650, `Respuesta demasiado rápida: ${times}`);
      assert.ok(Math.max(...times) - Math.min(...times) < 400, `Tiempos distinguibles: ${times}`);
      await sql("update auth.users set banned_until = null where email = 'carla@atlas.test'");
      assertEvent("login.failure", { code: "invalid_credentials" });
      assertEvent("login.failure", { code: "user_banned" });
    });

    await t.test("el límite de intentos frena por cuenta sin bloquear al titular", async () => {
      const email = "diego@atlas.test";
      // Cuatro fallos evaluados, con X-Forwarded-For distinto en cada uno: la cabecera no cambia la clave.
      for (let i = 0; i < 4; i += 1) {
        await call("/auth/login", { method: "POST", form: { email, password: "mal" }, headers: { "x-forwarded-for": `198.51.100.${i}` } });
      }
      // Tres en espera (2, 4 y 8 s) y un cuarto que desborda la cola: respuesta inmediata, igual que un fallo.
      const started = performance.now();
      const queued = [0, 1, 2].map((i) =>
        call("/auth/login", { method: "POST", form: { email, password: "mal" }, headers: { "x-forwarded-for": `203.0.113.${i}` } }),
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
      const overflowStarted = performance.now();
      const overflow = await call("/auth/login", { method: "POST", form: { email, password } });
      assert.ok(performance.now() - overflowStarted < 1500, "El desbordamiento debe responder de inmediato.");
      assert.equal(location(overflow), `${origin}/login?error=1`);
      const responses = await Promise.all(queued);
      responses.forEach((response) => assert.equal(location(response), `${origin}/login?error=1`));
      assert.ok(performance.now() - started >= 14000, "Los intentos en espera deben retrasarse 2, 4 y 8 s en serie.");
      // Siete fallos evaluados: el titular entra tras el retroceso (16 s), y el desbordamiento no lo alargó.
      const successStarted = performance.now();
      await login(email);
      const waited = performance.now() - successStarted;
      assert.ok(waited >= 16000 && waited < 25000, `Retroceso inesperado: ${waited}`);
      assert.match(app.output(), /"event":"login.limited"/);
    });

    await t.test("Ana solo ve y elige su sociedad", async () => {
      const list = await call("/company", { jar: ana });
      assert.equal(list.status, 200);
      const html = await list.text();
      assert.match(html, /data-company-code="ATLAS-ES"/);
      assert.doesNotMatch(html, /ATLAS-CL/);

      const foreign = await choose(ana, ids["ATLAS-CL"]);
      assert.equal(location(foreign), `${origin}/company?error=1`);
      assert.ok(!ana.cookies.has("atlas_company"));

      const invalid = await choose(ana, "' or 1=1 --");
      assert.equal(location(invalid), `${origin}/company?error=1`);

      const forged = ana.clone();
      forged.cookies.set("atlas_company", ids["ATLAS-CL"]);
      const forgedView = await workspace(forged);
      assert.equal(forgedView.response.status, 307);
      assert.match(location(forgedView.response), /\/company\/reset$/);
      const cleared = await call("/company/reset", { jar: forged });
      assert.equal(location(cleared), `${origin}/company`);
      assert.ok(!forged.cookies.has("atlas_company"));

      const chosen = await choose(ana, ids["ATLAS-ES"]);
      assert.equal(location(chosen), `${origin}/workspace`);
      const view = await workspace(ana);
      assert.equal(activeCompany(view.html), "ATLAS-ES");
      assert.deepEqual(branchCodes(view.html), ["MAD"]);
      assert.deepEqual(permissionCodes(view.html), []);
      assert.doesNotMatch(view.html, /ATLAS-CL|Santiago|Barcelona/);

      const anaId = await sql("select id from auth.users where email = 'ana@atlas.test'");
      assertEvent("company.rejected", { reason: "not_member", user: anaId });
      assertEvent("company.rejected", { reason: "cookie", user: anaId, company: ids["ATLAS-CL"] });
      assertEvent("company.selected", { user: anaId, company: ids["ATLAS-ES"] });
      assertEvent("login.success", { user: anaId });
    });

    let bruno;
    await t.test("cabeceras de seguridad y caché privada en las páginas con sesión", async () => {
      for (const path of ["/company", "/workspace"]) {
        const response = await call(path, { jar: ana });
        assert.equal(response.status, 200, path);
        assert.match(response.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/, path);
        assert.equal(response.headers.get("x-frame-options"), "DENY", path);
        assert.match(response.headers.get("cache-control") ?? "", /private/, path);
        assert.match(response.headers.get("cache-control") ?? "", /no-store/, path);
      }
    });

    await t.test("Bruno alterna sociedades y sus permisos siguen a la sociedad activa", async () => {
      bruno = await login("bruno@atlas.test");
      await choose(bruno, ids["ATLAS-ES"]);
      let view = await workspace(bruno);
      assert.equal(activeCompany(view.html), "ATLAS-ES");
      assert.deepEqual(branchCodes(view.html), ["BCN", "MAD"]);
      assert.deepEqual(permissionCodes(view.html), ["access.manage"]);
      await choose(bruno, ids["ATLAS-CL"]);
      view = await workspace(bruno);
      assert.equal(activeCompany(view.html), "ATLAS-CL");
      assert.deepEqual(branchCodes(view.html), ["SCL"]);
      assert.deepEqual(permissionCodes(view.html), []);
    });

    await t.test("Carla y Diego no tienen sociedades", async () => {
      for (const email of ["carla@atlas.test", "diego@atlas.test"]) {
        const jar = await login(email);
        const html = await (await call("/company", { jar })).text();
        assert.match(html, /No tienes acceso a ninguna sociedad/);
        assert.doesNotMatch(html, /data-company-code/);
      }
    });

    await t.test("con una conexión compartida ninguna petición hereda el contexto de otra", async () => {
      const brunoCl = bruno.clone();
      for (let i = 0; i < 4; i += 1) {
        const anaView = await workspace(ana);
        assert.equal(activeCompany(anaView.html), "ATLAS-ES");
        assert.deepEqual(branchCodes(anaView.html), ["MAD"]);
        const brunoView = await workspace(brunoCl);
        assert.equal(activeCompany(brunoView.html), "ATLAS-CL");
        assert.deepEqual(branchCodes(brunoView.html), ["SCL"]);
      }
    });

    await t.test("navegación contextual", (t) => navigationScenarios(t, { call, login, choose, sql, ids, origin, location, assertEvent, securityEvents }));

    await t.test("administración de accesos", (t) =>
      accessScenarios(t, {
        call,
        login,
        choose,
        workspace,
        sql,
        ids,
        origin,
        databaseUrl: appEnv.ATLAS_DATABASE_URL,
        assertEvent,
        securityEvents,
        location,
        databaseLogs: () => docker([...composeArgs(project), "logs", "--no-color", "db"]),
      }),
    );

    await t.test("una sesión manipulada o de otro firmante no autentica", async () => {
      const [name] = ana.sessionNames();
      assert.ok(name);
      // JSON válido y firma original, pero con otro sub: Auth rechaza la firma.
      const session = JSON.parse(Buffer.from(ana.cookies.get(name).slice("base64-".length), "base64url").toString());
      const [header, payload, signature] = session.access_token.split(".");
      const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
      claims.sub = await sql("select id from auth.users where email = 'bruno@atlas.test'");
      session.access_token = [header, Buffer.from(JSON.stringify(claims)).toString("base64url"), signature].join(".");
      session.user = { ...session.user, id: claims.sub };
      const tampered = ana.clone();
      tampered.cookies.set(name, `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`);
      tampered.cookies.set("atlas_company", ids["ATLAS-ES"]);
      assert.match(location((await workspace(tampered)).response), /\/login$/);
      const brokenJson = ana.clone();
      brokenJson.cookies.set(name, `${ana.cookies.get(name).slice(0, -6)}AAAAAA`);
      assert.match(location((await workspace(brokenJson)).response), /\/login$/);

      const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
      const { createHmac } = await import("node:crypto");
      const now = Math.floor(Date.now() / 1000);
      const unsigned = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: "00000000-0000-4000-8000-000000000001", role: "authenticated", aud: "authenticated", exp: now + 600, iat: now })}`;
      const forgedToken = `${unsigned}.${createHmac("sha256", "otro-secreto").update(unsigned).digest("base64url")}`;
      const forged = new Jar();
      forged.cookies.set(
        name,
        `base64-${encode({ access_token: forgedToken, refresh_token: "x", token_type: "bearer", expires_in: 600, expires_at: now + 600, user: { id: "00000000-0000-4000-8000-000000000001" } })}`,
      );
      forged.cookies.set("atlas_company", ids["ATLAS-ES"]);
      const view = await workspace(forged);
      assert.match(location(view.response), /\/login$/);
    });

    await t.test("Auth caído: sin datos y el cierre de sesión borra las cookies", async () => {
      const jar = bruno.clone();
      await docker([...composeArgs(project), "stop", "gateway"], { env: composeEnv });
      try {
        const view = await workspace(jar);
        assert.match(location(view.response), /\/login$/);
        assert.equal(view.html, "");
        const logout = await call("/auth/logout", { jar, method: "POST" });
        assert.equal(location(logout), `${origin}/login`);
        assert.deepEqual(jar.sessionNames(), []);
        assert.ok(!jar.cookies.has("atlas_company"));
        assert.match(app.output(), /"event":"logout.error"/);
        // proxy.ts registra también los errores de Auth sin código (SR-V-01).
        assertEvent("session.refresh_rejected", { code: "AuthRetryableFetchError:0" });
      } finally {
        await docker([...composeArgs(project), "start", "gateway"], { env: composeEnv });
        await docker([...composeArgs(project), "up", "--detach", "--wait", "gateway"], { env: composeEnv, timeout: 120000 });
      }
    });

    await t.test("la revocación se aplica en la siguiente petición con la sesión abierta", async () => {
      assert.equal(activeCompany((await workspace(ana)).html), "ATLAS-ES");
      await sql(
        "update public.memberships set status = 'revoked', revoked_at = now() where user_id = (select id from auth.users where email = 'ana@atlas.test')",
      );
      const view = await workspace(ana);
      assert.match(location(view.response), /\/company\/reset$/);
      const html = await (await call("/company", { jar: ana })).text();
      assert.match(html, /No tienes acceso a ninguna sociedad/);
      assert.ok(assertEvent("company.rejected", { reason: "cookie", company: ids["ATLAS-ES"] }).length >= 1);
    });

    await t.test("tras cerrar la sesión las cookies anteriores no sirven", async () => {
      const before = bruno.clone();
      const logout = await call("/auth/logout", { jar: bruno, method: "POST" });
      assert.equal(location(logout), `${origin}/login`);
      assert.deepEqual(bruno.sessionNames(), []);
      const replay = await workspace(before);
      assert.match(location(replay.response), /\/login$/);
    });

    await t.test("el rol de conexión no puede asumir otros roles y la conexión vuelve limpia", async () => {
      const { runInContext } = await import("../src/server/transaction.ts");
      const client = new pg.Client({ connectionString: appEnv.ATLAS_DATABASE_URL });
      await client.connect();
      try {
        const state = async (statement) => {
          try {
            await client.query(statement);
            return "ok";
          } catch (error) {
            return error.code;
          } finally {
            await client.query("reset role").catch(() => {});
          }
        };
        assert.equal(await state("set role service_role"), "42501");
        assert.equal(await state("set role anon"), "42501");
        assert.equal(await state("set role postgres"), "42501");
        assert.equal(await state("set role authenticated"), "ok");
        assert.equal(await state("select 1 from public.companies"), "42501");

        const brunoId = await sql("select id from auth.users where email = 'bruno@atlas.test'");
        const visible = await runInContext(client, { userId: brunoId, companyId: ids["ATLAS-ES"] }, (db) =>
          db.query("select code from public.companies", []),
        );
        assert.deepEqual(visible, { result: [{ code: "ATLAS-ES" }], healthy: true });

        const failed = await runInContext(client, { userId: brunoId, companyId: ids["ATLAS-ES"] }, async (db) => {
          await db.query("select code from public.companies", []);
          throw new Error("fallo a mitad de la transacción");
        });
        assert.ok("error" in failed && failed.healthy);

        // Un rol de sesión residual no sobrevive a la devolución de la conexión.
        await client.query("select set_config('role', 'authenticated', false)");
        const anonymous = await runInContext(client, { userId: "00000000-0000-4000-8000-000000000099", companyId: null }, (db) =>
          db.query("select code from public.companies", []),
        );
        assert.deepEqual(anonymous, { result: [], healthy: true });
        assert.equal((await client.query("select current_user::text as role")).rows[0].role, "atlas_app");
        assert.equal((await client.query("select current_setting('app.company_id', true) as value")).rows[0].value ?? "", "");

        // Con queryMode extendido pg rechaza varias sentencias aunque no haya parámetros.
        await assert.rejects(() => client.query({ text: "select 1; commit", values: [], queryMode: "extended" }), /multiple commands/);
      } finally {
        await client.end();
      }
    });

    await t.test("renovación, reutilización del token de refresco y caducidades con tiempos cortos", async () => {
      // Tokens de 5 s, caducidad absoluta de 45 s e inactividad de 12 s. La pasarela se recrea para resolver el
      // nuevo Auth. GoTrue aplica las caducidades al renovar: la sesión deja de servir al caducar el último token.
      const shortEnv = {
        ...composeEnv,
        ATLAS_AUTH_JWT_EXP: "5",
        ATLAS_AUTH_SESSIONS_TIMEBOX: "45s",
        ATLAS_AUTH_SESSIONS_INACTIVITY_TIMEOUT: "12s",
      };
      await docker([...composeArgs(project), "up", "--detach", "--wait", "--force-recreate", "auth", "gateway"], { env: shortEnv, timeout: 180000 });
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const valid = async (jar) => {
        const response = await call("/company", { jar });
        if (response.status === 200) return true;
        assert.match(location(response), /\/login$/);
        return false;
      };

      const renewal = (async () => {
        const jar = await login("bruno@atlas.test");
        await choose(jar, ids["ATLAS-ES"]);
        const old = jar.clone();
        await sleep(7000);
        // El token de acceso caducó: proxy.ts lo renueva y la siguiente petición funciona con las cookies nuevas.
        const renewed = await workspace(jar);
        assert.equal(renewed.response.status, 200);
        assert.equal(activeCompany(renewed.html), "ATLAS-ES");
        assert.notDeepEqual(jar.cookies, old.cookies, "La renovación debe actualizar las cookies.");
        assert.equal((await workspace(jar)).response.status, 200);
        // Pasado el intervalo de reutilización, el token de refresco anterior se rechaza y queda registrado.
        await sleep(11000);
        assert.equal(await valid(old), false);
        assertEvent("session.refresh_rejected", { code: "refresh_token_already_used" });
      })();

      const inactivity = (async () => {
        const jar = await login("carla@atlas.test");
        await sleep(7000);
        assert.equal(await valid(jar), true, "Con actividad antes del plazo la sesión sigue.");
        await sleep(19000);
        assert.equal(await valid(jar), false, "Tras la inactividad y la duración del token la sesión no sirve.");
      })();

      const timebox = (async () => {
        const jar = await login("diego@atlas.test");
        const started = performance.now();
        let lastValid = 0;
        while (performance.now() - started < 60000) {
          if (!(await valid(jar))) break;
          lastValid = performance.now() - started;
          await sleep(3000);
        }
        assert.ok(lastValid >= 38000, `La sesión activa caducó antes de tiempo: ${lastValid} ms`);
        assert.ok(lastValid < 55000, `La sesión activa no caducó: ${lastValid} ms`);
      })();

      await Promise.all([renewal, inactivity, timebox]);
    });

    await t.test("una pasarela saturada no borra la sesión al renovar", async () => {
      // Tokens de 5 s sin las caducidades cortas de la fase anterior. Con el token caducado y la pasarela saturada,
      // la renovación recibe 503: la petición falla cerrada o renueva en un reintento, pero nunca borra las cookies,
      // y la sesión funciona al terminar la saturación.
      await docker([...composeArgs(project), "up", "--detach", "--wait", "--force-recreate", "auth", "gateway"], {
        env: { ...composeEnv, ATLAS_AUTH_JWT_EXP: "5" },
        timeout: 180000,
      });
      const jar = await login("ana@atlas.test");
      await new Promise((resolve) => setTimeout(resolve, 6500));
      const gateway = appEnv.ATLAS_SUPABASE_URL;
      let flooding = true;
      const floodStatuses = [];
      const flood = (async () => {
        for (let round = 0; flooding && round < 200; round += 1) {
          await Promise.all(
            Array.from({ length: 40 }, () =>
              fetch(`${gateway}/auth/v1/token?grant_type=password`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ email: "nadie@atlas.test", password: "x" }),
              })
                .then((response) => floodStatuses.push(response.status))
                .catch(() => null),
            ),
          );
        }
      })();
      try {
        await new Promise((resolve) => setTimeout(resolve, 500));
        const saturated = await call("/company", { jar });
        assert.ok(saturated.status === 200 || /\/login$/.test(location(saturated)), "Sin renovación la página debe fallar cerrada.");
        const deleted = saturated.headers.getSetCookie().filter((cookie) => cookie.startsWith("sb-") && /max-age=0/i.test(cookie));
        assert.deepEqual(deleted, [], "La saturación no debe borrar las cookies de sesión.");
        assert.ok(jar.sessionNames().length > 0);
        if (saturated.status !== 200) assertEvent("session.refresh_rejected", { code: "AuthRetryableFetchError:503" });
        // Un inicio de sesión durante la saturación puede recibir la respuesta genérica (QA-V-01): se registra como
        // error de Auth, no cuenta como fallo y no alarga el retroceso.
        const during = await call("/auth/login", { method: "POST", form: { email: "bruno@atlas.test", password } });
        if (location(during) !== `${origin}/company`) {
          assert.equal(location(during), `${origin}/login?error=1`);
          assertEvent("login.failure", { result: "error", code: "503" });
        }
      } finally {
        flooding = false;
        await flood;
      }
      // La prueba solo vale si la pasarela llegó a saturarse (QA-W-01).
      assert.ok(floodStatuses.includes(503), "La ráfaga no saturó la pasarela.");
      await new Promise((resolve) => setTimeout(resolve, 5000));
      assert.equal((await call("/company", { jar })).status, 200, "Al terminar la saturación la sesión se renueva.");
      await login("bruno@atlas.test");
    });

    await t.test("sin secretos, tokens ni cookies en la compilación y los registros", async () => {
      const secrets = [
        ...Object.values(parseEnvFile(await readFile(join(secretsDir, "auth.env"), "utf8"))),
        appEnv.ATLAS_DATABASE_URL.match(/atlas_app:([^@]+)@/)[1],
        appEnv.ATLAS_HMAC_KEY,
      ];
      // En flujo y no con docker(): la saturación deja muchos registros de Auth.
      const logs = await new Promise((resolve, reject) => {
        const child = spawn("docker", [...composeArgs(project), "logs", "--no-color"], {
          cwd: root,
          env: { ...process.env, ...composeEnv },
          stdio: ["ignore", "pipe", "pipe"],
        });
        const chunks = [];
        child.stdout.on("data", (chunk) => chunks.push(chunk));
        child.stderr.on("data", (chunk) => chunks.push(chunk));
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve(Buffer.concat(chunks).toString("utf8")) : reject(new Error(`docker compose logs: ${code}`))));
      });
      for (const secret of secrets) {
        assert.ok(!logs.includes(secret), "Un secreto aparece en los registros de Compose.");
        assert.ok(!app.output().includes(secret), "Un secreto aparece en la salida de la aplicación.");
      }
      assert.doesNotMatch(app.output(), /@atlas\.test|atlas-local-password/);
      // Ningún token de acceso o de refresco ni valor de cookie de sesión en la salida.
      assert.doesNotMatch(app.output(), /eyJ[A-Za-z0-9_-]{10,}\./);
      assert.doesNotMatch(app.output(), /base64-eyJ/);
      // Cada evento de seguridad lleva un identificador de correlación.
      for (const record of securityEvents()) {
        assert.match(record.correlationId ?? "", /^[0-9a-f-]{36}$/, JSON.stringify(record));
      }
      const files = await readdir(join(root, ".next", "server"), { recursive: true });
      for (const file of files.filter((name) => name.endsWith(".js")).slice(0, 400)) {
        const content = await readFile(join(root, ".next", "server", file), "utf8");
        for (const secret of secrets) assert.ok(!content.includes(secret), `Secreto en .next/server/${file}`);
      }
    });

  } finally {
    await stopApp(app);
    let cleanup;
    try {
      await docker([...composeArgs(project), "down", "--volumes", "--remove-orphans", "--timeout", "10"]);
      const label = `label=com.docker.compose.project=${project}`;
      assert.equal(await docker(["ps", "--all", "--quiet", "--filter", label]), "", "Quedaron contenedores de la prueba.");
      assert.equal(await docker(["volume", "ls", "--quiet", "--filter", label]), "", "Quedaron volúmenes de la prueba.");
    } catch (error) {
      cleanup = error;
    }
    await rm(secretsDir, { recursive: true, force: true });
    if (cleanup) throw cleanup;
  }
});

test("la aplicación no arranca con secretos ajenos ni fuera del bucle local", { timeout: 120000 }, async () => {
  for (const env of [
    { ATLAS_AUTH_JWT_SECRET: "x".repeat(43) },
    { POSTGRES_PASSWORD: "x" },
    { ATLAS_APP_ORIGIN: "https://erp.example.test" },
  ]) {
    const port = await freePort();
    const handle = await startApp(env, port);
    const exited = once(handle.child, "exit");
    handle.ready.catch(() => {});
    // La comprobación de instrumentation.ts se ejecuta al inicializar el servidor; una petición la fuerza.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const response = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    const [code] = await Promise.race([exited, new Promise((_, reject) => setTimeout(() => reject(new Error("La aplicación siguió en marcha.")), 15000))]);
    assert.notEqual(code, 0, JSON.stringify(env));
    assert.notEqual(response?.status, 200, "No debe servir páginas.");
    assert.match(handle.output(), /Atlas ERP no arranca/);
  }
});

test("sin origen configurado todo POST responde 403", { timeout: 120000 }, async () => {
  const port = await freePort();
  const handle = await startApp({}, port);
  try {
    await handle.ready;
    for (const path of ["/auth/login", "/auth/logout", "/company/select", "/access/actions"]) {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        method: "POST",
        headers: { origin: `http://127.0.0.1:${port}` },
        redirect: "manual",
      });
      assert.equal(response.status, 403, path);
    }
    const home = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(home.status, 200);
    for (const path of ["/workspace", "/company", "/access"]) {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, { redirect: "manual" });
      assert.ok([303, 307].includes(response.status), path);
      assert.match(response.headers.get("location") ?? "", /\/login$/, path);
    }
    assert.match(await (await fetch(`http://127.0.0.1:${port}/login`)).text(), /El inicio de sesión no está disponible en este entorno\./);
  } finally {
    await stopApp(handle);
  }
});
