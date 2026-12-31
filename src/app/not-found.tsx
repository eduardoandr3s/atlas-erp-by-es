// La misma página para una ruta inexistente y para una pantalla sin permiso: no lee la sesión, no muestra el marco y no
// declara título, que delataría la pantalla denegada.
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-svh w-[86%] max-w-md flex-col justify-center gap-6">
      <h1 className="text-3xl font-bold tracking-tight">Página no encontrada</h1>
      <p>La dirección no existe o no tienes acceso a ella con la sociedad activa.</p>
      <ul className="flex flex-col gap-2">
        <li>
          <a href="/workspace" className="underline">
            Ir al área de trabajo
          </a>
        </li>
        <li>
          <a href="/company" className="underline">
            Cambiar de sociedad
          </a>
        </li>
      </ul>
    </main>
  );
}
