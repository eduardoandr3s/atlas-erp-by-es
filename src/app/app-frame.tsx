import type { ReactNode } from "react";

import { LogoutForm } from "@/app/logout-form";
import type { MenuEntry } from "@/server/screens";

// Marco común. Lo pinta cada página con los datos de su propia transacción, no un layout: así no queda anticuado al
// navegar y un 404 no lo muestra. Sin sociedad, como en /company, solo identifica a la persona.
export function AppFrame({
  email,
  company,
  menu = [],
  children,
}: {
  email: string | null;
  company?: { code: string; name: string };
  menu?: MenuEntry[];
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-svh w-[86%] max-w-4xl flex-col gap-8 py-6">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:px-3 focus:py-1 focus:underline">
        Saltar al contenido
      </a>
      <header className="flex flex-col gap-4 border-b border-slate-300 pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <p className="min-w-0 text-lg font-bold wrap-anywhere" data-active-company={company?.code}>
            {company ? <span className="sr-only">Sociedad activa: </span> : null}
            {company?.name ?? "Atlas ERP"}
          </p>
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-2 text-sm">
            {email ? (
              <span className="min-w-0 text-slate-600 wrap-anywhere" data-user>
                {email}
              </span>
            ) : null}
            {company ? (
              <a href="/company" className="underline">
                Cambiar de sociedad
              </a>
            ) : null}
            <LogoutForm />
          </div>
        </div>
        {menu.length > 0 ? (
          <nav aria-label="Principal">
            <ul className="flex flex-wrap gap-x-6 gap-y-2">
              {menu.map((entry) => (
                <li key={entry.path}>
                  <a href={entry.path} data-menu={entry.path} aria-current={entry.current ? "page" : undefined} className="underline-offset-4 hover:underline aria-[current=page]:font-bold aria-[current=page]:underline">
                    {entry.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </header>
      <main id="content" tabIndex={-1} className="flex min-w-0 flex-col gap-8 pb-6">
        {children}
      </main>
    </div>
  );
}
