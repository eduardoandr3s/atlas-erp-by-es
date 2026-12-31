// Descarga previa de las imágenes de supabase/compose.yaml para scripts/local-database.mjs.
// Solo se reintenta la descarga y solo ante fallos transitorios del registro o de la red: repetir el arranque,
// las migraciones o las pruebas ocultaría fallos intermitentes reales.
import { setTimeout as delay } from "node:timers/promises";

// Lista cerrada: usar una imagen de otro origen exige cambiarla de forma explícita.
export const allowedRepositories = new Set([
  "docker.io/library/nginx",
  "docker.io/library/node",
  "ghcr.io/supabase/gotrue",
  "ghcr.io/supabase/postgres",
]);

export const retryDelays = [5000, 15000, 45000];
export const attemptLimit = 5 * 60 * 1000;
// Inferior al plazo de 10 minutos de las pruebas de base de datos, para que el fallo se atribuya a la descarga.
export const totalLimit = 7 * 60 * 1000;

// Exige digest completo y repositorio exacto. Un registro con puerto no se admite.
export function checkImage(reference) {
  const match = /^([^\s:@]+)(?::[\w][\w.-]{0,127})?@sha256:[0-9a-f]{64}$/.exec(reference);
  if (!match) throw new Error(`Imagen sin digest sha256 o con formato no admitido: ${reference}`);
  if (!allowedRepositories.has(normalizeRepository(match[1]))) throw new Error(`Imagen de un repositorio no previsto: ${reference}`);
}

// Nombre completo que usaría Docker: sin registro es Docker Hub y sin espacio de nombres es library.
function normalizeRepository(name) {
  const [first, ...rest] = name.split("/");
  const hasRegistry = rest.length > 0 && (first.includes(".") || first === "localhost");
  const registry = hasRegistry ? first : "docker.io";
  const path = hasRegistry ? rest.join("/") : name;
  return registry === "docker.io" && !path.includes("/") ? `docker.io/library/${path}` : `${registry}/${path}`;
}

// Imágenes del modelo de Compose sin interpolar: una referencia con variables no supera checkImage, así que lo
// validado es lo mismo que arranca. Rechaza lo que Compose obtiene o ejecuta sin pasar por la lista: compilaciones,
// modelos, contenedores previos (pre_start), proveedores externos y volúmenes de imagen, que descarga incluso con
// --pull never.
export function composeImages(model) {
  return Object.entries(model.services ?? {}).map(([name, service]) => {
    for (const key of ["build", "models", "pre_start", "provider"]) {
      if (service[key] !== undefined) throw new Error(`El servicio ${name} usa ${key}, que no se admite.`);
    }
    for (const volume of service.volumes ?? []) {
      if (!["bind", "tmpfs", "volume"].includes(volume.type)) throw new Error(`El servicio ${name} usa un volumen de tipo no admitido: ${volume.type}`);
    }
    if (typeof service.image !== "string") throw new Error(`El servicio ${name} no declara su imagen.`);
    return service.image;
  });
}

const permanentErrors = [
  /\bnot found\b/i,
  /\bmanifest unknown\b/i,
  /\bno matching manifest\b/i,
  /\bdenied\b/i,
  /\bunauthorized\b/i,
  /\bforbidden\b/i,
  /\binvalid reference\b/i,
  // El daemon local no responde: no es un fallo del registro.
  /\bdial unix\b/i,
  /\bdocker (?:daemon|API) at\b/i,
];

const transientErrors = [
  // El texto del límite cambia según el registro y la versión de Docker.
  /\btoo ?many ?requests\b/i,
  /\b(?:rate|data limit) exceeded\b/i,
  /\bpull rate limit\b/i,
  // ghcr.io: Docker 29 omite el código y solo muestra «retry-after: …, allowed: 44000/minute».
  /\bretry-after\b/i,
  // Códigos solo en su contexto HTTP: un número suelto puede formar parte de un identificador.
  /\b(?:429 Too Many Requests|500 Internal Server Error|502 Bad Gateway|503 Service Unavailable|504 Gateway Time-?out)\b/i,
  /\bstatus(?: code)?:? (?:429|5\d\d)\b/i,
  /\bunexpected (?:HTTP )?status\b.*: (?:429|5\d\d)\b/i,
  /\berror parsing HTTP (?:429|5\d\d) response\b/i,
  /\bno such host\b/i,
  /\btemporary failure in name resolution\b/i,
  /\bserver misbehaving\b/i,
  /\bconnection (?:refused|reset by peer|timed out)\b/i,
  /\bnetwork is unreachable\b/i,
  /\bno route to host\b/i,
  /\bbroken pipe\b/i,
  /\bEOF\b/,
  /\bstream error\b/i,
  /\bhttp2: (?:client connection|server sent GOAWAY)\b/i,
  /\b(?:i\/o|TLS handshake) timeout\b/i,
  /\btimeout awaiting response headers\b/i,
  /\bcontext deadline exceeded\b/i,
  /\bClient\.Timeout exceeded\b/i,
];

