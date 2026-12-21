// Base PostgreSQL local de Atlas ERP. Uso: node scripts/local-database.mjs reset|stop
// reset recrea la base desde cero, aplica las migraciones en orden y la semilla. stop la detiene conservando el volumen.
import { execFile, spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
export const root = fileURLToPath(new URL("..", import.meta.url));
export const defaultProject = "atlas-erp-db";

// Solo supabase/compose.yaml, sin .env ni variables COMPOSE_* heredadas: un compose.override.yaml
// o un .env local podrían cambiar la publicación del puerto o la imagen.
function dockerEnv(extra = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("COMPOSE_")));
  return { ...env, ...extra };
}

// Compose interpola el puerto en la publicación: solo se admiten números de puerto.
function checkPort(port) {
  if (port !== undefined && (!/^[0123456789]{1,5}$/.test(port) || Number(port) > 65535)) {
    throw new Error("ATLAS_DB_PORT debe ser un número de puerto entre 0 y 65535.");
  }
}

// Valida la salida TAP de pgTAP. finish(true) no lanza excepción si el número de aserciones no coincide con el plan,
// así que se exige un plan positivo declarado antes de la primera aserción (no_plan() lo imprime al final) y exactamente
// las líneas ok 1..N, sin fallos, omisiones ni diagnósticos de plan.
export function checkTapOutput(output, label = "pgTAP") {
  const planMatches = [...output.matchAll(/^\s*1\.\.(\d+)\b/gm)];
  const plans = planMatches.map((match) => Number(match[1]));
  if (plans.length !== 1 || plans[0] < 1) throw new Error(`${label} debe declarar un único plan con al menos una aserción.`);
  const firstAssertion = output.search(/^\s*(not )?ok \d+\b/m);
  if (firstAssertion !== -1 && planMatches[0].index > firstAssertion) {
    throw new Error(`${label} debe declarar el plan antes de las aserciones; no_plan() no se admite.`);
  }
  if (/^\s*(not )?ok \d+\b.*#\s*(SKIP|TODO)\b/im.test(output)) throw new Error(`${label} contiene aserciones omitidas o pendientes.`);
  if (/^\s*not ok\b/m.test(output)) throw new Error(`${label} tiene aserciones fallidas.\n${output}`);
  if (/^\s*# Looks like/m.test(output)) throw new Error(`${label} no cumple su plan.\n${output}`);
  const numbers = [...output.matchAll(/^\s*ok (\d+)\b/gm)].map((match) => Number(match[1]));
  const expected = Array.from({ length: plans[0] }, (_, index) => index + 1);
  if (numbers.join(",") !== expected.join(",")) {
    throw new Error(`${label} planificó ${plans[0]} aserciones y ejecutó ${numbers.length} correctas.\n${output}`);
  }
}

export function composeArgs(project) {
  return ["compose", "--file", "supabase/compose.yaml", "--env-file", "/dev/null", "--project-name", project];
}

export async function docker(args, { env = {}, timeout = 60000 } = {}) {
  const childEnv = dockerEnv(env);
  try {
    const { stdout } = await run("docker", args, { cwd: root, env: childEnv, maxBuffer: 64 * 1024 * 1024, timeout });
    return stdout.trim();
  } catch (error) {
    throw new Error(`docker ${args.join(" ")} falló.\n${error.stdout ?? ""}\n${error.stderr ?? ""}`);
  }
}

// Ejecuta SQL con psql dentro del contenedor, deteniéndose en el primer error.
export async function psql(project, sql, { label, singleTransaction = false, timeout = 120000 } = {}) {
  const args = [...composeArgs(project), "exec", "-T", "db", "psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"];
  if (singleTransaction) args.push("--single-transaction");
  return new Promise((resolve, reject) => {
    const child = spawn("docker", args, { cwd: root, env: dockerEnv(), stdio: ["pipe", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const timer = setTimeout(() => child.kill("SIGKILL"), timeout);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(output);
      else reject(new Error(`${label} falló con código ${code}.\n${output}`));
    });
    child.stdin.end(sql);
  });
}

async function sqlFiles(directory, suffix) {
  const names = (await readdir(new URL(`../supabase/${directory}/`, import.meta.url))).filter((name) => name.endsWith(suffix)).sort();
  return names.map((name) => `supabase/${directory}/${name}`);
}

export const migrationFiles = () => sqlFiles("migrations", ".sql");
export const testFiles = () => sqlFiles("tests", ".test.sql");

// Cada archivo se aplica en su propia transacción: un error no deja el archivo aplicado a medias.
export async function applyFile(project, file, options = {}) {
  return psql(project, await readFile(new URL(`../${file}`, import.meta.url), "utf8"), { label: file, ...options });
}

export async function reset(project = defaultProject, { port } = {}) {
  const env = port === undefined ? {} : { ATLAS_DB_PORT: String(port) };
  checkPort(env.ATLAS_DB_PORT ?? process.env.ATLAS_DB_PORT);
  await docker([...composeArgs(project), "down", "--volumes", "--remove-orphans", "--timeout", "10"], { env });
  await docker([...composeArgs(project), "up", "--detach", "--wait", "--wait-timeout", "180"], { env, timeout: 420000 });
  for (const file of await migrationFiles()) await applyFile(project, file, { singleTransaction: true });
  await applyFile(project, "supabase/seed.sql", { singleTransaction: true });
}

export async function stop(project = defaultProject) {
  await docker([...composeArgs(project), "down", "--timeout", "10"]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const command = process.argv[2];
  try {
    if (command === "reset") {
      await reset();
      console.log(`Base local lista en ${await docker([...composeArgs(defaultProject), "port", "db", "5432"])}.`);
    } else if (command === "stop") {
      await stop();
      console.log("Base local detenida. El volumen se conserva hasta el próximo reset.");
    } else {
      console.error("Uso: node scripts/local-database.mjs reset|stop");
      process.exitCode = 2;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
