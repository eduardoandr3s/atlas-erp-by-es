export default function Home() {
  return (
    <main className="mx-auto flex min-h-svh w-[86%] max-w-6xl flex-col">
      <header className="flex items-center justify-between border-b border-slate-300 py-6 sm:py-8">
        <svg width="48" height="40" viewBox="0 0 48 40" aria-hidden="true">
          <path fill="currentColor" d="M0 39 21 1h7L12 39zm18 0 12-28 18 28H36l-5-9-3 9z" />
          <path fill="#ed6028" d="M30 1h14l-7 12z" />
        </svg>
        <span className="flex items-center gap-3 text-sm font-medium">
          <span className="size-2 rounded-full bg-teal-700" />
          Entorno local
        </span>
      </header>

      <section className="my-auto grid items-center gap-7 py-12 md:grid-cols-[5fr_6fr] md:gap-0">
        <div>
          <p className="label flex items-center gap-3">
            <span className="h-0.5 w-8 bg-orange-600" />
            Gestión industrial
          </p>
          <h1 className="mt-6 text-[clamp(2.9rem,8vw,7.25rem)] leading-none font-bold tracking-[-0.075em]">
            Atlas ERP
          </h1>
          <p className="mt-6 max-w-sm text-lg leading-relaxed text-slate-600">
            Aplicación en desarrollo. Los módulos de gestión aún no están disponibles.
          </p>
          <a href="/workspace" className="mt-8 inline-block rounded bg-slate-900 px-4 py-2 font-medium text-white">
            Entrar
          </a>
        </div>
        <div className="illustration" aria-hidden="true" />
      </section>

      <footer className="label flex flex-wrap justify-between gap-3 border-t border-slate-300 py-6 text-slate-600">
        <span>España · Chile</span>
        <span>Versión inicial</span>
      </footer>
    </main>
  );
}
