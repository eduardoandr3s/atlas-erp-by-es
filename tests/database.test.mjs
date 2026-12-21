import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { applyFile, checkTapOutput, composeArgs, docker, reset, testFiles } from "../scripts/local-database.mjs";

// Proyecto propio por ejecución: no toca la base de desarrollo ni otras pruebas.
const project = `atlas-erp-db-test-${process.pid}-${Date.now()}`;

async function verify() {
  // Puerto libre de 127.0.0.1. Las pruebas usan psql dentro del contenedor.
  await reset(project, { port: 0 });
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
  if (failure && cleanup) throw new AggregateError([failure, cleanup], "Fallaron la verificación y la retirada.");
  if (failure || cleanup) throw failure ?? cleanup;
});
