import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import test from "node:test";

import nextConfig from "../../next.config.ts";
import { screens } from "../../src/server/screens.ts";

const sourceRoot = join(import.meta.dirname, "..", "..", "src");

async function sources(): Promise<{ path: string; content: string }[]> {
  const names = await readdir(sourceRoot, { recursive: true });
  const files = names.filter((name) => /\.[cm]?[jt]sx?$/.test(name));
  return Promise.all(files.map(async (path) => ({ path, content: await readFile(join(sourceRoot, path), "utf8") })));
}

// La sesión se valida siempre con getUser() contra Auth: getSession() solo lee la cookie (SR-D-11).
// Ninguna respuesta con datos privados se guarda en caché.
test("el código no lee la sesión sin validarla ni cachea datos privados", async () => {
  for (const { path, content } of await sources()) {
    assert.doesNotMatch(content, /\bgetSession\s*\(/, `${path} usa getSession()`);
    assert.doesNotMatch(content, /["']use cache["']/, `${path} usa "use cache"`);
    assert.doesNotMatch(content, /["'`]service_role["'`]/, `${path} usa el rol service_role`);
    assert.doesNotMatch(content, /NEXT_PUBLIC_/, `${path} usa variables públicas`);
  }
});

test("solo las rutas de la sesión escriben con POST y todas comprueban el origen", async () => {
  for (const { path, content } of await sources()) {
    if (!/export (async )?function POST/.test(content)) continue;
    assert.match(content, /rejectForeignOrigin\(request, config(, correlationId)?\)/, `${path} no comprueba el origen`);
  }
});

test("los secretos locales quedan fuera del repositorio y de la imagen", async () => {
  const root = join(sourceRoot, "..");
  const gitignore = (await readFile(join(root, ".gitignore"), "utf8")).split("\n");
  assert.ok(gitignore.includes(".atlas/"), ".gitignore debe excluir .atlas/");
  const dockerignore = (await readFile(join(root, ".dockerignore"), "utf8")).split("\n");
  assert.equal(dockerignore[1], "*", ".dockerignore debe seguir siendo una lista blanca");
  assert.ok(!dockerignore.some((line) => line.startsWith("!.atlas")), ".dockerignore no debe admitir .atlas/");
});

test("el token de administración solo viaja por la entrada estándar del trabajo efímero", async () => {
  const root = join(sourceRoot, "..");
  const compose = await readFile(join(root, "supabase", "compose.yaml"), "utf8");
  const users = compose.slice(compose.indexOf("\n  users:"));
  assert.doesNotMatch(users, /environment:|TOKEN/, "El servicio users no debe recibir variables de entorno");
  const script = await readFile(join(root, "scripts", "local-database.mjs"), "utf8");
  assert.match(script, /withInput\(\[\.\.\.compose, "--profile", "setup", "run", "--pull", "never", "--rm", "--no-deps", "-T", "users"\], job,/);
  assert.match(script, /serviceRoleToken\(secrets\.jwtSecret\)/);
  const secrets = await readFile(join(root, "scripts", "local-secrets.mjs"), "utf8");
  assert.match(secrets, /exp: now \+ 60 \}/, "El token de administración debe caducar en 60 s");
});

// Una página nueva no puede olvidar la comprobación, usar el permiso de otra ni quedar fuera de esta prueba (SR-D-10).
test("cada pantalla de sociedad comprueba su propio permiso, usa el marco y no se almacena en caché", async () => {
  const files = await sources();
  const exempt = ["/", "/company", "/login"];
  const pages = new Map(
    files
      .filter(({ path }) => /(^|\/)page\.tsx?$/.test(path))
      .map((file) => [`/${dirname(file.path).split("/").slice(1).filter((part) => !part.startsWith("(")).join("/")}`, file]),
  );
  const declared = Object.entries(screens);
  assert.deepEqual([...pages.keys()].sort(), [...exempt, ...declared.map(([, { path }]) => path)].sort(), "Declara la pantalla en src/server/screens.ts");

  const noStore = ((await nextConfig.headers?.()) ?? [])
    .filter(({ headers }) => headers.some(({ key, value }) => key === "Cache-Control" && value === "private, no-store"))
    .map(({ source }) => source);
  for (const [name, { path: route, permission }] of declared) {
    const { path, content } = pages.get(route)!;
    assert.equal(content.match(/\bcompanyPage\(/g)?.length, 1, path);
    assert.ok(content.includes(`companyPage(screens.${name},`), `${path} debe comprobar su propia pantalla`);
    assert.match(content, /<AppFrame \{\.\.\.frame\}>/, `${path} no usa el marco común`);
    assert.ok(noStore.includes(route), `${route} no figura entre las rutas sin caché de next.config.ts`);
    // Los datos salen de la consulta que recibe companyPage: otra transacción iría sin comprobar el permiso (SR-CN-03).
    assert.doesNotMatch(content, /["'](next\/headers|[^"']*\/(auth|auth-core|database|http))(\.ts)?["']/, `${path} solo consulta dentro de companyPage`);
    if (permission === null) continue;
    // El título aparecería en un 404, y enviar la página antes de autorizar fijaría el estado en 200 (SR-D-04).
    assert.doesNotMatch(content, /\b(metadata|generateMetadata|Suspense)\b/, path);
    for (let folder = dirname(path); folder !== "."; folder = dirname(folder)) {
      // Un 404 o un error propios delatarían la pantalla a quien no tiene permiso (SR-CN-02).
      const wrappers = files.filter((file) => dirname(file.path) === folder && /\/(default|error|forbidden|layout|loading|not-found|template|unauthorized)\.tsx?$/.test(file.path));
      assert.deepEqual(wrappers.map((file) => file.path).sort(), folder === "app" ? ["app/layout.tsx", "app/not-found.tsx"] : [], path);
    }
  }
});

// La sociedad activa es común a todas las pestañas: quien la lea para operar debe comparar la que mostraba el
// formulario (SR-D-11). Detecta que falta la comparación, no que se ignore su resultado. companyPage también la lee, así
// que solo lo usan las pantallas: un manejador que lo llamara escribiría sin comparar (SR-CN-01).
test("solo leen la sociedad activa las pantallas y los manejadores que comparan la mostrada", async () => {
  const readers = [];
  const transactions = [
    join("server", "company-page.ts"),
    join("app", "company", "page.tsx"),
    join("app", "company", "select", "route.ts"),
    join("app", "access", "actions", "route.ts"),
  ];
  const screenPages = Object.values(screens).map(({ path }) => join("app", path, "page.tsx"));
  for (const { path, content } of await sources()) {
    if (path === join("server", "http.ts")) continue;
    assert.doesNotMatch(content, /atlas_company/, `${path} debe usar companyCookie`);
    assert.doesNotMatch(content, /\bcompanyCookie\s+as\b/, `${path} cambia el nombre de companyCookie y elude esta prueba`);
    assert.doesNotMatch(content, /["']use server["']/, `${path} usa una acción de servidor: las escrituras van en un manejador POST`);
    // Un tipo no ejecuta nada, y los grupos de rutas no forman parte de la dirección.
    const code = content.replace(/^import type [^;]*;/gm, "");
    const route = path.replace(/\([^)]*\)[\\/]/g, "");
    if (/["'][^"']*\/company-page(\.ts)?["']/.test(code)) assert.ok(screenPages.includes(route), `${path} no es una pantalla: no puede usar companyPage`);
    if (/["'][^"']*\/company-context(\.ts)?["']/.test(code)) assert.equal(path, join("server", "company-page.ts"), `${path} debe usar companyPage`);
    // Un módulo que abriera su propia transacción consultaría sin comprobar el permiso de la pantalla (SR-CN-05).
    if (/["'][^"']*\/database(\.ts)?["']/.test(code)) assert.ok(transactions.includes(route), `${path} debe recibir la conexión de companyPage o de su manejador`);
    const uses = content.replace(/^import .*$/gm, "").replace(/\.(set|delete)\(companyCookie\b/g, "");
    if (/\bcompanyCookie\b/.test(uses)) readers.push(path);
  }
  const allowed = [join("server", "company-page.ts"), join("app", "company", "page.tsx")];
  const handlers = readers.filter((path) => !allowed.includes(path));
  assert.deepEqual(handlers, [join("app", "access", "actions", "route.ts")], "Añade el manejador nuevo cuando tenga su propia prueba de rechazo");
  for (const path of handlers) {
    assert.match(await readFile(join(sourceRoot, path), "utf8"), /checkExpectedCompany\(form, company\)/, `${path} no compara la sociedad mostrada`);
  }
});
