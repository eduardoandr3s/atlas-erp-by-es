import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { tryDocker } from "../../scripts/local-database.mjs";
import { attemptLimit, checkImage, classifyPullError, composeImages, prepareImages, retryDelays, totalLimit } from "../../scripts/local-images.mjs";

const gotrueDigest = "sha256:85c8323c05854ba911a8b2968c513e7e1b4cf7ebf75a30124ae923e7127cf01f";
const gotrue = `ghcr.io/supabase/gotrue:v2.199.0@${gotrueDigest}`;
const postgres = `ghcr.io/supabase/postgres:17@sha256:${"a".repeat(64)}`;
const nginx = `docker.io/library/nginx:1@sha256:${"b".repeat(64)}`;

// Mensajes reales de Docker 28 y 29.
const rateExceeded = " auth Pulling \n gateway Pulling \ntoomanyrequests: Rate exceeded\n";
const dataLimit = "Error response from daemon: toomanyrequests: Data limit exceeded\n";
const notFound = `Error response from daemon: failed to resolve reference "ghcr.io/supabase/gotrue@${gotrueDigest}": ghcr.io/supabase/gotrue@${gotrueDigest}: not found\n`;
const requestTo = (host: string) => `Error response from daemon: failed to resolve reference "${host}/x@${gotrueDigest}": failed to do request: Head "https://${host}/v2/x/manifests/${gotrueDigest}": `;
const unknownHost = `${requestTo("registro.invalid")}dial tcp: lookup registro.invalid on 127.0.0.53:53: no such host\n`;
const refused = `${requestTo("127.0.0.1:1")}dial tcp 127.0.0.1:1: connect: connection refused\n`;
const noDaemon = "failed to connect to the docker API at unix:///nonexistent.sock; check if the path is correct and if the daemon is running: dial unix /nonexistent.sock: connect: no such file or directory\n";

type Outcome = { ok?: boolean; output?: string; timedOut?: boolean; takes?: number };

// Docker, reloj y esperas simulados. pulls contiene el resultado de cada descarga por orden; el último se repite.
function fakeDocker({ present = [], pulls = [{ ok: true }] }: { present?: string[]; pulls?: Outcome[] } = {}) {
  let clock = 0.25;
  const pulled: string[] = [];
  const timeouts: number[] = [];
  const waits: number[] = [];
  const lines: string[] = [];
  const options = {
    now: () => clock,
    log: (line: string) => void lines.push(line),
    sleep: async (ms: number) => {
      waits.push(ms);
      clock += ms;
    },
    docker: async (args: string[], { timeout }: { timeout: number }) => {
      // execFile rechaza un plazo decimal e interpreta 0 como «sin límite».
      assert.ok(Number.isInteger(timeout) && timeout > 0, `Plazo no válido: ${timeout}`);
      const image = args.at(-1) as string;
      if (args[0] === "image") {
        const ok = present.includes(image);
        return { ok, output: ok ? "sha256:0" : `\nError response from daemon: No such image: ${image}\n`, timedOut: false };
      }
      assert.deepEqual(args, ["pull", "--quiet", image]);
      const outcome = pulls[Math.min(pulled.length, pulls.length - 1)];
      pulled.push(image);
      timeouts.push(timeout);
      clock += outcome.timedOut ? timeout : (outcome.takes ?? 1000);
      return { ok: outcome.ok ?? false, output: outcome.output ?? "", timedOut: outcome.timedOut ?? false };
    },
  };
  return { options, pulled, timeouts, waits, lines };
}

test("con todas las imágenes en el equipo no contacta con ningún registro", async () => {
  const fake = fakeDocker({ present: [postgres, gotrue, nginx] });
  await prepareImages([postgres, gotrue, nginx], fake.options);
  assert.deepEqual(fake.pulled, []);
});

test("descarga solo las imágenes ausentes y una vez cada una", async () => {
  const fake = fakeDocker({ present: [postgres] });
  await prepareImages([postgres, gotrue, nginx, gotrue], fake.options);
  assert.deepEqual(fake.pulled, [gotrue, nginx]);
  assert.match(fake.lines[0], /gotrue:v2\.199\.0 descargada en 1 s \(intento 1\)/);
});

