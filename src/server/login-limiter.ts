// Límite de intentos de inicio de sesión. Frena por cuenta sin rechazar y nunca usa la dirección del cliente,
// que Next.js 16 con next start solo expone mediante una cabecera falsificable.
// Ver openspec/changes/archive/2026-12-21-add-authenticated-session/design.md, «Límite de intentos (SR-D-01, SR-R-01)».

// Resultado de la evaluación en Auth: solo «failure» cuenta como fallo evaluado.
export type EvaluationOutcome = "success" | "failure" | "error";

export type AttemptResult =
  | { outcome: EvaluationOutcome; delayedMs: number; storeFull: boolean }
  | { outcome: "limited"; reason: "account" | "global" };

export type LimiterOptions = {
  windowMs: number;
  freeFailures: number;
  baseDelayMs: number;
  maxDelayMs: number;
  maxPendingPerAccount: number;
  maxPendingGlobal: number;
  maxEntries: number;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

type Entry = { failures: number; lastFailure: number; pending: number; tail: Promise<void> };

export const defaultLimiterOptions: LimiterOptions = {
  windowMs: 15 * 60 * 1000,
  freeFailures: 3,
  baseDelayMs: 2000,
  maxDelayMs: 30000,
  maxPendingPerAccount: 3,
  maxPendingGlobal: 100,
  maxEntries: 10000,
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

// Almacén en memoria: solo válido en local. Las condiciones previas al despliegue exigen uno compartido.
export class LoginLimiter {
  readonly #options: LimiterOptions;
  readonly #entries = new Map<string, Entry>();
  // Entrada compartida para las claves que no caben en el almacén: se evalúan en serie, con la cola acotada y
  // siempre con el retroceso máximo (SR-I-01). Sus fallos no se cuentan porque ya reciben el máximo.
  readonly #overflow: Entry = { failures: 0, lastFailure: 0, pending: 0, tail: Promise.resolve() };
  #pending = 0;

  constructor(options: Partial<LimiterOptions> = {}) {
    this.#options = { ...defaultLimiterOptions, ...options };
  }

  get size(): number {
    return this.#entries.size;
  }

  // Espera previa según los fallos evaluados: 0 hasta el tercero; después 2, 4, 8… s, hasta el máximo.
  delayFor(failures: number): number {
    const { freeFailures, baseDelayMs, maxDelayMs } = this.#options;
    if (failures <= freeFailures) return 0;
    return Math.min(baseDelayMs * 2 ** (failures - freeFailures - 1), maxDelayMs);
  }

  async attempt(key: string, evaluate: () => Promise<EvaluationOutcome>): Promise<AttemptResult> {
    const options = this.#options;
    if (this.#pending >= options.maxPendingGlobal) return { outcome: "limited", reason: "global" };
    const stored = this.#entryFor(key);
    const entry = stored ?? this.#overflow;
    if (entry.pending >= options.maxPendingPerAccount) return { outcome: "limited", reason: "account" };

    this.#pending += 1;
    entry.pending += 1;
    let release: () => void = () => {};
    const previous = entry.tail;
    entry.tail = new Promise<void>((resolve) => (release = resolve));
    try {
      // Los intentos de una misma cuenta, o de las desbordadas, se evalúan de uno en uno.
      await previous;
      if (stored && stored.failures > 0 && options.now() - stored.lastFailure > options.windowMs) stored.failures = 0;
      // Sin hueco en el almacén, la clave nueva recibe el retroceso máximo: el limitador frena, nunca abre el paso.
      const delayedMs = stored ? this.delayFor(stored.failures) : options.maxDelayMs;
      if (delayedMs > 0) await options.sleep(delayedMs);
      const outcome = await evaluate();
      if (stored && outcome === "success") stored.failures = 0;
      if (stored && outcome === "failure") {
        stored.failures += 1;
        stored.lastFailure = options.now();
      }
      return { outcome, delayedMs, storeFull: stored === null };
    } finally {
      release();
      this.#pending -= 1;
      entry.pending -= 1;
      if (stored && stored.pending === 0 && stored.failures === 0) this.#entries.delete(key);
    }
  }

  #entryFor(key: string): Entry | null {
    const existing = this.#entries.get(key);
    if (existing) {
      // Orden de uso reciente: la más antigua queda al principio del mapa.
      this.#entries.delete(key);
      this.#entries.set(key, existing);
      return existing;
    }
    if (this.#entries.size >= this.#options.maxEntries) this.#evict();
    if (this.#entries.size >= this.#options.maxEntries) return null;
    const entry: Entry = { failures: 0, lastFailure: 0, pending: 0, tail: Promise.resolve() };
    this.#entries.set(key, entry);
    return entry;
  }

  // Primero las caducadas y después, por antigüedad, una por debajo del umbral, que no frena nada (SR-T-02).
  #evict(): void {
    const { now, windowMs, freeFailures } = this.#options;
    const time = now();
    for (const [key, entry] of this.#entries) {
      if (entry.pending === 0 && time - entry.lastFailure > windowMs) this.#entries.delete(key);
    }
    if (this.#entries.size < this.#options.maxEntries) return;
    for (const [key, entry] of this.#entries) {
      if (entry.pending === 0 && entry.failures <= freeFailures) {
        this.#entries.delete(key);
        return;
      }
    }
  }
}
