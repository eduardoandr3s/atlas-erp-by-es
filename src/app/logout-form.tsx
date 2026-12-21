export function LogoutForm() {
  return (
    <form method="post" action="/auth/logout">
      <button type="submit" className="text-sm underline">
        Cerrar sesión
      </button>
    </form>
  );
}
