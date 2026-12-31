// Base PostgreSQL y Supabase Auth locales de Atlas ERP. Uso: node scripts/local-database.mjs reset|stop
// reset recrea base y Auth desde cero con secretos nuevos, aplica las migraciones en orden, crea los usuarios
// ficticios y aplica la semilla. stop los detiene conservando el volumen.
import { execFile, spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { composeImages, prepareImages } from "./local-images.mjs";
import {
  anonKey,
  checkSecret,
  fictitiousEmails,
  fictitiousPassword,
  generateSecrets,
  scramVerifier,
  serviceRoleToken,
  writeEnvFile,
} from "./local-secrets.mjs";

const run = promisify(execFile);
export const root = fileURLToPath(new URL("..", import.meta.url));
export const defaultProject = "atlas-erp-db";

// Solo supabase/compose.yaml, sin .env ni variables COMPOSE_* heredadas: un compose.override.yaml
// o un .env local podrían cambiar la publicación del puerto o la imagen.
// Tampoco hereda variables ATLAS_*: los puertos y secretos de Compose llegan solo de forma explícita.
// Las órdenes que no arrancan Auth reciben marcadores para que Compose pueda interpolar el archivo.
const placeholders = { ATLAS_AUTH_JWT_SECRET: "unused", ATLAS_AUTH_DB_PASSWORD: "unused" };

function dockerEnv(extra = {}) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("COMPOSE_") && !name.startsWith("ATLAS_")),
  );
  return { ...env, ...placeholders, ...extra };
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

// Como docker(), pero devuelve el fallo en lugar de lanzarlo y distingue el corte por tiempo.
export async function tryDocker(args, { timeout }) {
  try {
    const { stdout } = await run("docker", args, { cwd: root, env: dockerEnv(), timeout, killSignal: "SIGKILL" });
    return { ok: true, output: stdout, timedOut: false };
  } catch (error) {
    return { ok: false, output: error.stderr || error.message, timedOut: error.killed === true };
  }
}

// Ejecuta SQL con psql dentro del contenedor, deteniéndose en el primer error.
export async function psql(project, sql, { label, singleTransaction = false, timeout = 120000, user = "postgres", tuplesOnly = false } = {}) {
  const args = [...composeArgs(project), "exec", "-T", "db", "psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-U", user, "-d", "postgres"];
  if (tuplesOnly) args.push("--no-align", "--tuples-only");
  if (singleTransaction) args.push("--single-transaction");
  return withInput(args, sql, { label, timeout });
}