test("reintenta los fallos transitorios con esperas crecientes y registra la causa", async () => {
  const fake = fakeDocker({ pulls: [{ output: rateExceeded }, { output: dataLimit }, { ok: true }] });
  await prepareImages([postgres], fake.options);
  assert.deepEqual(fake.waits, [5000, 15000]);
  assert.match(fake.lines[0], /falló el intento 1 de 4.*Rate exceeded/);
  assert.match(fake.lines[1], /falló el intento 2 de 4.*Data limit exceeded/);
  assert.match(fake.lines[2], /intento 3/);
});

test("al agotar los intentos falla e identifica la descarga", async () => {
  const fake = fakeDocker({ pulls: [{ output: rateExceeded }] });
  await assert.rejects(
    prepareImages([postgres, gotrue], fake.options),
    /No se pudo descargar la imagen ghcr\.io\/supabase\/postgres:17: 4 intentos agotados\. Es un fallo de la descarga.*Rate exceeded/,
  );
  assert.deepEqual(fake.waits, retryDelays);
  assert.deepEqual(fake.pulled, Array(4).fill(postgres));
});

test("un error definitivo o desconocido no se reintenta", async () => {
  for (const output of [notFound, "Error response from daemon: error from registry: denied\ndenied\n", noDaemon, "algo inesperado", ""]) {
    const fake = fakeDocker({ pulls: [{ output }, { ok: true }] });
    await assert.rejects(prepareImages([gotrue], fake.options), /error definitivo, sin reintentos/, output);
    assert.equal(fake.pulled.length, 1, output);
  }
});

test("los límites son los del diseño", () => {
  assert.deepEqual(retryDelays, [5000, 15000, 45000]);
  assert.equal(attemptLimit, 300000);
  assert.equal(totalLimit, 420000);
});

test("corta una descarga colgada y la repite con el tiempo restante", async () => {
  // La duración fraccionaria comprueba que el plazo siempre se pasa como entero.
  const fake = fakeDocker({ pulls: [{ output: rateExceeded, takes: 1000.5 }, { timedOut: true }, { ok: true }] });
  await prepareImages([postgres], fake.options);
  assert.deepEqual(fake.timeouts, [300000, 300000, 420000 - 1001 - 5000 - 300000 - 15000]);
});

test("ejecuta Docker con límite de tiempo y distingue el corte del fallo", async () => {
  const directory = await mkdtemp(join(tmpdir(), "atlas-fake-docker-"));
  const path = process.env.PATH;
  try {
    const file = join(directory, "docker");
    await writeFile(file, '#!/bin/sh\ncase "$1" in\n  hang) exec sleep 60 ;;\n  fail) echo salida; echo motivo >&2; exit 1 ;;\n  *) echo correcto ;;\nesac\n');
    await chmod(file, 0o755);
    process.env.PATH = `${directory}:${path}`;
    assert.deepEqual(await tryDocker(["info"], { timeout: 10000 }), { ok: true, output: "correcto\n", timedOut: false });
    assert.deepEqual(await tryDocker(["fail"], { timeout: 10000 }), { ok: false, output: "motivo\n", timedOut: false });
    const startedAt = performance.now();
    const hung = await tryDocker(["hang"], { timeout: 300 });
    assert.equal(hung.ok, false);
    assert.equal(hung.timedOut, true);
    assert.ok(performance.now() - startedAt < 10000);
  } finally {
    process.env.PATH = path;
    await rm(directory, { recursive: true, force: true });
  }
});

test("el límite total abarca todas las imágenes y nombra la descarga", async () => {
  const hung = fakeDocker({ pulls: [{ timedOut: true }] });
  await assert.rejects(prepareImages([postgres], hung.options), /se agotó el límite total de 7 minutos\. Es un fallo de la descarga/);
  assert.ok(hung.timeouts.reduce((sum, ms) => sum + ms, 0) + hung.waits.reduce((sum, ms) => sum + ms, 0) <= totalLimit);

  // La primera consume todo el plazo: la segunda no debe empezar sin límite.
  const slow = fakeDocker({ pulls: [{ ok: true, takes: totalLimit }] });
  await assert.rejects(prepareImages([postgres, gotrue], slow.options), /gotrue.*se agotó el límite total/);
  assert.deepEqual(slow.pulled, [postgres]);
});

test("el límite total cabe en el plazo de las pruebas que recrean la base", async () => {
  for (const file of ["database.test.mjs", "session.test.mjs"]) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    const limits = [...source.matchAll(/^test\(.*\{ timeout: (\d+) \}/gm)].map((match) => Number(match[1])).filter((limit) => limit > 300000);
    assert.ok(limits.length > 0, file);
    for (const limit of limits) assert.ok(totalLimit + 120000 <= limit, `${file}: ${limit}`);
  }
});

