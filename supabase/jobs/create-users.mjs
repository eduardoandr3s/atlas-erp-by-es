// Trabajo efímero de db:reset. Crea los usuarios ficticios llamando a la API de administración de Auth
// por la red interna del proyecto Compose. Recibe por la entrada estándar un JSON con el token de
// administración (caducidad de 60 s), la contraseña de desarrollo y los correos. Nunca escribe el token.
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { token, password, emails } = JSON.parse(Buffer.concat(chunks).toString("utf8"));

if (typeof token !== "string" || typeof password !== "string" || !Array.isArray(emails) || emails.length === 0) {
  console.error("Entrada no válida para crear usuarios.");
  process.exit(2);
}

for (const email of emails) {
  if (typeof email !== "string" || !/^[a-z]+@atlas\.test$/.test(email)) {
    console.error("Correo ficticio no válido.");
    process.exit(2);
  }
  const response = await fetch("http://auth:9999/admin/users", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    // Solo el estado y el código de error de Auth: el cuerpo podría reflejar datos de la petición.
    const body = await response.json().catch(() => ({}));
    console.error(`Auth rechazó el alta de ${email}: ${response.status} ${body.error_code ?? body.code ?? ""}`.trim());
    process.exit(1);
  }
  console.log(`Usuario ficticio creado: ${email}`);
}
