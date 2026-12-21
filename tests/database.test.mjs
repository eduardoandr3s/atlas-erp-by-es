import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { applyFile, checkTapOutput, composeArgs, docker, reset, testFiles } from "../scripts/local-database.mjs";
import { fictitiousEmails } from "../scripts/local-secrets.mjs";

// Proyecto propio por ejecución: no toca la base de desarrollo ni otras pruebas.
const project = `atlas-erp-db-test-${process.pid}-${Date.now()}`;
let secretsDir;

async function verify() {
  // Puertos libres de 127.0.0.1 y secretos efímeros: no toca .atlas/ ni la base de desarrollo.
  // Las pruebas usan psql dentro del contenedor.
  secretsDir = await mkdtemp(join(tmpdir(), "atlas-db-test-"));
  await reset(project, { port: 0, authPort: 0, secretsDir });
  const published = await docker([...composeArgs(project), "port", "db", "5432"]);
  assert.match(published, /^127\.0\.0\.1:\d+$/, `Publicación inesperada: ${published}`);

  const files = await testFiles();
  assert.ok(files.length > 0, "No hay pruebas pgTAP.");
  for (const file of files) {
    // finish(true) emite el diagnóstico de plan incumplido y lanza ante fallos: sin él, una línea ok forjada pasaría.
    const sql = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.match(sql, /^select \* from finish\(true\);$/m, `${file} debe terminar sus aserciones con select * from finish(true);`);
    checkTapOutput(await applyFile(project, file), file);
  }
}

test("la salida TAP exige plan, numeración completa y ningún fallo", () => {
  checkTapOutput(" 1..2\n ok 1 - a\n ok 2 - b\n");
  assert.throws(() => checkTapOutput(" 1..3\n ok 1 - a\n ok 2 - b\n # Looks like you planned 3 tests but ran 2\n"), /no cumple su plan/);
  assert.throws(() => checkTapOutput(" 1..3\n ok 1 - a\n ok 2 - b\n"), /planificó 3/);
  assert.throws(() => checkTapOutput(" 1..1\n ok 1 - a\n ok 2 - b\n"), /planificó 1/);
  assert.throws(() => checkTapOutput(" 1..0\n"), /al menos una aserción/);
  assert.throws(() => checkTapOutput(" ok 1 - a\n"), /único plan/);
  assert.throws(() => checkTapOutput(" 1..2\n ok 1 - a\n not ok 2 - b\n"), /fallidas/);
  assert.throws(() => checkTapOutput(" 1..2\n ok 1 - a\n ok 1 - a\n"), /planificó 2/);
  assert.throws(() => checkTapOutput(" ok 1 - a\n ok 2 - b\n 1..2\n"), /antes de las aserciones/);
  assert.throws(() => checkTapOutput(" 1..2\n ok 1 - a\n ok 2 # SKIP pendiente\n"), /omitidas o pendientes/);
  assert.throws(() => checkTapOutput(" 1..1\n ok 1 - a # TODO revisar\n"), /omitidas o pendientes/);
});

test("la base local aísla las sociedades y sus delegaciones", { timeout: 600000 }, async () => {
  let failure;
  try {
    await verify();
  } catch (error) {
    failure = error;
  }
  let cleanup;
  try {
    await docker([...composeArgs(project), "down", "--volumes", "--remove-orphans", "--timeout", "10"]);
    const label = `label=com.docker.compose.project=${project}`;
    assert.equal(await docker(["ps", "--all", "--quiet", "--filter", label]), "", "Quedaron contenedores de la prueba.");
    assert.equal(await docker(["network", "ls", "--quiet", "--filter", label]), "", "Quedaron redes de la prueba.");
    assert.equal(await docker(["volume", "ls", "--quiet", "--filter", label]), "", "Quedaron volúmenes de la prueba.");
  } catch (error) {
    cleanup = error;
  }
  if (secretsDir) await rm(secretsDir, { recursive: true, force: true });
  if (failure && cleanup) throw new AggregateError([failure, cleanup], "Fallaron la verificación y la retirada.");
  if (failure || cleanup) throw failure ?? cleanup;
});

test("la recreación falla si falta un usuario ficticio", { timeout: 600000 }, async () => {
  const incomplete = `atlas-erp-db-seed-test-${process.pid}-${Date.now()}`;
  const directory = await mkdtemp(join(tmpdir(), "atlas-db-seed-"));
  try {
    await assert.rejects(
      reset(incomplete, { port: 0, authPort: 0, secretsDir: directory, emails: fictitiousEmails.slice(0, 3) }),
      /4 usuarios ficticios/,
    );
  } finally {
    await docker([...composeArgs(incomplete), "down", "--volumes", "--remove-orphans", "--timeout", "10"]);
    await rm(directory, { recursive: true, force: true });
  }
});