test("clasifica los mensajes por su motivo y no por los números de un digest", () => {
  const transient = [
    rateExceeded,
    dataLimit,
    unknownHost,
    refused,
    "Error response from daemon: error from registry: You have reached your unauthenticated pull rate limit. https://www.docker.com/increase-rate-limit",
    "received unexpected HTTP status: 503 Service Unavailable",
    `unexpected status from HEAD request to https://ghcr.io/v2/x/manifests/${gotrueDigest}: 522 <none>`,
    'Get "https://registry-1.docker.io/v2/": net/http: request canceled while waiting for connection (Client.Timeout exceeded while awaiting headers)',
    // ghcr.io con Docker 28 y 29.
    "toomanyrequests: retry-after: 412.5µs, allowed: 44000/minute",
    "Error response from daemon: error from registry: retry-after: 412.5µs, allowed: 44000/minute",
    "failed to fetch anonymous token: unexpected status from GET request to https://ghcr.io/token?scope=repository%3Ax%3Apull&service=ghcr.io: 522 <none>",
    "received unexpected HTTP status: 500 Internal Server Error",
    "error pulling image configuration: download failed after attempts=6: unexpected status code 502",
    "error parsing HTTP 429 response body: unexpected end of JSON input",
    "dial tcp: lookup ghcr.io: Temporary failure in name resolution",
    "dial tcp: lookup ghcr.io on 10.0.0.1:53: server misbehaving",
    "dial tcp 10.0.0.2:443: connect: network is unreachable",
    "dial tcp 10.0.0.2:443: connect: no route to host",
    "dial tcp 10.0.0.2:443: connect: connection timed out",
    "dial tcp 10.0.0.2:443: i/o timeout",
    "write tcp 10.0.0.1:1->10.0.0.2:443: write: broken pipe",
    "read tcp 10.0.0.1:1->10.0.0.2:443: read: connection reset by peer",
    "context deadline exceeded",
    "unexpected EOF",
    "stream error: stream ID 3; INTERNAL_ERROR; received from peer",
    "http2: client connection lost",
    "http2: server sent GOAWAY and closed the connection",
    "net/http: timeout awaiting response headers",
    `${"x".repeat(2000)}: net/http: TLS handshake timeout`,
  ];
  for (const output of transient) assert.equal(classifyPullError({ output, timedOut: false }).transient, true, output);

  const permanent = [
    notFound,
    noDaemon,
    "manifest unknown",
    // Reúne ambos tipos de motivo: prevalece el definitivo.
    "failed to authorize: unauthorized: authentication required: unexpected EOF",
    "no matching manifest for linux/riscv64 in the manifest list entries",
    `failed commit on ref "layer-${gotrueDigest}": unexpected commit digest ${gotrueDigest}, expected ${gotrueDigest}: failed precondition`,
    "tls: failed to verify certificate: x509: certificate signed by unknown authority",
    "write /var/lib/docker/tmp/500: no space left on device",
    "unexpected status from HEAD request to https://ghcr.io/v2/x: 403 Forbidden",
  ];
  for (const output of permanent) assert.equal(classifyPullError({ output, timedOut: false }).transient, false, output);
});

