import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = new URL("..", import.meta.url);
// Nombre de proyecto y etiqueta propios por ejecución: no tocan el arranque local ni otras pruebas.
const project = `atlas-erp-test-${process.pid}-${Date.now()}`;
// Sin variables COMPOSE_* heredadas, sin .env y solo con compose.yaml: un compose.override.yaml
// o un .env local podrían anular el endurecimiento que se quiere comprobar.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("COMPOSE_")));
env.ATLAS_WEB_PORT = "0";
env.ATLAS_IMAGE_TAG = project;
const composeArgs = ["compose", "--file", "compose.yaml", "--env-file", "/dev/null", "--project-name", project];

async function docker(args, timeout = 60000) {
  try {
    const { stdout } = await run("docker", args, { cwd: root, env, maxBuffer: 64 * 1024 * 1024, timeout });
    return stdout.trim();
  } catch (error) {
    throw new Error(`docker ${args.join(" ")} falló.\n${error.stdout ?? ""}\n${error.stderr ?? ""}`);
  }
}

const compose = (args, timeout) => docker([...composeArgs, ...args], timeout);
const inContainer = (...command) => compose(["exec", "-T", "web", ...command]);

function checkDockerfile(source, nodeVersion) {
  // Las directivas del parser (syntax, check, escape) descargarían un frontend, cambiarían el carácter de continuación o activarían comprobaciones ajenas.
  assert.doesNotMatch(source, /^\s*#\s*\w+\s*=/im, "El Dockerfile declara una directiva del parser.");
  // BuildKit une las líneas terminadas en barra invertida, también tras la palabra de la instrucción.
  const dockerfile = source.replace(/\\[ \t]*\r?\n/g, " ");
  // ADD descarga URL y repositorios git sin el control del digest. COPY basta para los archivos del contexto.
  assert.doesNotMatch(dockerfile, /^\s*ADD\s/im, "El Dockerfile usa ADD.");
  // Un volumen anónimo sería escribible pese al sistema de archivos de solo lectura.
  assert.doesNotMatch(dockerfile, /^\s*VOLUME\b/im, "El Dockerfile declara un volumen.");
  const stages = new Set();
  const bases = new Set();
  // BuildKit admite instrucciones sangradas y en minúsculas.
  for (const [, image, stage] of dockerfile.matchAll(/^\s*FROM\s+(\S+)(?:\s+AS\s+(\S+))?/gim)) {
    assert.match(image, /^node:[^@\s]+@sha256:[0-9a-f]{64}$/, `Imagen base sin digest literal: ${image}`);
    assert.ok(image.startsWith(`node:${nodeVersion}-`), `La imagen base no usa la versión de .nvmrc: ${image}`);
    bases.add(image);
    if (stage) stages.add(stage.toLowerCase());
  }
  assert.equal(bases.size, 1, `Las etapas no comparten la misma imagen base: ${[...bases]}`);
  assert.ok(stages.size > 0, "El Dockerfile no declara etapas con nombre.");
  // COPY --from y RUN --mount=from solo pueden usar etapas propias, nunca imágenes por etiqueta.
  for (const [, source] of dockerfile.matchAll(/(?:--from=|\bfrom=)([^\s,]+)/gi)) {
    assert.ok(stages.has(source.toLowerCase()), `Origen externo en el Dockerfile: ${source}`);
  }
}

function checkHostConfig(host) {
  assert.equal(host.ReadonlyRootfs, true);
  assert.deepEqual(host.CapDrop, ["ALL"]);
  assert.deepEqual(host.CapAdd ?? [], []);
  assert.equal(host.Privileged, false);
  assert.equal(host.Init, true);
  // Exactamente no-new-privileges: cualquier otra opción podría relajar seccomp, AppArmor o SELinux.
  assert.deepEqual(host.SecurityOpt, ["no-new-privileges:true"]);
  // Solo el tmpfs de /tmp, sin permiso de ejecución. Ningún volumen ni montaje del host, como el socket de Docker.
  assert.deepEqual(Object.keys(host.Tmpfs ?? {}), ["/tmp"]);
  assert.doesNotMatch(host.Tmpfs["/tmp"], /(^|,)exec(,|$)/, "El tmpfs de /tmp admite ejecución.");
  assert.deepEqual(host.DeviceCgroupRules ?? [], []);
  assert.deepEqual(host.Sysctls ?? {}, {});
  assert.deepEqual(host.Binds ?? [], []);
  assert.deepEqual(host.Mounts ?? [], []);
  assert.deepEqual(host.VolumesFrom ?? [], []);
  assert.deepEqual(host.Devices ?? [], []);
  for (const mode of ["PidMode", "IpcMode", "UTSMode", "UsernsMode", "CgroupnsMode", "NetworkMode"]) {
    assert.ok(!/^(host|container:)/.test(host[mode] ?? ""), `${mode} comparte el espacio de nombres: ${host[mode]}`);
  }
  const bindings = Object.values(host.PortBindings ?? {}).flat();
  assert.ok(bindings.length > 0, "El servicio no publica ningún puerto.");
  for (const binding of bindings) {
    assert.equal(binding.HostIp, "127.0.0.1", `Puerto publicado fuera de la interfaz local: ${JSON.stringify(binding)}`);
  }
}

async function verify() {
  const nodeVersion = (await readFile(new URL(".nvmrc", root), "utf8")).trim();
  const { packageManager } = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
  checkDockerfile(await readFile(new URL("Dockerfile", root), "utf8"), nodeVersion);

  // Deja margen para retirar los recursos antes del límite de 600 s de la prueba.
  await compose(["up", "--build", "--wait", "--wait-timeout", "120"], 420000);

  const published = await compose(["port", "web", "3000"]);
  assert.match(published, /^127\.0\.0\.1:\d+$/, `Publicación inesperada: ${published}`);

  const response = await fetch(`http://${published}/`, { redirect: "error", signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<html[^>]* lang="es"/);
  assert.match(html, /<title>Atlas ERP[^<]*<\/title>/);
  assert.match(html, /<main\b[^>]*>[\s\S]*<h1\b[^>]*>Atlas ERP<\/h1>[\s\S]*Aplicación en desarrollo[\s\S]*<\/main>/);

  assert.equal(await inContainer("node", "-v"), `v${nodeVersion}`);
  assert.equal(`npm@${await inContainer("npm", "-v")}`, packageManager);
  assert.notEqual(await inContainer("id", "-u"), "0");
  // La propiedad de root protege /app aunque se retirara el modo de solo lectura.
  assert.equal(await inContainer("stat", "-c", "%u", "/app", "/app/.next", "/app/node_modules"), "0\n0\n0");
  await assert.rejects(inContainer("touch", "/app/write-probe"), "El directorio de la aplicación admite escritura.");
  // Los secretos locales de db:reset nunca entran en la imagen.
  await assert.rejects(inContainer("test", "-e", "/app/.atlas"), "La imagen contiene .atlas/.");
  const status = await inContainer("cat", "/proc/1/status");
  assert.match(status, /^CapEff:\s+0+$/m, "El proceso conserva capacidades efectivas.");
  assert.match(status, /^CapBnd:\s+0+$/m, "El proceso conserva capacidades en el conjunto límite.");
  assert.match(status, /^NoNewPrivs:\s+1$/m, "Falta no-new-privileges.");

  const id = await compose(["ps", "--quiet", "web"]);
  const container = JSON.parse(await docker(["inspect", "--format", "{{json .}}", id]));
  checkHostConfig(container.HostConfig);
  // Los tmpfs no aparecen aquí. Un volumen declarado en la imagen sí.
  assert.deepEqual(container.Mounts ?? [], [], "El contenedor tiene volúmenes o montajes.");
}

test("el contenedor sirve Atlas ERP con privilegios mínimos", { timeout: 600000 }, async () => {
  let failure;
  try {
    await verify();
  } catch (error) {
    failure = error;
  }
  // La retirada se intenta siempre y su error no oculta el de la verificación.
  let cleanup;
  try {
    await compose(["down", "--remove-orphans", "--rmi", "all", "--timeout", "10"], 60000);
    const label = `label=com.docker.compose.project=${project}`;
    assert.equal(await docker(["ps", "--all", "--quiet", "--filter", label]), "", "Quedaron contenedores de la prueba.");
    assert.equal(await docker(["network", "ls", "--quiet", "--filter", label]), "", "Quedaron redes de la prueba.");
    assert.equal(await docker(["image", "ls", "--quiet", `atlas-erp-web:${project}`]), "", "Quedó la imagen de la prueba.");
  } catch (error) {
    cleanup = error;
  }
  if (failure && cleanup) throw new AggregateError([failure, cleanup], "Fallaron la verificación y la retirada.");
  if (failure || cleanup) throw failure ?? cleanup;
});