// Ejecuta docker con la entrada estándar indicada. Los secretos viajan así y no como argumentos.
function withInput(args, input, { label, timeout = 120000, env = {} } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", args, { cwd: root, env: dockerEnv(env), stdio: ["pipe", "pipe", "pipe"] });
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
    child.stdin.end(input);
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

export const defaultSecretsDir = join(root, ".atlas");
export const defaultAppOrigin = "http://127.0.0.1:3100";

// Puerto publicado (127.0.0.1:N) de un servicio del proyecto.
export async function publishedPort(project, service, containerPort) {
  const published = await docker([...composeArgs(project), "port", service, String(containerPort)]);
  const match = published.match(/^127\.0\.0\.1:(\d+)$/);
  if (!match) throw new Error(`Publicación inesperada de ${service}: ${published}`);
  return Number(match[1]);
}

// Recrea base y Auth. Opciones: port y authPort (0 elige uno libre), secretsDir donde escribir auth.env y
// app.env, appOrigin de la aplicación, authSettings para acortar las caducidades en las pruebas y emails para
// comprobar que la semilla rechaza una creación de usuarios incompleta.
export async function reset(
  project = defaultProject,
  { port, authPort, secretsDir = defaultSecretsDir, appOrigin = defaultAppOrigin, authSettings = {}, emails = fictitiousEmails } = {},
) {
  const dbPort = port === undefined ? process.env.ATLAS_DB_PORT : String(port);
  const gatewayPort = authPort === undefined ? process.env.ATLAS_AUTH_PORT : String(authPort);
  checkPort(dbPort);
  checkPort(gatewayPort);
  if (!/^http:\/\/127\.0\.0\.1:[0123456789]{1,5}$/.test(appOrigin)) throw new Error("El origen local debe ser http://127.0.0.1:puerto.");
  for (const [key, value] of Object.entries(authSettings)) {
    if (!/^ATLAS_AUTH_(JWT_EXP|SESSIONS_TIMEBOX|SESSIONS_INACTIVITY_TIMEOUT)$/.test(key) || !/^[0-9a-z]{1,8}$/.test(value)) {
      throw new Error(`Ajuste de Auth no admitido: ${key}`);
    }
  }

  // Antes de retirar nada: si una imagen no se puede descargar, la base anterior se conserva. Incluye todos los
  // perfiles, también el del trabajo de usuarios. Después nada descarga: los arranques usan --pull never.
  const compose = composeArgs(project);
  const model = JSON.parse(await docker([...compose, "--profile", "*", "config", "--no-interpolate", "--format", "json"]));
  await prepareImages(composeImages(model), { docker: tryDocker });

  const secrets = generateSecrets();
  for (const [name, value] of Object.entries(secrets)) checkSecret(name, value);
  // En GitHub Actions, enmascara los secretos efímeros por si alguna salida los reflejara.
  if (process.env.GITHUB_ACTIONS === "true") for (const value of Object.values(secrets)) console.log(`::add-mask::${value}`);
  const env = {
    ...(dbPort === undefined ? {} : { ATLAS_DB_PORT: dbPort }),
    ...(gatewayPort === undefined ? {} : { ATLAS_AUTH_PORT: gatewayPort }),
    ATLAS_APP_ORIGIN: appOrigin,
    ATLAS_AUTH_JWT_SECRET: secrets.jwtSecret,
    ATLAS_AUTH_DB_PASSWORD: secrets.authDbPassword,
    ...authSettings,
  };

  await docker([...compose, "down", "--volumes", "--remove-orphans", "--timeout", "10"], { env });
  await docker([...compose, "up", "--pull", "never", "--detach", "--wait", "--wait-timeout", "180", "db"], { env, timeout: 420000 });
  // La imagen no da contraseña a supabase_auth_admin y solo supabase_admin puede fijarla (rol reservado).
  await psql(project, `alter role supabase_auth_admin with password '${scramVerifier(secrets.authDbPassword)}';`, {
    label: "Contraseña de Auth",
    user: "supabase_admin",
  });
  await docker([...compose, "up", "--pull", "never", "--detach", "--wait", "--wait-timeout", "180", "auth", "gateway"], { env, timeout: 420000 });
  for (const file of await migrationFiles()) await applyFile(project, file, { singleTransaction: true });
  await psql(project, `alter role atlas_app with password '${scramVerifier(secrets.appDbPassword)}';`, { label: "Contraseña de atlas_app" });

  // Usuarios ficticios desde un contenedor efímero en la red interna. El token de administración caduca
  // en 60 s y viaja por la entrada estándar, nunca como argumento ni variable del contenedor (SR-T-03).
  const job = JSON.stringify({ token: serviceRoleToken(secrets.jwtSecret), password: fictitiousPassword, emails });
  await withInput([...compose, "--profile", "setup", "run", "--pull", "never", "--rm", "--no-deps", "-T", "users"], job, {
    label: "Usuarios ficticios",
    env,
    timeout: 300000,
  });
  await applyFile(project, "supabase/seed.sql", { singleTransaction: true });

  const ports = { db: await publishedPort(project, "db", 5432), auth: await publishedPort(project, "gateway", 8080) };
  const authFile = await writeEnvFile(secretsDir, "auth.env", {
    ATLAS_AUTH_JWT_SECRET: secrets.jwtSecret,
    ATLAS_AUTH_DB_PASSWORD: secrets.authDbPassword,
  });
  const appFile = await writeEnvFile(secretsDir, "app.env", {
    ATLAS_SUPABASE_URL: `http://127.0.0.1:${ports.auth}`,
    ATLAS_SUPABASE_ANON_KEY: anonKey(secrets.jwtSecret),
    ATLAS_DATABASE_URL: `postgres://atlas_app:${secrets.appDbPassword}@127.0.0.1:${ports.db}/postgres`,
    ATLAS_APP_ORIGIN: appOrigin,
    ATLAS_HMAC_KEY: secrets.hmacKey,
  });
  // composeEnv contiene secretos: solo para recrear servicios del mismo proyecto en las pruebas. Lleva los puertos
  // ya asignados para que un servicio recreado conserve su publicación.
  const composeEnv = { ...env, ATLAS_DB_PORT: String(ports.db), ATLAS_AUTH_PORT: String(ports.auth) };
  return { ports, files: { auth: authFile, app: appFile }, composeEnv };
}

export async function stop(project = defaultProject) {
  await docker([...composeArgs(project), "down", "--timeout", "10"]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const command = process.argv[2];
  try {
    if (command === "reset") {
      const { ports, files } = await reset();
      console.log(`Base local lista en 127.0.0.1:${ports.db} y Auth en http://127.0.0.1:${ports.auth}/auth/v1.`);
      console.log(`Secretos de desarrollo regenerados en ${files.app} (aplicación) y ${files.auth} (Auth).`);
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