// Una línea sin digests, que podrían parecer un código HTTP, ni parámetros de URL, que pueden contener firmas de
// descarga. GitHub Actions interpreta ::orden:: al inicio de una línea y ##[orden] en cualquier posición.
function summarize(output) {
  return output
    .replace(/sha256:[0-9a-f]+/gi, "sha256:…")
    // Conserva los dos puntos finales, que separan la URL del código de estado.
    .replace(/\?[^\s"']*[^\s"':]/g, "")
    .replaceAll("##[", "## [")
    .trim()
    .replace(/\s+/g, " ");
}

// Los errores definitivos tienen prioridad y lo no reconocido no se reintenta.
export function classifyPullError({ output, timedOut }) {
  if (timedOut) return { transient: true, cause: "la descarga no terminó a tiempo" };
  const message = summarize(output);
  const matches = (patterns) => patterns.some((pattern) => pattern.test(message));
  // Docker pone el motivo al final del mensaje.
  const cause = message.length > 400 ? `…${message.slice(-400)}` : message;
  return { transient: !matches(permanentErrors) && matches(transientErrors), cause: cause || "error sin mensaje" };
}

// Valida todas las imágenes antes de contactar con ningún registro y descarga solo las que faltan.
// docker(args, { timeout }) devuelve { ok, output, timedOut } sin lanzar excepción.
export async function prepareImages(references, { docker, sleep = delay, now = () => performance.now(), log = console.log }) {
  const images = [...new Set(references)];
  if (images.length === 0) throw new Error("Compose no declara ninguna imagen.");
  for (const image of images) checkImage(image);

  const missing = [];
  for (const image of images) {
    const { ok, output } = await docker(["image", "inspect", "--format", "{{.Id}}", image], { timeout: 60000 });
    if (ok) continue;
    if (!/\bNo such image\b/i.test(output)) throw new Error(`No se pudo comprobar si ${image} está en el equipo. Causa: ${summarize(output)}`);
    missing.push(image);
  }

  const deadline = now() + totalLimit;
  for (const image of missing) await pullImage(image, deadline, { docker, sleep, now, log });
}

async function pullImage(image, deadline, { docker, sleep, now, log }) {
  const name = image.split("@")[0];
  const failure = (reason, cause) =>
    new Error(`No se pudo descargar la imagen ${name}: ${reason}. Es un fallo de la descarga, no de la base ni de las pruebas. Causa: ${cause}`);
  const exhausted = `se agotó el límite total de ${totalLimit / 60000} minutos`;
  let cause = "las descargas anteriores consumieron el tiempo disponible";

  for (let attempt = 1; ; attempt += 1) {
    const startedAt = now();
    // Un límite de 0 desactivaría el corte del proceso, y Node solo admite enteros.
    const timeout = Math.min(attemptLimit, Math.floor(deadline - startedAt));
    if (timeout <= 0) throw failure(exhausted, cause);

    const result = await docker(["pull", "--quiet", image], { timeout });
    if (result.ok) {
      log(`Imagen ${name} descargada en ${Math.round((now() - startedAt) / 1000)} s (intento ${attempt}).`);
      return;
    }

    const error = classifyPullError(result);
    cause = error.cause;
    if (!error.transient) throw failure("error definitivo, sin reintentos", cause);
    const wait = retryDelays[attempt - 1];
    if (wait === undefined) throw failure(`${attempt} intentos agotados`, cause);
    if (now() + wait >= deadline) throw failure(exhausted, cause);
    log(`Descarga de ${name}: falló el intento ${attempt} de ${retryDelays.length + 1}. Se repite en ${wait / 1000} s. Causa: ${cause}`);
    await sleep(wait);
  }
}
