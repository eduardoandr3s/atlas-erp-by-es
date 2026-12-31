import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Lectura por texto: el proyecto no declara ningún analizador de YAML.
const workflow = await readFile(new URL("../../.github/workflows/quality.yml", import.meta.url), "utf8");
const jobs = workflow.slice(workflow.indexOf("\njobs:\n") + 1);

const preparation = [
  "checkout",
  "identify-revision",
  "resolve-toolchain",
  "verify-sources",
  "setup-node",
  "setup-npm",
  "verify-toolchain",
  "audit",
  "install",
  "verify-tree",
  "verify-lockfile-after-install",
];

// Texto de un trabajo y sus pasos en orden: el ancla o el alias si es compartido y, si no, su nombre.
function job(name: string) {
  const [, body] = new RegExp(`^  ${name}:\\n((?:(?:    .*|\\s*#.*)?\\n)+)`, "m").exec(`${jobs}\n`) ?? assert.fail(`Falta el trabajo ${name}`);
  const steps = [...body.matchAll(/^      - (?:[&*]([\w-]+)|name: (.+)|(.+))$/gm)].map((match) => match[1] ?? match[2] ?? match[3]);
  return { body, steps };
}

test("los trabajos quality y session incluyen todos los controles en orden", () => {
  assert.deepEqual([...jobs.matchAll(/^  ([\w-]+):/gm)].map((match) => match[1]), ["quality", "session"]);
  assert.deepEqual(job("quality").steps, [
    ...preparation,
    "Validar especificaciones OpenSpec",
    "Lint",
    "Comprobar tipos",
    "build",
    "Prueba de humo HTTP",
    "Pruebas unitarias",
    "Verificar el contenedor",
    "Verificar la base de datos",
    "verify-lockfile-at-end",
  ]);
  assert.deepEqual(job("session").steps, [...preparation, "build", "Verificar la sesión", "verify-lockfile-at-end"]);
});

test("cada control ejecuta su orden", () => {
  const commands = {
    "verify-sources": "jq --version\nbash .github/scripts/check-lockfile-sources.sh",
    audit: "npm audit --package-lock-only --audit-level=high --include=dev --registry=https://registry.npmjs.org/",
    install: "npm ci --no-audit --prefer-online --registry=https://registry.npmjs.org/",
    "verify-tree": "npm ls --all > /dev/null",
    "verify-lockfile-after-install": "git diff --exit-code HEAD -- package.json package-lock.json",
    "Validar especificaciones OpenSpec": "npm run validate:specs",
    Lint: "npm run lint",
    "Comprobar tipos": "npm run typecheck",
    build: "npm run build",
    "Prueba de humo HTTP": "npm test",
    "Pruebas unitarias": "npm run test:unit",
    "Verificar el contenedor": "npm run test:container",
    "Verificar la base de datos": "npm run test:db",
    "Verificar la sesión": "npm run test:session",
    "verify-lockfile-at-end": "git diff --exit-code HEAD -- package.json package-lock.json",
  };
  const blocks = jobs.split(/^      - /m).slice(1);
  for (const [step, command] of Object.entries(commands)) {
    const block = blocks.find((text) => text.startsWith(`&${step}\n`) || text.startsWith(`name: ${step}\n`));
    // La orden completa: un paso con más líneas podría terminar bien antes de ejecutarla.
    const run = /^        run: (?:\|\n((?: {10}.*\n)+)|(.+))/m.exec(block ?? "");
    assert.equal(run?.[1]?.replace(/^ {10}/gm, "").trimEnd() ?? run?.[2], command, step);
  }
});

test("ningún trabajo ni paso se puede omitir ni tolera su fallo", () => {
  // GitHub da por correcto un trabajo omitido, y continue-on-error permite un resultado verde con un fallo.
  assert.doesNotMatch(jobs, /^\s*(?:- )?["']?(?:if|needs|continue-on-error|strategy)["']?\s*:/m);
  assert.doesNotMatch(jobs, /\|\|\s*(?:true|:)|<<:/);
  for (const name of ["quality", "session"]) {
    const { body } = job(name);
    assert.match(body, /^    runs-on: ubuntu-24\.04$/m);
    assert.match(body, /^    timeout-minutes: 25$/m);
  }
});

test("el flujo se ejecuta en cada PR y push a main, solo lee el contenido y fija las acciones por SHA", () => {
  const header = workflow.slice(0, workflow.indexOf("\njobs:\n")).split("\n").filter((line) => line.trim() && !line.startsWith("#"));
  assert.deepEqual(header, [
    "name: quality",
    "on:",
    "  pull_request:",
    "    branches: [main]",
    "    types: [opened, reopened, synchronize]",
    "  push:",
    "    branches: [main]",
    "permissions:",
    "  contents: read",
    "concurrency:",
    "  group: ${{ github.event_name == 'pull_request' && format('quality-pr-{0}', github.event.pull_request.number) || format('quality-push-{0}', github.run_id) }}",
    "  cancel-in-progress: ${{ github.event_name == 'pull_request' }}",
    "env:",
    '  NEXT_TELEMETRY_DISABLED: "1"',
    '  OPENSPEC_TELEMETRY: "0"',
    '  DO_NOT_TRACK: "1"',
    '  OPENSPEC_NO_UPDATE_CHECK: "1"',
    '  npm_config_fund: "false"',
    '  npm_config_update_notifier: "false"',
    "defaults:",
    "  run:",
    "    shell: bash",
  ]);
  assert.equal([...workflow.matchAll(/permissions:/g)].length, 1);
  assert.doesNotMatch(workflow, /secrets\.|pull_request_target/);
  const actions = [...workflow.matchAll(/uses:\s*(\S+)/g)].map((match) => match[1]);
  assert.equal(actions.length, 2);
  for (const action of actions) assert.match(action, /^actions\/[\w-]+@[0-9a-f]{40}$/);
  assert.match(workflow, /persist-credentials: false/);
});
