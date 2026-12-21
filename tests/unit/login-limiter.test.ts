import assert from "node:assert/strict";
import test from "node:test";

import { LoginLimiter, type LimiterOptions } from "../../src/server/login-limiter.ts";

function clock(options: Partial<LimiterOptions> = {}) {
  let time = 1_000_000;
  const sleeps: number[] = [];
  const limiter = new LoginLimiter({
    now: () => time,
    sleep: async (ms) => {
      sleeps.push(ms);
      time += ms;
    },
    ...options,
  });
  return { limiter, sleeps, advance: (ms: number) => (time += ms) };
}

const fail = async () => "failure" as const;
const succeed = async () => "success" as const;

test("frena desde el cuarto fallo evaluado con retroceso creciente y acotado", async () => {
  const { limiter, sleeps } = clock();
  for (let i = 0; i < 10; i += 1) await limiter.attempt("ana", fail);
  assert.deepEqual(sleeps, [2000, 4000, 8000, 16000, 30000, 30000]);
});

test("la contraseña correcta se evalúa tras el retroceso y reinicia el contador", async () => {
  const { limiter, sleeps } = clock();
  for (let i = 0; i < 8; i += 1) await limiter.attempt("ana", fail);
  const result = await limiter.attempt("ana", succeed);
  assert.equal(result.outcome, "success");
  assert.equal(sleeps.at(-1), 30000);
  sleeps.length = 0;
  await limiter.attempt("ana", fail);
  assert.deepEqual(sleeps, []);
  assert.equal(limiter.size, 1);
});

test("los errores de Auth y los intentos limitados no cuentan como fallos", async () => {
  const { limiter, sleeps } = clock();
  for (let i = 0; i < 3; i += 1) await limiter.attempt("ana", fail);
  for (let i = 0; i < 5; i += 1) await limiter.attempt("ana", async () => "error" as const);
  assert.deepEqual(sleeps, []);
});

test("la ventana caduca 15 minutos después del último fallo", async () => {
  const { limiter, sleeps, advance } = clock();
  for (let i = 0; i < 5; i += 1) await limiter.attempt("ana", fail);
  sleeps.length = 0;
  advance(15 * 60 * 1000 + 1);
  await limiter.attempt("ana", fail);
  assert.deepEqual(sleeps, []);
});

test("las cuentas son independientes", async () => {
  const { limiter, sleeps } = clock();
  for (let i = 0; i < 6; i += 1) await limiter.attempt("ana", fail);
  sleeps.length = 0;
  await limiter.attempt("bruno", fail);
  assert.deepEqual(sleeps, []);
});

test("evalúa en serie y limita la cola por cuenta sin contar el rechazo", { timeout: 5000 }, async () => {
  const gates: (() => void)[] = [];
  const limiter = new LoginLimiter({ sleep: async () => {} });
  let running = 0;
  let maxRunning = 0;
  const slow = () =>
    new Promise<"failure">((resolve) => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      gates.push(() => {
        running -= 1;
        resolve("failure");
      });
    });
  const pending = [limiter.attempt("ana", slow), limiter.attempt("ana", slow), limiter.attempt("ana", slow)];
  const fourth = await limiter.attempt("ana", slow);
  assert.deepEqual(fourth, { outcome: "limited", reason: "account" });
  const other = limiter.attempt("bruno", async () => "success" as const);
  assert.equal((await other).outcome, "success");
  // Solo una evaluación avanza a la vez: se abren las puertas a medida que aparecen.
  let opened = 0;
  while (opened < 3) {
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(gates.length <= 1);
    const open = gates.shift();
    if (open) {
      open();
      opened += 1;
    }
  }
  await Promise.all(pending);
  assert.equal(maxRunning, 1);
  const after = await limiter.attempt("ana", async () => "success" as const);
  assert.equal(after.outcome, "success");
});

test("limita la cola global", { timeout: 5000 }, async () => {
  const limiter = new LoginLimiter({ maxPendingGlobal: 2, sleep: async () => {} });
  const gates: (() => void)[] = [];
  const hold = () => new Promise<"failure">((resolve) => gates.push(() => resolve("failure")));
  const first = limiter.attempt("a", hold);
  const second = limiter.attempt("b", hold);
  assert.deepEqual(await limiter.attempt("c", hold), { outcome: "limited", reason: "global" });
  await new Promise((resolve) => setImmediate(resolve));
  gates.forEach((open) => open());
  await Promise.all([first, second]);
});

test("el almacén no supera el máximo y expulsa antes las entradas que no frenan", async () => {
  const { limiter, sleeps } = clock({ maxEntries: 3 });
  for (let i = 0; i < 5; i += 1) await limiter.attempt("frenada", fail);
  await limiter.attempt("leve-1", fail);
  await limiter.attempt("leve-2", fail);
  assert.equal(limiter.size, 3);
  sleeps.length = 0;
  const result = await limiter.attempt("nueva", fail);
  assert.equal(result.outcome, "failure");
  assert.deepEqual(sleeps, []);
  assert.equal(limiter.size, 3);
  // La entrada frenada sigue frenando.
  await limiter.attempt("frenada", fail);
  assert.equal(sleeps.at(-1), 4000);
});

test("con el almacén lleno de cuentas frenadas, una clave nueva recibe el retroceso máximo", async () => {
  const { limiter, sleeps } = clock({ maxEntries: 2 });
  for (const key of ["a", "b"]) for (let i = 0; i < 4; i += 1) await limiter.attempt(key, fail);
  sleeps.length = 0;
  const result = await limiter.attempt("nueva", succeed);
  assert.equal(result.outcome, "success");
  assert.ok("storeFull" in result && result.storeFull);
  assert.deepEqual(sleeps, [30000]);
  assert.equal(limiter.size, 2);
});

test("con el almacén lleno, las claves desbordadas se evalúan en serie y con la cola acotada", { timeout: 5000 }, async () => {
  const limiter = new LoginLimiter({ maxEntries: 2, sleep: async () => {} });
  for (const key of ["a", "b"]) for (let i = 0; i < 4; i += 1) await limiter.attempt(key, fail);
  let running = 0;
  let maxRunning = 0;
  let evaluations = 0;
  const gates: (() => void)[] = [];
  const slow = () =>
    new Promise<"failure">((resolve) => {
      running += 1;
      evaluations += 1;
      maxRunning = Math.max(maxRunning, running);
      gates.push(() => {
        running -= 1;
        resolve("failure");
      });
    });
  const attempts = Array.from({ length: 20 }, (_, i) => limiter.attempt(i % 2 ? "victima" : `otra-${i}`, slow));
  let opened = 0;
  while (opened < 3) {
    await new Promise((resolve) => setImmediate(resolve));
    const open = gates.shift();
    if (open) {
      open();
      opened += 1;
    }
  }
  const results = await Promise.all(attempts);
  assert.equal(maxRunning, 1);
  assert.equal(evaluations, 3);
  assert.equal(results.filter((result) => result.outcome === "limited").length, 17);
  assert.ok(results.every((result) => result.outcome === "limited" || ("storeFull" in result && result.storeFull)));
  assert.equal(limiter.size, 2);
});
