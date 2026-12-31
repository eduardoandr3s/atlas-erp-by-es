import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { stripVTControlCharacters } from "node:util";
import test from "node:test";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");

async function getLocalUrl(output) {
  let log = "";
  for await (const chunk of output.iterator({ destroyOnReturn: false })) {
    log += chunk;
    const url = stripVTControlCharacters(log).match(/http:\/\/127\.0\.0\.1:\d+\s/);
    if (url) return url[0].trim();
  }
  throw new Error(`Next.js no anunció un puerto local. ${log}`);
}

test("la raíz compilada presenta Atlas ERP en español", async () => {
  // El sistema reserva el puerto al arrancar. Evita competir por un puerto libre.
  const server = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", "0"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  const closed = once(server, "close");
  const timeout = setTimeout(() => server.kill("SIGKILL"), 15000);
  try {
    const url = await getLocalUrl(server.stdout);
    server.stdout.resume();
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /<html[^>]* lang="es"/);
    assert.match(html, /<title>Atlas ERP[^<]*<\/title>/);
    assert.match(html, /<main\b[^>]*>[\s\S]*<h1\b[^>]*>Atlas ERP<\/h1>[\s\S]*Aplicación en desarrollo[\s\S]*<a href="\/workspace"[^>]*>Entrar<\/a>[\s\S]*<\/main>/);
  } finally {
    server.kill();
    await closed;
    clearTimeout(timeout);
  }
});
