import { getConfig } from "@/server/config";

export const dynamic = "force-dynamic";

export const metadata = { title: "Iniciar sesión · Atlas ERP" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const available = getConfig() !== null;
  return (
    <main className="mx-auto flex min-h-svh w-[86%] max-w-sm flex-col justify-center gap-6">
      <h1 className="text-3xl font-bold tracking-tight">Iniciar sesión</h1>
      {!available ? (
        <p role="alert">El inicio de sesión no está disponible en este entorno.</p>
      ) : (
        <form method="post" action="/auth/login" className="flex flex-col gap-4">
          {error ? (
            <p role="alert" className="text-sm text-red-700">
              No se pudo iniciar sesión. Revisa los datos e inténtalo de nuevo.
            </p>
          ) : null}
          <label className="flex flex-col gap-1 text-sm font-medium">
            Correo
            <input name="email" type="email" autoComplete="username" required maxLength={254} className="rounded border border-slate-400 px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Contraseña
            <input name="password" type="password" autoComplete="current-password" required maxLength={1024} className="rounded border border-slate-400 px-3 py-2" />
          </label>
          <button type="submit" className="rounded bg-slate-900 px-4 py-2 font-medium text-white">
            Entrar
          </button>
        </form>
      )}
    </main>
  );
}