test("la causa registrada ocupa una línea acotada, sin digests, firmas de URL ni órdenes de GitHub", () => {
  assert.doesNotMatch(classifyPullError({ output: notFound, timedOut: false }).cause, /[0-9a-f]{64}/);
  const long = classifyPullError({ output: `${"x".repeat(2000)}: unexpected EOF`, timedOut: false }).cause;
  assert.ok(long.length <= 401 && long.endsWith(": unexpected EOF"), long);
  const output = 'Get "https://ejemplo.test/blob?se=2026&sig=secreto503": unexpected EOF\n::error::inyectado';
  const { cause } = classifyPullError({ output, timedOut: false });
  assert.equal(cause, 'Get "https://ejemplo.test/blob": unexpected EOF ::error::inyectado');
  const legacy = classifyPullError({ output: "x: ##[error]falso ##[stop-commands]zz EOF", timedOut: false });
  assert.doesNotMatch(legacy.cause, /##\[/);
});

test("rechaza lo que Compose obtendría sin pasar por la lista de imágenes", () => {
  const model = (service: object) => ({ services: { db: { image: postgres }, extra: { image: nginx, ...service } } });
  const volumes = [{ type: "bind", source: "/a" }, { type: "volume", source: "b" }, { type: "tmpfs" }];
  assert.deepEqual(composeImages(model({ volumes, profiles: ["otro"] })), [postgres, nginx]);
  assert.throws(() => composeImages(model({ volumes: [{ type: "image", source: postgres }] })), /extra usa un volumen de tipo no admitido: image/);
  assert.throws(() => composeImages(model({ volumes: [{ type: "${TIPO}" }] })), /tipo no admitido/);
  for (const key of ["build", "models", "pre_start", "provider"]) assert.throws(() => composeImages(model({ [key]: {} })), new RegExp(`usa ${key}`));
  assert.throws(() => composeImages(model({ image: undefined })), /extra no declara su imagen/);
  assert.deepEqual(composeImages({}), []);
  // Sin interpolar, una variable en la referencia nunca se admite.
  for (const image of [`ghcr.io/supabase/postgres:\${TAG}@${gotrueDigest}`, `\${REPO:-ghcr.io/supabase/postgres}@${gotrueDigest}`]) {
    assert.throws(() => checkImage(image), /sin digest|no previsto/);
  }
});

test("rechaza sin contactar con nadie una imagen sin digest o de otro repositorio", async () => {
  const digest = `sha256:${"c".repeat(64)}`;
  const rejected = [
    "ghcr.io/supabase/postgres:17",
    `ghcr.io/supabase/postgres@${digest.slice(0, -1)}`,
    `ghcr.io/supabase/postgres@${digest}0`,
    `public.ecr.aws/supabase/postgres@${digest}`,
    `ghcr.io/supabase/otra@${digest}`,
    `ghcr.io.ejemplo/supabase/postgres@${digest}`,
    `ghcr.io:8443/supabase/postgres@${digest}`,
    `ejemplo.test/ghcr.io/supabase/postgres@${digest}`,
    `supabase/postgres@${digest}`,
    `localhost/node@${digest}`,
    `ejemplo/node@${digest}`,
    ` ghcr.io/supabase/postgres@${digest}`,
    `ghcr.io/supabase/postgres@${digest}\n`,
  ];
  for (const image of rejected) {
    const fake = fakeDocker({ present: [postgres] });
    let calls = 0;
    const docker = (...args: Parameters<typeof fake.options.docker>) => ((calls += 1), fake.options.docker(...args));
    await assert.rejects(prepareImages([postgres, image], { ...fake.options, docker }), /sin digest|no previsto/, image);
    assert.equal(calls, 0, image);
  }
  await assert.rejects(prepareImages([], fakeDocker().options), /no declara ninguna imagen/);
  for (const name of ["node:24", "library/node", "docker.io/node", "docker.io/library/node:24"]) checkImage(`${name}@${digest}`);
});

test("si no puede saber qué imágenes hay, falla sin descargar", async () => {
  const fake = fakeDocker();
  const docker = async () => ({ ok: false, output: `${noDaemon}::error::falso ##[error]falso`, timedOut: false });
  await assert.rejects(prepareImages([postgres], { ...fake.options, docker }), (error: Error) => {
    assert.match(error.message, /^No se pudo comprobar .*failed to connect to the docker API/);
    assert.doesNotMatch(error.message, /\n|##\[/);
    return true;
  });
  assert.deepEqual(fake.lines, []);
});

test("todas las imágenes de compose.yaml están admitidas y nada descarga al arrancar", async () => {
  const compose = await readFile(new URL("../../supabase/compose.yaml", import.meta.url), "utf8");
  const images = [...compose.matchAll(/^\s*image:\s*(.+)$/gm)].map((match) => match[1]);
  assert.equal(images.length, 4);
  for (const image of images) checkImage(image);
  assert.doesNotMatch(compose, /^\s*(build|pull_policy|include|extends):/m);

  const script = await readFile(new URL("../../scripts/local-database.mjs", import.meta.url), "utf8");
  const starts = [...script.matchAll(/"(?:up|run)", (.{17})/g)].map((match) => match[1]);
  assert.deepEqual(starts, Array(3).fill('"--pull", "never"'));
  // Todos los perfiles y sin interpolar: la lista validada es la que arranca.
  assert.match(script, /"--profile", "\*", "config", "--no-interpolate", "--format", "json"\]/);
  assert.match(script, /await prepareImages\(composeImages\(model\), \{ docker: tryDocker \}\);/);
  // La descarga va antes de retirar la base anterior.
  assert.ok(script.indexOf("await prepareImages(") !== -1 && script.indexOf("await prepareImages(") < script.indexOf('"down", "--volumes"'));
});
