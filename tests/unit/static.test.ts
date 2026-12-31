import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

const sourceRoot = join(import.meta.dirname, "..", "..", "src");

async function sources(): Promise<{ path: string; content: string }[]> {
  const names = await readdir(sourceRoot, { recursive: true });
  const files = names.filter((name) => /\.(ts|tsx)$/.test(name));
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
